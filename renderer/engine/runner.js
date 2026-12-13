// Runs a lesson script: a list of small action steps such as
//   { "do": "spawn", "id": "dns", "at": [800, 480], "label": "DNS" }
// Each action is an async function; `together` runs steps in parallel.
// Unknown actions or missing ids are skipped with a warning, so a slightly
// wrong script from the AI never crashes the show.

import { ease, lerp } from './clock.js';
import { Stickman, POSES, MOODS } from './stickman.js';
import { Dust, Sparkle, SpeedTrail, Scuffle, Bars, Links, Grid, Label, Title, Table, Box, Icon, Arrow, Mark, Bubble, Poof, Measure, Doodle, Flash, Projectile, Burst, Exclaim, ICON_KINDS } from './props.js';
import { findIcon, specificKind, iconPolylines, loadPicture, FLAPPERS, FACES_LEFT } from './iconlib.js';
import { ACCENTS, measure } from './sketch.js';
import { obstacles, findSpot, besidePoint, readPlacement, bubbleOffset, polyRects, cost, overlapArea } from './layout.js';
import { parseRecipes, expandRecipe } from './recipes.js';
import { loadMoves, findMove, playMove } from './moves.js';
import { Card3D } from './card3d.js';
import { findMolecule, parseTopology, moleculeModel } from './molecule-shape.js';

const NAMED_COLORS = {
  blue: ACCENTS[0], orange: ACCENTS[1], green: ACCENTS[2], purple: ACCENTS[3], red: ACCENTS[4], teal: ACCENTS[5],
};
const LESSON_START = [90, 540];
// Pacing (owner: "a little fast, the user can't keep up"): a short beat between
// steps and a pause after each scene title, so each change can sink in.
const STEP_GAP = 350;
const SPRINT_MS = 600; // the longest a quick run takes (walkTo), before the speed setting
const SPEECH = new Set(['say', 'think', 'wait', 'mood']);
// Words that say nothing about WHICH thing is meant (for matching a sentence to the board).
const STOP_WORDS = new Set('the a an and or but of to in on at is are was were be it its this that these those with for from by as into onto then than so very just now here there they them their our your you we he she his her what how why when who which can will one two'.split(' '));
const TITLE_PAUSE = 700;
// Held objects that point along the arm (and how big they are in the hand).
const AIMED = new Set(['pistol', 'rifle', 'sword', 'knife', 'bow', 'wand', 'hammer', 'axe', 'flashlight', 'torch', 'pencil', 'pen', 'brush', 'arrow_projectile']);
const HOLD_SCALE = { rifle: 0.9, sword: 0.75, bow: 0.7 };
// `spawn` makes a stickman (a person). If Claude spawns an animal or object
// ("spawn id=bird"), make that object instead: a bird should look like a bird.
// The opposite mistake: an icon of a person. People are stickmen, so they can act
// (think, cheer, walk). Prompt v10 runs showed Haiku writing `icon kind=person`.
const HUMAN = new Set(('person people man woman boy girl kid child baby student teacher doctor nurse ' +
  'patient user friend mom dad mother father farmer worker hunter police officer chef customer').split(' '));
// Places and buildings: `spawn id=fort label="Fort Sumter"` means a thing, not a person.
const PLACES = new Set(('fort castle city town village house home building factory school church temple palace tower wall ' +
  'bridge farm field camp tent base station hospital shop store market mine mountain hill river lake sea island country ' +
  'state capital harbor harbour port prison jail bank office').split(' '));
// Words that mean many people: `spawn` of one of these makes a group (prompt: "many people = group").
const CROWDS = new Set(('army armies troops soldiers militia navy rebels knights warriors crowd crowds mob team teams ' +
  'workers villagers citizens protesters voters students fans').split(' '));
// ...unless the label names ONE person of that crowd ("team lead", "army general").
const ONE_OF = new Set(('lead leader general captain commander chief king queen president boss head coach manager ' +
  'member spokesperson sergeant officer colonel major founder').split(' '));
// Actions that a group id can be used with: each member does it (keeping formation).
const GROUPABLE = new Set(['anim', 'walk', 'run', 'jump', 'pose', 'mood', 'fall', 'rise', 'shock', 'despawn', 'remove', 'shoot', 'move', 'fly', 'say', 'think', 'face', 'point']);
const NON_HUMAN = new Set(('bird eagle crow sparrow pigeon duck parrot hawk dove owl chicken hen rooster ' +
  'dog puppy cat kitten fish shark whale dolphin horse cow pig sheep goat deer rabbit mouse rat lion tiger bear wolf fox ' +
  'elephant monkey snake frog turtle butterfly bee bug insect spider ant animal pet ' +
  'car bus truck train plane airplane jet helicopter rocket ship boat bike bicycle motorcycle drone ball balloon ' +
  'tree flower plant house home building tower bridge sun moon star cloud rain storm fire rock stone apple').split(' '));
const SIZE_WORDS = { tiny: 0.5, small: 0.7, medium: 1, normal: 1, big: 1.35, large: 1.4, huge: 1.8 };
// Short ids Claude uses for data cards it forgot to create (fly id=pk1) → readable text.
const CARD_WORDS = { pk: 'packet', pkt: 'packet', msg: 'message', req: 'request', res: 'response', resp: 'response', ans: 'answer', val: 'value', sig: 'signal', tok: 'token' };
const cardText = (id) => {
  const m = String(id || 'data').match(/^([a-z]+)[_-]?(\d*)$/i);
  if (!m) return String(id).replace(/[_-]+/g, ' ');
  const word = CARD_WORDS[m[1].toLowerCase()] || m[1];
  return m[2] ? `${word} ${m[2]}` : word;
};
// A list of ids or points: "a,b,c" | "a b c" | "x,y x,y" | ["a","b"].
const refList = (v) => {
  if (v == null || v === '') return [];
  if (Array.isArray(v)) return typeof v[0] === 'number' ? [v] : v;
  const s = String(v).trim();
  if (/[a-z]/i.test(s)) return s.split(/[\s,;]+/).filter(Boolean);
  return s.split(/[\s;]+/).filter(Boolean).map((t) => t.split(',').map(Number));
};

// Pose names Claude may invent → the closest real pose.
const POSE_ALIASES = {
  aim: 'point', aiming: 'point', look: 'point', show: 'point', present: 'explain', talk: 'explain', speak: 'explain',
  celebrate: 'cheer', happy: 'cheer', win: 'cheer', yay: 'cheer', sad: 'shrug', confused: 'shrug', unsure: 'shrug',
  idle: 'stand', rest: 'stand', normal: 'stand', scared: 'surprised', shocked: 'surprised', afraid: 'surprised',
  hello: 'wave', bye: 'wave', greet: 'wave', sitting: 'sit', seated: 'sit', kneel: 'crouch', duck: 'crouch', lie: 'down', lying: 'down', dead: 'down',
  typing: 'type', keyboard: 'type', computer: 'type', thumbs: 'thumbsup', thumbs_up: 'thumbsup', 'thumbs-up': 'thumbsup', ok: 'thumbsup', good: 'thumbsup', great: 'thumbsup',
  wide: 'big', huge: 'big', large: 'big', giant: 'big', halt: 'stop', no: 'stop', scratch_head: 'scratch', puzzled: 'scratch', hmm: 'scratch',
  yes: 'nod', agree: 'nod', nodding: 'nod', raise_hand: 'raise', hand_up: 'raise', ask: 'raise', question: 'raise',
};
// "a=1; b=2" | "a:1, b:2" | "a -> 1 | b -> 2" | [[a,1],...] | [{key,value}]  →  [[a,1],[b,2]]
function parseRows(v) {
  if (Array.isArray(v)) return v.map((r) => Array.isArray(r) ? [r[0], r[1]] : [r?.key ?? r?.name ?? '', r?.value ?? '']);
  if (typeof v !== 'string' || !v.trim()) return [];
  let parts = v.split(/\s*[;|\n]\s*/).filter(Boolean);
  if (parts.length === 1 && (v.match(/=|:|->/g) || []).length > 1) parts = v.split(/\s*,\s*/).filter(Boolean);
  return parts.slice(0, 12).map((p) => {
    const m = p.match(/^(.*?)\s*(?:->|=>|=|:)\s*(.*)$/);
    return m ? [m[1].trim(), m[2].trim()] : [p.trim(), ''];
  });
}

// "a, b, c" | "a|b|c" | "a b c" (no commas: split on spaces) | array  →  ['a','b','c']
// A computed number for a grid cell: whole numbers stay whole, others get up to 2 decimals.
function fmtNum(v) {
  if (!Number.isFinite(v)) return '0';
  const r = Math.round(v * 100) / 100;
  return String(Object.is(r, -0) ? 0 : r);
}
function splitList(v) {
  if (Array.isArray(v)) return v.map(String);
  const t = String(v ?? '').trim();
  if (!t) return [];
  return (/[,|;]/.test(t) ? t.split(/\s*[,|;]\s*/) : t.split(/\s+/)).filter(Boolean);
}
// "0.7, 0.2, 0.1" | "70%, 20%" | "70 20 10"  →  [0.7, 0.2, 0.1] (percent if any > 1)
function parseWeights(v, n) {
  let w = splitList(v).map((x) => Number.parseFloat(x)).filter((x) => Number.isFinite(x));
  if (!w.length) return Array(n).fill(1 / Math.max(1, n));
  if (w.some((x) => x > 1)) w = w.map((x) => x / 100);
  while (w.length < n) w.push(0.05);
  return w.slice(0, n).map((x) => Math.max(0, Math.min(1, x)));
}

const clampPt = ([x, y]) => [Math.max(20, Math.min(980, Number(x) || 0)), Math.max(30, Math.min(575, Number(y) || 0))];

export class Runner {
  constructor(stage) {
    this.stage = stage;
    this.clock = stage.clock;
    stage.onFrame = () => this.followBubbles();
    this.onPlaying = null; // (on) → told when a lesson starts/ends (overlay: Esc stops it)
    this._playing = false;
    this.colorIdx = 0;
    this.autoId = 0;
    this.onMissing = null; // (type, name) → report things the engine lacks
    // Scene memory: things cleared off the board, by id. If a later scene refers to
    // one, it pops back in, so scripts that assume an old scene is still there work.
    this.offstage = new Map();
  }

  get main() { return this.stage.actors.get('me'); }

  get playing() { return this._playing; }
  set playing(on) {
    if (on === this._playing) return;
    this._playing = on;
    try { this.onPlaying?.(on); } catch (err) { console.warn('onPlaying failed:', err); }
  }

  // ------------------------------------------------------------------ control
  async play(script) {
    if (this.playing) await this.stop();
    this.playing = true;
    this.stopRequested = false;
    const run = (async () => {
      try {
        await this.beginLesson();
        for (const step of script) {
          if (this.stopRequested) break;
          await this.exec(step);
          await this.clock.wait(this.pace?.gap ?? STEP_GAP);
        }
        if (!this.stopRequested) await this.clock.wait(600);
      } catch (err) {
        console.error('lesson failed:', err?.stack || err);
      }
      this.clock.reset();
      await this.endLesson();
      this.playing = false;
    })();
    this.current = run;
    return run;
  }

  // Play steps while they are still arriving from the AI. The stickman walks
  // on stage and thinks while waiting, so there's never a dead pause.
  // Lines starting with "+" (parallel) start without waiting for the previous one.
  async playStream(queue) {
    if (this.playing) await this.stop();
    this.playing = true;
    this.stopRequested = false;
    this.queue = queue;
    this.hurry = false;
    this.stepsRun = 0; // how much of the lesson was played (lesson outcome: stopped early or watched?)
    this.played = [];  // top-level steps in order (I-74: replay or explain one part of the board)
    const run = (async () => {
      const me = this.main;
      let thinking = null;
      try {
        const firstStep = queue.next();
        await this.beginLesson();
        thinking = this.showThinking(me);
        let item = await firstStep;
        this.heldItem = item;
        this.onHeld?.(); // screen.js: a written answer's lines go into the card at once
        this.hideThinking(me, thinking);
        thinking = null;
        let group = [], onlyAnswers = true;
        while (item && !this.stopRequested) {
          if (!item.parallel && group.length) {
            await Promise.all(group);
            group = [];
            if (this.betweenSteps) await this.betweenSteps(); // a board part's detour plays here (screen.js requestPart)
            // Answer lines (D-034) pace themselves (do_answer); the gap after each one made a page
            // of 45 notes take ~16 s more (live check 2026-12-09).
            if (!onlyAnswers && !this.hurry) await this.clock.wait(this.pace?.gap ?? STEP_GAP);
            this.hurry = false;
            onlyAnswers = true;
          }
          if (this.stopRequested) break;
          // Page mode: a `show` waits here for its picture part, so the + sentence after it
          // doesn't play before there is anything to see (never set on the desktop).
          if (!item.parallel && this.beforeStep) await this.beforeStep(item.step);
          if (this.stopRequested) break;
          this.played.push(item.step);
          this.heldItem = null;
          if (String(item.step?.do || '') !== 'answer') onlyAnswers = false;
          group.push(this.exec(item.step));
          this.stepsRun++;
          item = await queue.next();
          this.heldItem = item; // taken from the queue, not played yet (the notes' Show all)
          this.onHeld?.();
        }
        await Promise.all(group);
        // Desktop: a part the user tapped near the very end still gets its detour.
        if (this.afterSteps && !this.stopRequested) await this.afterSteps();
        if (queue.error && !this.stopRequested) await this.do_say({ who: 'me', text: queue.error, pose: 'shrug' });
        // Leave the finished picture up for a moment before cleaning up.
        if (!this.stopRequested) await this.clock.wait(queue.error ? 300 : this.endHold?.() ?? 2200);
      } catch (err) {
        console.error('lesson failed:', err?.stack || err);
      }
      if (thinking) this.hideThinking(me, thinking);
      this.lastOutcome = { stopped: !!this.stopRequested, steps: this.stepsRun, got: queue.total || 0, streamDone: !!queue.closed && !this.stopRequested };
      this.clock.reset();
      await this.endLesson();
      this.playing = false;
      this.queue = null;
    })();
    this.current = run;
    return run;
  }

  showThinking(a) {
    const b = new Bubble(a, 'Hmm, let me see...');
    this.showBubble(a, b);
    b.shown = b.text.length;
    a.setPose('think');
    a.tapFoot = true;
    return b;
  }

  hideThinking(a, b) {
    this.stage.bubbles.delete(b);
    if (a.bubble === b) a.bubble = null;
    a.tapFoot = false;
    if (a.pose === 'think') a.setPose('stand');
  }

  // A quick remark without starting a lesson (e.g. "select some text first").
  async remark(text, pose = 'shrug') {
    if (this.playing) return;
    const me = this.main;
    const b = new Bubble(me, text);
    this.showBubble(me, b);
    me.setPose(pose);
    const len = text.length;
    await this.clock.tween(len * 22, (t) => { b.shown = t * len; }, ease.linear);
    await this.clock.wait(1800 + len * 30);
    await this.clock.tween(160, (t) => { b.alpha = 1 - t; });
    this.stage.bubbles.delete(b);
    if (me.bubble === b) me.bubble = null;
    me.setPose('stand');
  }

  async stop() {
    if (!this.playing) return;
    this.stopRequested = true;
    this.queue?.end();
    this.clock.abort();
    await this.current;
  }

  async exec(step) {
    // A streamed parallel action may arrive while the user has paused.
    if (this.clock.paused) await this.clock.wait(1);
    if (this.stopRequested) return;
    if (!step || typeof step !== 'object') return;
    // Count steps that show something (not speech), so a sentence can tell whether
    // anything moved while it was said (see showSentence).
    const talkPose = step.do === 'pose' && /^(explain|think|stand|talk|speak|idle)$/i.test(String(step.pose || ''));
    if (!SPEECH.has(step.do) && !talkPose) this.shownCount = (this.shownCount || 0) + 1;
    // A recipe (data/recipes.txt): one line that expands into several actions.
    const recipe = this.recipes?.get(step.do);
    if (recipe) return this.runRecipe(recipe, step);
    // A group id used with a normal action: every member does it.
    const gref = step.who ?? (step.do === 'say' || step.do === 'think' ? null : step.id);
    if (GROUPABLE.has(step.do) && this.groups?.has(gref)) return this.groupDo(this.groups.get(gref), step);
    const fn = this[`do_${step.do}`];
    if (!fn) {
      console.warn('unknown action', step.do);
      this.onMissing?.('action', step.do);
      return;
    }
    try {
      await fn.call(this, step);
    } catch (err) {
      console.warn(`action "${step.do}" failed:`, err?.message || err);
    }
  }

  // ------------------------------------------------------------------ recipes
  setRecipes(text) {
    this.recipes = parseRecipes(text);
    this.builtIn = new Set(this.recipes.keys());
    console.log(`recipes: ${[...this.recipes.keys()].join(', ') || 'none'}`);
  }

  // A recipe Claude just defined in this lesson (brain/recipeblock.js): added on top of the
  // built-in ones. A built-in name is never replaced.
  addRecipes(text) {
    this.recipes ||= new Map();
    for (const [name, r] of parseRecipes(text)) if (!this.builtIn?.has(name)) this.recipes.set(name, r);
  }

  // Play a recipe's lines like a small script: + lines run together, [new] lines only
  // make something that isn't there yet. Recipes may use other recipes (max 4 deep).
  async runRecipe(recipe, step) {
    const depth = (step._depth || 0) + 1;
    if (depth > 4) { console.warn('recipe too deep:', recipe.name); return; }
    const items = expandRecipe(recipe, step, this.autoId++);
    let group = [];
    for (const it of items) {
      if (this.stopRequested) break;
      if (!it.parallel && group.length) {
        await Promise.all(group);
        group = [];
        await this.clock.wait(this.pace?.gap ?? STEP_GAP);
      }
      if (it.onlyNew && this.exists(it.step.id ?? it.step.who)) continue;
      group.push(this.exec({ ...it.step, _depth: depth }));
    }
    await Promise.all(group);
  }

  // Is this id on the board (or a group, or remembered from an earlier scene)?
  exists(id) {
    if (!id) return false;
    return Boolean(this.groups?.has(id) || this.stage.get(id) || this.revive(id));
  }

  // ------------------------------------------------------------------ helpers
  actor(id) {
    const a = this.stage.actors.get(id || 'me') || this.revive(id);
    if (!a || a.kind !== 'actor') { console.warn('no actor', id); return null; }
    return a;
  }

  // Who says / looks something up. Claude sometimes names a thing (an icon "eve", a "browser"
  // icon): then the narrator does it for that thing and points at it, instead of skipping the
  // line (tester, 2026-12-01: those sentences were never shown).
  speaker(who) {
    const x = this.stage.actors.get(who || 'me') || this.revive(who);
    if (x?.kind === 'actor') return x;
    const t = x || this.thing(who);
    if (!t || !this.main) { console.warn('no actor', who); return null; }
    this.pulse(t);
    this.do_pose({ who: this.main.id, pose: 'point', at: t.id, ms: 1 });
    return this.main;
  }

  thing(ref) {
    if (typeof ref !== 'string') return null;
    const t = this.stage.get(ref);
    if (t) return t;
    const r = this.revive(ref);
    // A card of a row comes back with its whole row (and the row's label), not alone.
    if (r && this.rowIds) {
      for (const [rid, ids] of this.rowIds) {
        if (!ids.includes(ref)) continue;
        for (const other of [...ids, `${rid}_label`]) if (other !== ref) this.revive(other);
        break;
      }
    }
    return r;
  }

  // ---- one part of the board (I-74): which thing is under the cursor, and which steps made it ----

  // The board thing at a screen point (props first, then helpers; never me, titles or lines).
  thingAt(sx, sy) {
    const [x, y] = this.stage.toStage(sx, sy);
    const props = [...this.stage.props.values()].reverse();
    for (const p of props) {
      if (!p.id || p.noBlock || p.alpha < 0.3 || p.pending || String(p.id).includes('__')) continue;
      if (['title', 'arrow', 'links', 'zoomframe'].includes(p.kind)) continue;
      const b = p.drawnBounds ? p.drawnBounds() : p.bounds(); // a floating 3D model: where it is drawn
      if (x >= b.x - 4 && x <= b.x + b.w + 4 && y >= b.y - 4 && y <= b.y + b.h + 4) return p;
    }
    for (const a of this.stage.actors.values()) if (a !== this.main && a.alpha > 0.3 && this.stage.hitActor(a, sx, sy)) return a;
    return null;
  }

  // A 3D model at a screen point, or null: it can be dragged round and zoomed at any time. Only
  // where it was drawn (D-021: it floats, so the rest of its layout box is the page underneath).
  card3dAt(sx, sy) {
    const [x, y] = this.stage.toStage(sx, sy);
    for (const p of [...this.stage.props.values()].reverse()) {
      if (p.kind !== 'card3d' || p.alpha < 0.3) continue;
      const b = p.drawnBounds ? p.drawnBounds() : p.bounds();
      if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) return p;
    }
    return null;
  }

  // A 3D model whose name pill or grip is at a screen point (a drag there moves it), or null.
  card3dGripAt(sx, sy) {
    const [x, y] = this.stage.toStage(sx, sy);
    for (const p of [...this.stage.props.values()].reverse()) if (p.kind === 'card3d' && p.gripAt?.(x, y)) return p;
    return null;
  }

  // Does a step mention this id (as its id, who, from, to, item, target, grid, a list of stops…)?
  // A card of a row counts its row (the `row id=nums` line made nums3).
  stepRefs(step, id) {
    if (!step || !id) return false;
    let rowId = null;
    for (const [rid, ids] of this.rowIds || []) if (ids.includes(id)) { rowId = rid; break; }
    for (const [k, v] of Object.entries(step)) {
      if (k === 'do' || k === 'text' || k === 'label') continue;
      const words = Array.isArray(v) ? v.map(String) : typeof v === 'string' ? v.split(/[\s,;]+/) : [];
      if (words.includes(id) || (rowId && words.includes(rowId))) return true;
    }
    return false;
  }

  // The steps to replay for one thing: from the title of the scene where it was made, to the
  // last step that used it. Null if no played step mentions it.
  partSteps(id) {
    const played = this.played || [];
    const first = played.findIndex((st) => this.stepRefs(st, id));
    if (first < 0) return null;
    let last = first;
    played.forEach((st, i) => { if (this.stepRefs(st, id)) last = i; });
    let start = first;
    while (start > 0 && played[start].do !== 'title') start--;
    const body = played.slice(start, last + 1).filter((st) => st.do !== 'board');
    // Things those steps use that were made in an earlier scene (scan grid=img, img from scene 1):
    // their making lines go first, so the replay has them too.
    const MAKERS = new Set(['icon', 'grid', 'vector', 'row', 'box', 'spawn', 'table', 'bars', 'token', 'group', 'text', 'write', 'molecule', 'model3d']);
    const madeAt = new Map();
    played.forEach((st, i) => { if (MAKERS.has(st.do) && st.id && i < start) madeAt.set(String(st.id), i); });
    const need = new Set();
    for (const st of body) {
      for (const [k, v] of Object.entries(st)) {
        if (k === 'do' || k === 'text' || k === 'label') continue;
        for (const w of Array.isArray(v) ? v.map(String) : typeof v === 'string' ? v.split(/[\s,;]+/) : []) if (madeAt.has(w)) need.add(madeAt.get(w));
      }
    }
    const before = [...need].sort((x, y) => x - y).map((i) => ({ ...played[i], parallel: false }));
    // After the scene's title (a title clears the board), before the rest of the scene.
    return body[0]?.do === 'title' ? [body[0], ...before, ...body.slice(1)] : [...before, ...body];
  }

  // A parsed step written back as a script line (for the model: "this is what the board did").
  static stepToLine(step) {
    if (!step?.do) return '';
    const parts = [step.do];
    for (const [k, v] of Object.entries(step)) {
      if (k === 'do' || k === 'parallel' || v == null || typeof v === 'object' && !Array.isArray(v)) continue;
      const val = Array.isArray(v) ? v.join(',') : String(v);
      parts.push(`${k}=${/[\s"]/.test(val) ? JSON.stringify(val) : val}`);
    }
    return parts.join(' ');
  }

  // Bring back something from an earlier scene (see `offstage`).
  revive(id) {
    const t = id && this.offstage.get(id);
    if (!t) return null;
    this.offstage.delete(id);
    if (t.kind === 'actor') {
      t.alpha = 1; t.scale = 0; t.held = null; t.bubble = null;
      t.reach.a = null; t.reach.b = null;
      if (!t.groupId) [t.x, t.y] = this.freeActorSpot([t.x, t.y]); // group members keep formation
      this.stage.addActor(t);
      this.stage.effects.push(new Poof(t.x, t.y - 58, t.color, 30));
      this.clock.tween(320, (k) => { t.scale = k; }, ease.backOut);
      return t;
    }
    t.holder = null; t.alpha = 0; t.progress = 1; t.alive = false;
    if (t.kind === 'icon') t.scale = 1;
    if (t.kind === 'box') t.items = [];
    if (t.kind === 'grid') { t.win = null; t.marks = []; }
    this.place(t, { at: [t.x, t.y] });
    this.stage.addProp(t);
    this.clock.tween(250, (k) => { t.alpha = k; });
    return t;
  }

  // Clear the board but remember the things (icons, boxes, cards, helpers) so a
  // later scene can bring them back by id. Arrows, marks and titles just go.
  async clearBoard({ keep = [] } = {}) {
    const me = this.main;
    const keepSet = new Set(keep);
    this.lastPlaced = null;
    this.titleProp = null;
    this.zoomFrame = null;
    if (!keepSet.has(me.held)) me.held = null;
    this.clearReach(me);
    const props = [...this.stage.props.values()].filter((p) => !keepSet.has(p));
    const actors = [...this.stage.actors.values()].filter((a) => a !== me && !keepSet.has(a));
    for (const p of props) {
      // Grids, bar charts and tables too (I-72): a later scene can scan the same grid again.
      if (['icon', 'box', 'label', 'grid', 'bars', 'table', 'card3d'].includes(p.kind) && !p.noBlock && p.id) this.offstage.set(p.id, p);
    }
    for (const a of actors) this.offstage.set(a.id, a);
    await Promise.all([
      ...props.map((p) => this.fadeRemove(p)),
      ...actors.map((a) => this.do_despawn({ id: a.id })),
    ]);
    for (const p of props) { p.holder = null; p.alpha = 1; }
  }

  // A literal point kept on the stage (page mode overrides it: the stage is the page).
  clampPt(p) { return clampPt(p); }

  // Centre of a thing, or a literal [x, y].
  point(ref) {
    if (Array.isArray(ref)) return this.clampPt(ref);
    const t = this.thing(ref);
    // One part of a 3D card (jet.fan; water.O1, or water.O for the first oxygen): where it is drawn now.
    if (!t && typeof ref === 'string' && ref.includes('.')) {
      const cut = ref.lastIndexOf('.');
      const card = this.thing(ref.slice(0, cut));
      const pt = card?.kind === 'card3d' ? card.partPoint(ref.slice(cut + 1)) : null;
      if (pt) return pt;
    }
    if (!t) {
      // A row of cards (row id=fr) is a place too: its middle (send from=fr, arrow to=fr).
      const ids = this.rowIds?.get(ref);
      const cards = ids?.map((i) => this.thing(i)).filter(Boolean);
      if (cards?.length) return [cards.reduce((s, c) => s + c.x, 0) / cards.length, cards.reduce((s, c) => s + c.y, 0) / cards.length];
      // Last: a part of a 3D card named on its own (send from=turbine to=nozzle; arrow from=mantle).
      if (typeof ref === 'string') {
        for (const c of [...this.stage.props.values()].reverse()) {
          if (c.kind !== 'card3d' || c.alpha < 0.3) continue;
          const pt = c.partPoint(ref);
          if (pt) return pt;
        }
      }
      return null;
    }
    if (t.kind === 'actor') return [t.x, t.y - 58];
    const b = t.bodyBounds ? t.bodyBounds() : t.bounds();
    return [b.x + b.w / 2, b.y + b.h / 2];
  }

  // The box around a row of cards (row id=w), or null.
  rowBounds(id) {
    const cards = this.rowIds?.get(id)?.map((i) => this.thing(i)).filter(Boolean);
    if (!cards?.length) return null;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const c of cards) { const r = c.bounds(); x0 = Math.min(x0, r.x); y0 = Math.min(y0, r.y); x1 = Math.max(x1, r.x + r.w); y1 = Math.max(y1, r.y + r.h); }
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }

  // Point on a thing's edge facing `toward` (for arrow endpoints).
  edgePoint(ref, toward, gap = 8) {
    const c = this.point(ref);
    const t = this.thing(ref);
    if (!t) return c;
    const b = t.bodyBounds ? t.bodyBounds() : t.bounds();
    const dx = toward[0] - c[0], dy = toward[1] - c[1];
    const sx = dx ? (b.w / 2 + gap) / Math.abs(dx) : Infinity;
    const sy = dy ? (b.h / 2 + gap) / Math.abs(dy) : Infinity;
    let k = Math.min(sx, sy, 1);
    // Leaving through the bottom of an icon = through its label: start/stop below the label
    // instead, so the line doesn't cross the text (seen: "battery 80%", "right camera").
    if (t.bodyBounds && dy > 0 && sy <= sx && t.label && !t.holder) {
      const f = t.bounds();
      const ex = dx > 0 ? (f.x + f.w + gap - c[0]) / dx : dx < 0 ? (f.x - gap - c[0]) / dx : Infinity;
      const ey = (f.y + f.h + gap - c[1]) / dy;
      k = Math.min(ex, ey, 1);
    }
    return [c[0] + dx * k, c[1] + dy * k];
  }

  // Where an actor should stand to be next to a thing (feet position).
  standPoint(actor, ref) {
    if (Array.isArray(ref)) return this.clampPt(ref);
    const t = this.thing(ref);
    if (!t) return null;
    if (t.kind === 'actor') {
      const side = actor.x <= t.x ? -1 : 1;
      return [t.x + side * 75, t.y];
    }
    const b = t.bounds();
    const side = actor.x <= b.x + b.w / 2 ? -1 : 1;
    return [side < 0 ? b.x - 24 : b.x + b.w + 24, b.y + b.h + 4];
  }

  // ---- auto-layout (see layout.js) ----
  // Put a new prop where the step wants it (at=x,y | at=id | right=id | above=id
  // | near=id ...) or, with no position, after the last placed thing; then move it
  // to the nearest spot where it doesn't overlap anything already on stage.
  place(p, step) {
    const pl = readPlacement(step);
    const s0 = p.scale;
    p.scale = 1;
    p.x = 0; p.y = 0;
    const b = p.bounds();
    p.scale = s0;
    const off = [b.x + b.w / 2, b.y + b.h / 2]; // bounds centre relative to (x, y)
    let want = null, bias = null;
    if (pl.rel) {
      const ref = this.thing(pl.ref);
      const rb = ref ? ref.bounds() : this.rowBounds(pl.ref); // near=<a row of cards> too
      if (rb) ({ pt: want, bias } = besidePoint(rb, pl.rel, b.w, b.h));
      else console.warn('place: no such thing', pl.ref);
    } else if (pl.at != null) {
      const c = this.point(pl.at);
      if (c) want = Array.isArray(pl.at) ? [c[0] + off[0], c[1] + off[1]] : c;
    }
    if (!want) {
      // Flow: to the right of the last thing placed, else top-left of the board.
      const last = this.lastPlaced && this.stage.props.get(this.lastPlaced.id) === this.lastPlaced ? this.lastPlaced : null;
      if (last) {
        const lb = last.bounds();
        ({ pt: want, bias } = besidePoint(lb, 'right', b.w, b.h));
        // No room on the right: wrap to a new row, like text (inside the zoom frame if any).
        const zf = this.zoomFrame;
        const right = zf ? zf.x + zf.w - 15 : 970, left = zf ? zf.x + 30 : 80;
        if (want[0] + b.w / 2 > right) { want = [left + b.w / 2, lb.y + lb.h + 40 + b.h / 2]; bias = [1, 0]; }
      } else if (this.zoomFrame) want = [this.zoomFrame.x + 40 + b.w / 2, this.zoomFrame.y + 45 + b.h / 2];
      else want = [300, 150];
    }
    const c = findSpot(want, b.w, b.h, obstacles(this.stage, { exclude: [p, p.id], bubbles: true }), { bias });
    p.x = c[0] - off[0];
    p.y = c[1] - off[1];
    this.lastPlaced = p;
    return [p.x, p.y];
  }

  // Show a bubble where it covers the least (props, other actors, other bubbles).
  // The visible screen in stage units (a speech bubble keeps on it).
  viewRect() {
    const st = this.stage;
    if (!st.s || typeof innerWidth === 'undefined') return null;
    const [x0, y0] = st.toStage(0, 0), [x1, y1] = st.toStage(innerWidth, innerHeight);
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }
  // What a bubble of `a` keeps off: the things on stage and his own face and body. Near the top of
  // the screen the spot over his head is held down onto his face (I-252): beside it is better.
  bubbleObstacles(a, b) {
    const [hx, hy] = a.headPoint();
    return [...obstacles(this.stage, { exclude: [a, b, a.bubble], bubbles: true }), { rect: { x: hx - 14, y: hy + 4, w: 28, h: Math.max(20, a.y - hy - 4) }, weight: 3, owner: a }];
  }
  showBubble(a, b) {
    b.layout(this.stage.wrap);
    const obs = this.bubbleObstacles(a, b);
    const view = this.viewRect();
    b.offset = bubbleOffset(b.bw, b.bh, (off) => { b.offset = off; return b.bounds(); }, obs, view);
    // Squeezed between the answer card and the screen's edge, a wide bubble had no free spot and
    // slid under the card (tester, 2026-12-11): try it narrower and taller, keep whichever is freer.
    const over = cost(b.bounds(), obs, 0);
    if (over > 0 && b.wrapW > 150) {
      const wide = { wrapW: b.wrapW, offset: b.offset };
      b.wrapW = Math.max(130, Math.round(b.wrapW * 0.55));
      b.layout(this.stage.wrap);
      b.offset = bubbleOffset(b.bw, b.bh, (off) => { b.offset = off; return b.bounds(); }, obs, view);
      if (cost(b.bounds(), obs, 0) >= over) { b.wrapW = wide.wrapW; b.layout(this.stage.wrap); b.offset = wide.offset; }
    }
    b.placedAt = [a.x, a.y];
    a.bubble = b;
    this.stage.bubbles.add(b);
  }

  // A bubble's spot is chosen when the sentence starts, but the speaker often moves while
  // talking (`point` / `+say`: it walks over to the thing). The bubble rides along and
  // can end up on top of other things (page mode: on the article text). When the speaker
  // stops somewhere new, choose the spot again (not while walking: it would jitter).
  // Also: something placed after the bubble may land under it (the + line of its sentence).
  // Every 300 ms a bubble that covers things looks for a clearly better spot (owner,
  // 2026-12-01: "bubbles cover images and objects"); it only moves when that halves the overlap.
  followBubbles() {
    const now = performance.now();
    for (const b of this.stage.bubbles) {
      const a = b.actor, p = b.placedAt;
      if (!a || !p || a.bubble !== b) continue;
      const d = Math.hypot(a.x - p[0], a.y - p[1]);
      if (d > 24 && !a.moving) {
        const obs = this.bubbleObstacles(a, b);
        b.offset = bubbleOffset(b.bw, b.bh, (off) => { b.offset = off; return b.bounds(); }, obs, this.viewRect());
        b.placedAt = [a.x, a.y];
      } else if (!a.moving && now - (b.checkedAt || 0) > 300) {
        b.checkedAt = now;
        const obs = this.bubbleObstacles(a, b);
        const cur = cost(b.bounds(), obs, 4);
        if (cur < 300) continue;
        const old = b.offset;
        const off = bubbleOffset(b.bw, b.bh, (o) => { b.offset = o; return b.bounds(); }, obs, this.viewRect());
        b.offset = off;
        if (cost(b.bounds(), obs, 4) > cur * 0.5) b.offset = old;
      }
    }
  }

  // A floor spot for a new stickman that isn't on top of another one.
  freeActorSpot([x, y]) {
    const others = [...this.stage.actors.values()];
    for (const dx of [0, 80, -80, 160, -160, 240, -240]) {
      const nx = Math.max(40, Math.min(960, x + dx));
      if (others.every((o) => Math.abs(o.x - nx) > 60 || Math.abs(o.y - y) > 50)) return [nx, y];
    }
    return [x, y];
  }

  // A loose card that came to rest on top of something slides to the nearest free spot,
  // so cards that land in the same place (three packets at a server) spread out.
  async settle(p) {
    if (!p || p.kind !== 'label' || p.holder || this.stage.props.get(p.id) !== p) return;
    for (const b of this.stage.props.values()) if (b.items?.includes(p)) return;
    const b = p.bounds();
    const obs = obstacles(this.stage, { exclude: [p, p.id], bubbles: true });
    if (!cost(b, obs, 6)) return;
    const c = findSpot([b.x + b.w / 2, b.y + b.h / 2], b.w, b.h, obs, { maxR: 200 });
    const [x0, y0] = [p.x, p.y], dx = c[0] - (b.x + b.w / 2), dy = c[1] - (b.y + b.h / 2);
    await this.clock.tween(220, (k) => { p.x = x0 + dx * k; p.y = y0 + dy * k; }, ease.out);
  }

  // A quick "bump" on something data passes through, so the eye follows the flow.
  pulse(t) {
    if (!t) return null;
    if (t.kind === 'actor') return this.clock.tween(240, (k) => { t.yOff = -10 * Math.sin(k * Math.PI); });
    const s0 = t.scale || 1;
    return this.clock.tween(280, (k) => { t.scale = s0 * (1 + 0.14 * Math.sin(k * Math.PI)); });
  }

  color(c) {
    if (!c) return ACCENTS[this.colorIdx++ % ACCENTS.length];
    return NAMED_COLORS[c] || c;
  }

  popIn(p, ms = 360) {
    return this.clock.tween(ms, (t) => { p.scale = 0.3 + 0.7 * t; p.alpha = Math.min(1, t * 2.5); }, ease.backOut);
  }

  // quick: the stickman going to or from what he explains. He sprints: the trip takes about the
  // same short time however far it is (owner, 2026-12-13: "it takes time while running, it should
  // be fast"; across a wide screen it took over 2 s). Walks inside a story keep their pace.
  async walkTo(a, dest, { run = false, quick = run && a === this.main } = {}) {
    if (!dest) return;
    a.stopMove?.(); // a celebration move still playing ends when it has to go somewhere
    const [x0, y0] = [a.x, a.y];
    const dist = Math.hypot(dest[0] - x0, dest[1] - y0);
    if (dist < 3) return;
    a.face(dest[0]);
    a.gait = run || dist > (quick ? 90 : 260) ? 'run' : 'walk';
    const speed = a.gait === 'run' ? 380 : 175;
    const normal = (dist / speed) * 1000 * 1.1;
    const ms = quick ? Math.min(normal, SPRINT_MS, 200 + dist * 0.5) : normal;
    // Longer strides in a sprint, or the legs would blur (24 = about 4 strides a second).
    const stride = Math.max(a.gait === 'run' ? 30 : 21, dist / (ms / 1000) / 24);
    let px = x0, py = y0;
    // Anticipation: a tiny wind-up (lean back, knees bend) before moving off.
    if (dist > 40 && !a.held) {
      const prev = a.pose;
      a.setPose('ready');
      a.squish(0.08);
      await this.clock.wait(quick ? 50 : a.gait === 'run' ? 140 : 100);
      a.setPose(prev === 'ready' ? 'stand' : prev);
    }
    a.squish(-0.1); // stretch as it pushes off
    if (a.gait === 'run') this.stage.effects.push(new Dust(a.x, a.y, -a.facing, 3, 0.8));
    a.moving = true;
    // Speeds up, cruises, slows down (the step cycle follows the real distance, so
    // feet never slide). A little longer than constant speed to make up for the ramps.
    await this.clock.tween(ms, (t) => {
      a.x = lerp(x0, dest[0], t);
      a.y = lerp(y0, dest[1], t);
      a.phase += Math.hypot(a.x - px, a.y - py) / stride;
      px = a.x; py = a.y;
    }, ease.walk);
    a.moving = false;
    // Arriving: a little squash (a skid and dust when running).
    a.squish(a.gait === 'run' ? 0.2 : 0.07);
    if (a.gait === 'run') this.stage.effects.push(new Dust(a.x + a.facing * 6, a.y, a.facing, 4, 0.8));
  }

  async reachTo(a, pt, ms = 220, e) {
    a.reach.a = { pt, w: 0 };
    await this.clock.tween(ms, (t) => { if (a.reach.a) a.reach.a.w = t; }, e);
  }

  clearReach(a) {
    if (!a.held) { a.reach.a = null; a.reach.b = null; }
    else if (a.held.kind === 'icon') a.reach.a = null;
  }

  // A list of points: "x,y x,y ..." or ids, or an array of points.
  points(v) {
    if (Array.isArray(v) && v.length === 2 && typeof v[0] === 'number') return [this.point(v)];
    if (Array.isArray(v)) return v.map((x) => this.point(x)).filter(Boolean);
    return String(v || '').split(/[\s;]+/).filter(Boolean).map((tok) => {
      const m = tok.match(/^(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)$/);
      return m ? this.point([Number(m[1]), Number(m[2])]) : this.point(tok);
    }).filter(Boolean);
  }

  // Put an object in a stickman's hand (one-hand grip for icons).
  hold(a, it) {
    if (a.held && a.held !== it && a.held.aims) {
      // A weapon/tool gets slung on the back (hidden) so the hand is free;
      // shoot re-equips it.
      const w = a.held;
      w.holder = null;
      w.alpha = 0;
      a.stashed = w;
      a.held = null;
    }
    if (a.held && a.held !== it) {
      const old = a.held;
      old.holder = null;
      old.rot = 0; old.flipY = false;
      old.x = a.x + a.facing * 30; old.y = a.y - 12;
      old.scale = old.kind === 'icon' ? 0.6 : 1;
    }
    this.takeOut(it);
    it.holder = a;
    a.held = it;
    if (it.kind === 'icon') {
      it.aims = AIMED.has(it.icon);
      it.scale = HOLD_SCALE[it.icon] ?? (it.pic ? 0.45 : 0.55); // pictures are solid, so they look bigger
    }
  }

  async rise(a) {
    if (!a.bodyRot) return;
    const r0 = a.bodyRot;
    a.setPose('crouch');
    await this.clock.tween(380, (t) => { a.bodyRot = r0 * (1 - t); }, ease.inOut);
    a.bodyRot = 0;
    a.setPose('stand');
    a.mood = null;
    a.squish(0.15);
    await this.clock.wait(120);
  }

  async fadeRemove(p, ms = 260) {
    await this.clock.tween(ms, (t) => { p.alpha = 1 - t; });
    if (this.stage.props.get(p.id) === p) this.stage.props.delete(p.id);
  }

  // ------------------------------------------------------------------ lesson
  async beginLesson() {
    const { stage } = this;
    const me = this.main;
    this.sceneNo = 0; this.joyScene = null; // per lesson: the first title has no pause (do_title)
    await Promise.all([
      this.clock.tween(350, (t) => { stage.backdrop.alpha = t; }),
      this.walkTo(me, LESSON_START, { run: true }),
    ]);
    me.face(me.x + 10);
    me.setPose('stand');
  }

  async endLesson() {
    const { stage } = this;
    const me = this.main;
    this.lastPlaced = null;
    this.titleProp = null;
    this.zoomFrame = null;
    this.rowIds = null;
    this.groups = null;
    this.offstage.clear();
    for (const b of stage.bubbles) b.alpha = 0;
    stage.bubbles.clear();
    for (const a of stage.actors.values()) a.held = null;
    for (const p of stage.props.values()) p.holder = null;
    me.bubble = null;
    this.clearReach(me);
    me.setPose('stand');
    await Promise.all([
      stage.camHome(450),
      ...[...stage.props.values()].map((p) => this.fadeRemove(p, 300)),
      ...[...stage.actors.values()].filter((a) => a !== me).map((a) => this.do_despawn({ id: a.id })),
    ]);
    me.yOff = 0;
    me.bodyRot = 0;
    me.mood = null;
    me.talking = false;
    me.tapFoot = false;
    const b0 = stage.backdrop.alpha; // 0 when the board was never shown (circle lessons)
    await Promise.all([
      this.clock.tween(400, (t) => { stage.backdrop.alpha = b0 * (1 - t); }),
      this.walkTo(me, stage.restPoint(), { run: true }),
    ]);
    me.face(me.x - 10);
    me.setPose('stand');
  }

  // ================================================================= ACTIONS
  // Actors -----------------------------------------------------------------

  async do_spawn(step) {
    const { id, at, to, color, label } = step;
    if (!id || this.stage.actors.has(id)) return;
    this.offstage.delete(id);
    const noun = String(label || id).toLowerCase().replace(/[^a-z ]/g, '').trim().split(' ').pop();
    const nounS = noun.endsWith('s') ? noun.slice(0, -1) : noun;
    const place = `${id} ${label || ''}`.toLowerCase().replace(/[^a-z ]/g, ' ').split(/\s+/).find((w) => PLACES.has(w));
    if (place && !HUMAN.has(noun)) {
      await this.do_icon({ ...step, id, kind: place, label: label || id });
      return;
    }
    // Many people as one stickman (`spawn id=north_army label="Union army"`, seen in a v18
    // Civil War lesson): make a group instead, so battles look like battles.
    const words = `${id} ${label || ''}`.toLowerCase().replace(/[^a-z ]/g, ' ').split(/\s+/);
    const crowd = !words.some((w) => ONE_OF.has(w)) && words.find((w) => CROWDS.has(w));
    if (crowd && !this.groups?.has(id)) {
      const soldiers = /^(army|armies|troops|soldiers|militia|navy|rebels|knights|warriors)$/.test(crowd);
      let p = Array.isArray(at) ? clampPt(at) : this.point(at);
      // The spot was meant for one person; five need ~170 wide. Don't stand on the narrator.
      const me = this.stage.actors.get('me');
      if (p && me && Math.abs(p[0] - me.x) < 84 + 50) p = [Math.min(900, me.x + 84 + 60), p[1]];
      await this.do_group({ id, n: 5, at: p || undefined, label: label || id, color, kind: soldiers ? 'soldier' : 'person' });
      if (to) await this.exec({ do: 'walk', who: id, to });
      return;
    }
    if (NON_HUMAN.has(noun) || NON_HUMAN.has(nounS)) {
      await this.do_icon({ ...step, id, kind: noun, label: label && label.toLowerCase() !== noun ? label : '', color });
      if (to) await this.do_fly({ id, path: [this.point(to)] });
      return;
    }
    let start = this.point(at) || [500, 500];
    const src = this.thing(at);
    if (src?.kind === 'actor') start = [src.x + src.facing * 30, src.y];
    else if (Array.isArray(at)) start = this.freeActorSpot(this.clampPt(at));
    const a = new Stickman({ id, x: start[0], y: start[1], color: this.color(color), label: label || '' });
    a.scale = 0;
    this.stage.addActor(a);
    this.stage.effects.push(new Poof(a.x, a.y - 58, a.color, 30));
    await this.clock.tween(380, (t) => { a.scale = t; }, ease.backOut);
    a.squish(0.25);
    this.stage.effects.push(new Dust(a.x, a.y, 0, 4, 0.7));
    a.setMood('happy', 1.2);
    if (to) await this.walkTo(a, this.standPoint(a, to));
  }

  async do_despawn({ id }) {
    const a = this.stage.actors.get(id);
    if (!a || a === this.main) return;
    if (a.bubble) { this.stage.bubbles.delete(a.bubble); a.bubble = null; }
    if (a.held) { const it = a.held; a.held = null; it.holder = null; this.fadeRemove(it, 200); }
    this.stage.effects.push(new Poof(a.x, a.y - 58, a.color, 30));
    await this.clock.tween(240, (t) => { a.scale = 1 - t; a.alpha = 1 - t; }, ease.in);
    this.stage.actors.delete(id);
  }

  async do_walk({ who, to, run }) {
    // "walk who=robot" where the robot is an icon (a thing, not a stickman): it glides there.
    if (who && !this.stage.actors.get(who)) {
      const t = this.thing(who);
      if (t && t.kind !== 'actor') {
        let dest = Array.isArray(to) ? clampPt(to) : null;
        // A spot on top of another thing (robot walks "to" the box): stop beside that thing.
        const under = dest && [...this.stage.props.values()].find((p) => {
          if (p === t || p.holder || p.noBlock || !p.bounds || ['arrow', 'mark', 'measure', 'title'].includes(p.kind)) return false;
          const b = p.bounds();
          return dest[0] > b.x - 20 && dest[0] < b.x + b.w + 20 && dest[1] > b.y - 20 && dest[1] < b.y + b.h + 20;
        });
        const r = under || (!dest && this.thing(to));
        if (r) { // stop beside it, not on top of it
          const b = r.bounds(), tb = t.bounds();
          const side = t.x <= b.x + b.w / 2 ? -1 : 1;
          dest = [side < 0 ? b.x - tb.w / 2 - 16 : b.x + b.w + tb.w / 2 + 16, b.y + b.h / 2];
        }
        return dest ? this.do_move({ id: who, to: clampPt(dest) }) : undefined;
      }
    }
    const a = this.actor(who);
    if (!a) return;
    this.clearReach(a);
    await this.rise(a);
    await this.walkTo(a, this.standPoint(a, to), { run, quick: false });
    const tp = this.point(to);
    if (tp && !Array.isArray(to)) a.face(tp[0]);
  }

  async do_run(step) { return this.do_walk({ ...step, run: true }); }

  async do_jump({ who, to }) {
    const a = this.actor(who);
    if (!a) return;
    const dest = this.standPoint(a, to) || [a.x, a.y];
    const [x0, y0] = [a.x, a.y];
    const dist = Math.hypot(dest[0] - x0, dest[1] - y0);
    a.face(dest[0]);
    a.setPose('crouch');
    a.squish(0.22);
    await this.clock.wait(150);
    a.setPose('jump');
    a.squish(-0.35); // stretch on take-off
    this.stage.effects.push(new Dust(a.x, a.y, 0, 4, 0.7));
    const h = 70 + dist * 0.25;
    await this.clock.tween(420 + dist * 0.6, (t) => {
      a.x = lerp(x0, dest[0], t);
      a.y = lerp(y0, dest[1], t);
      a.yOff = -h * 4 * t * (1 - t);
    }, ease.linear);
    a.yOff = 0;
    a.setPose('crouch');
    a.squish(0.4); // squash on landing
    this.stage.effects.push(new Dust(a.x, a.y, 0, 6, 1));
    await this.clock.wait(130);
    a.setPose('stand');
  }

  async do_face({ who, at }) {
    const a = this.actor(who);
    const p = this.point(at);
    if (a && p) a.face(p[0]);
  }

  async do_pose({ who, pose, at, ms, mood }) {
    const a = this.actor(who);
    if (!a) return;
    a.stopMove?.();
    this.clearReach(a);
    // A mood word used as a pose ("pose=happy") sets the face instead.
    if (!POSES[pose] && MOODS.has(String(pose).toLowerCase())) { mood = String(pose).toLowerCase(); pose = a.pose; }
    pose = POSES[pose] ? pose : POSE_ALIASES[String(pose).toLowerCase()] || 'stand';
    if (pose !== 'down') await this.rise(a);
    a.setPose(pose);
    if (MOODS.has(mood)) a.setMood(mood, 3);
    if (pose === 'cheer') {
      a.squish(-0.25); // jump for joy
      const [hx, hy] = a.headPoint();
      this.stage.effects.push(new Sparkle(hx, hy - 10, { r: 40, n: 6 }));
      this.joyMove(a);
    }
    const p = at && this.point(at);
    if (p) {
      a.face(p[0]);
      if (pose === 'point') {
        // Aim the arm along the line to the target.
        const sk = a.skeleton();
        const dx = p[0] - sk.shoulder[0], dy = p[1] - sk.shoulder[1];
        const d = Math.hypot(dx, dy) || 1;
        // Anticipation: pull the hand back toward the chest, then thrust it out.
        await this.reachTo(a, [sk.shoulder[0] - (dx / d) * 6, sk.shoulder[1] + 14], 110);
        a.squish(-0.06);
        await this.reachTo(a, [sk.shoulder[0] + (dx / d) * 34, sk.shoulder[1] + (dy / d) * 34], 260, ease.softBack);
      }
    }
    await this.clock.wait(ms ?? (pose === 'nod' ? 900 : 450));
  }

  async do_point(step) { return this.do_pose({ ...step, pose: 'point' }); }

  // Speech bubble. Typing speed + a reading pause scale with the text length.
  async do_say({ who, text, ms, pose, mood }) {
    const a = this.speaker(who);
    if (!a || !text) return;
    // One speaker says one thing at a time (I-85): `say A` then `+say B` (or `+think`) by the
    // same actor start together, and B used to delete A's bubble at once, so A was never seen.
    // B now waits for A to finish.
    // clock.abort() on Stop resolves every tween, so a waiting sentence never hangs.
    const before = a.sayChain;
    let release;
    const mine = new Promise((r) => { release = r; });
    a.sayChain = mine;
    try {
      if (before) await before;
      if (this.stopRequested && this.playing) return;
      await this.sayNow(a, { text, ms, pose, mood });
    } finally {
      release();
      if (a.sayChain === mine) a.sayChain = null;
    }
  }

  // Stop the sentence being said and go straight on to the next step, with no pause between.
  cutSpeech(a = this.main) {
    if (!a?.cutSay) return;
    this.hurry = true;
    a.cutSay();
  }

  async sayNow(a, { text, ms, pose, mood }) {
    text = String(text ?? '');
    const P = { hold: 1100, perChar: 55, type: 30, ...this.pace };
    this.showSentence(a, String(text), (ms ?? P.hold + String(text).length * P.perChar) + String(text).length * P.type);
    // The face matches the sentence: given mood=, or guessed from the punctuation.
    const t = String(text).trim();
    const m = MOODS.has(mood) ? mood : /!$/.test(t) ? 'happy' : /\?$/.test(t) ? 'curious' : null;
    if (m) a.setMood(m, Infinity);
    if (a.bubble) this.stage.bubbles.delete(a.bubble);
    const b = new Bubble(a, text);
    this.showBubble(a, b);
    const prevPose = a.pose;
    const autoPose = pose || (a.pose === 'stand' && !a.held ? 'explain' : null);
    if (autoPose) { this.clearReach(a); a.setPose(autoPose); }
    const len = String(text).length;
    a.talking = true;
    // cutSpeech ends the sentence at once (guidance: the next step is here).
    let isCut = false;
    const cut = new Promise((r) => { a.cutSay = () => { isCut = true; r(); }; });
    const unlessCut = (p) => (isCut ? null : Promise.race([p(), cut]));
    await unlessCut(() => this.clock.tween(len * P.type, (t) => { b.shown = t * len; }, ease.linear));
    a.talking = false;
    // Long enough to read it twice at a child's pace.
    await unlessCut(() => this.clock.wait(ms ?? P.hold + len * P.perChar));
    await unlessCut(() => this.clock.tween(160, (t) => { b.alpha = 1 - t; }));
    a.cutSay = null;
    this.stage.bubbles.delete(b);
    if (a.bubble === b) a.bubble = null;
    if (m && a.mood === m) a.setMood(m, 0.6); // let the look fade out shortly after
    if (autoPose && a.pose === autoPose) a.setPose(prevPose === autoPose ? 'stand' : prevPose);
  }

  // "Show every sentence": if nothing on the board moves or changes while a sentence
  // is being said (the script gave no + action with it), the engine shows what it can:
  // the speaker points at the thing the sentence is about and it pulses with a glow.
  showSentence(a, text, sayMs) {
    const before = this.shownCount || 0;
    setTimeout(async () => {
      if (!this.playing || (this.shownCount || 0) !== before || a.moving) return;
      const t = this.mentioned(text, a);
      if (!t) return;
      const b = t.bounds();
      const c = [b.x + b.w / 2, b.y + b.h / 2];
      a.face(c[0]);
      if (!a.held) {
        const sk = a.skeleton();
        const dx = c[0] - sk.shoulder[0], dy = c[1] - sk.shoulder[1], d = Math.hypot(dx, dy) || 1;
        this.reachTo(a, [sk.shoulder[0] + (dx / d) * 34, sk.shoulder[1] + (dy / d) * 34], 260, ease.softBack);
      }
      this.pulse(t);
      // No highlighter bar under a floating 3D model (D-021): with no card behind it the bar
      // showed as a yellow stripe across the model's box. It is pointed at, that is all.
      const m = t.kind === 'card3d' ? null : this.stage.addProp(new Mark({ id: `auto${this.autoId++}`, target: b, style: 'highlight' }));
      if (m) { m.progress = 0; await this.clock.tween(400, (k) => { m.progress = k; }, ease.out); }
      await this.clock.wait(Math.max(600, sayMs - 1200));
      if (a.reach.a && !a.held) this.clearReach(a);
      if (m) await this.fadeRemove(m, 300);
    }, 350); // give a streamed "+" line a moment to arrive first
  }

  // The thing on the board a sentence talks about: best overlap between the sentence's
  // words and each thing's id / label / text / icon name.
  mentioned(text, speaker) {
    const words = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9\u00c0-\u024f ]+/g, ' ').split(/\s+/)
      .filter((w) => w.length > 2 && !STOP_WORDS.has(w)).map((w) => w.replace(/s$/, ''));
    const said = new Set(words(text));
    if (!said.size) return null;
    let best = null, bestScore = 0;
    const consider = (t, names) => {
      if (!t || t === speaker || t.alpha < 0.2 || t.holder || t.kind === 'title' || t.kind === 'mark' || t.kind === 'arrow' || t.kind === 'links') return;
      const ws = new Set(names.flatMap(words));
      let score = 0;
      for (const w of ws) if (said.has(w)) score += w.length > 4 ? 2 : 1;
      if (score > bestScore) { bestScore = score; best = t; }
    };
    for (const p of this.stage.props.values()) consider(p, [p.id, p.label, p.text, p.icon, p.name]);
    for (const x of this.stage.actors.values()) if (x !== this.main) consider(x, [x.id, x.label]);
    return best;
  }

  async do_think(step) { return this.do_say({ ...step, pose: 'think' }); }

  // Props -------------------------------------------------------------------

  // Write text on stage letter by letter; if `who` is given, the stickman
  // walks over and its hand follows the pen.
  async do_write(step) {
    const { who, text, size, color } = step;
    const id = step.id || `t${this.autoId++}`;
    const lbl = new Label({ id, text, size, color: color && this.color(color) });
    const p = this.place(lbl, step);
    lbl.shown = 0;
    // Added now (not drawn yet) so the spot is reserved while the writer walks over.
    lbl.pending = true;
    this.stage.addProp(lbl);
    const a = who ? this.actor(who) : null;
    if (a) {
      const w = measure(lbl.text, lbl.size);
      await this.walkTo(a, [p[0] - w / 2 - 36, p[1] + 80]);
      a.face(p[0] + 1000);
      a.setPose('write');
    }
    lbl.pending = false;
    const len = lbl.text.length;
    await this.clock.tween(len * 55 + 150, (t) => {
      lbl.shown = t * len;
      if (a) {
        const vis = lbl.text.slice(0, Math.floor(lbl.shown));
        const x = lbl.x - measure(lbl.text, lbl.size) / 2 + measure(vis, lbl.size);
        a.reach.a = { pt: [x, lbl.y + lbl.size * 0.35], w: Math.min(1, t * 6) };
      }
    }, ease.linear);
    if (a) { a.reach.a = null; a.setPose('stand'); }
  }

  async do_text(step) {
    const { id, text, size, color } = step;
    const lbl = new Label({ id: id || `t${this.autoId++}`, text, size, color: color && this.color(color) });
    this.place(lbl, step);
    this.stage.addProp(lbl);
    await this.popIn(lbl);
  }

  // A value card. `holder` puts it straight into someone's hands; `in` drops it in a box.
  async do_token(step) {
    const { text, holder, in: inBox, color } = step;
    const id = step.id || `k${this.autoId++}`;
    // holder= a thing that isn't a person (holder=laptop): put the card next to it.
    if (holder && !this.stage.actors.has(holder) && this.thing(holder)) step = { ...step, near: holder, holder: undefined };
    const p = this.point(step.holder || inBox) || [500, 300];
    const tok = new Label({ id, text, x: p[0], y: p[1], chip: true, color: color && this.color(color) });
    const a = step.holder && this.actor(step.holder);
    const box = inBox && this.thing(inBox);
    if (!a && box?.kind !== 'box') this.place(tok, step);
    this.stage.addProp(tok);
    if (a) {
      // A new card replaces the one in hand (the question is used up, the answer appears).
      if (a.held && !a.held.aims) { const old = a.held; old.holder = null; this.fadeRemove(old, 180); }
      a.held = tok; tok.holder = a; tok.scale = 0.85;
      this.stage.effects.push(new Poof(p[0], p[1], a.color, 16));
      return;
    }
    if (box?.kind === 'box') this.putInBox(box, tok);
    await this.popIn(tok);
    if (box?.kind === 'box') this.arrangeBox(box); // popIn reset the card's size
  }

  async do_box(step) {
    const { id, w, h, label, value, who, color } = step;
    const box = new Box({ id: id || `b${this.autoId++}`, w, h, label, value, color: color && this.color(color) });
    const p = this.place(box, step);
    this.stage.addProp(box);
    box.progress = 0;
    const a = who && this.actor(who);
    if (a) { a.setPose('point'); a.face(p[0]); await this.reachTo(a, p, 150); }
    await this.clock.tween(550, (t) => { box.progress = t; }, ease.out);
    if (a) { this.clearReach(a); a.setPose('stand'); }
  }

  // Any noun works: our own icons first, then the 4,600-icon library; if nothing
  // matches, a labelled box stands in (and the miss is logged so we can add it).
  async do_icon(step) {
    let { id, kind, at, label, who, color, holder, size } = step;
    id = id || `i${this.autoId++}`;
    if (!holder && HUMAN.has(String(kind || '').toLowerCase().trim()) && !this.stage.actors.has(id)) {
      // Icon points are centres; a stickman's y is its feet.
      const pt = Array.isArray(at) ? [at[0], Math.min(560, at[1] + 55)] : (this.point(at) || undefined);
      return this.do_spawn({ id, at: pt, label: label || kind, color });
    }
    // An object placed *at* a stickman goes into their hand.
    if (!holder && typeof at === 'string' && this.stage.actors.has(at)) holder = at;
    if (typeof size === 'string') size = SIZE_WORDS[size.toLowerCase()] ?? (Number(size) || 1);
    size = Number(size) || 1;
    // Claude sometimes means pixels (size=60). Icons are ~80px at size 1.
    if (size > 4) size /= 80;
    size = Math.max(0.35, Math.min(2.2, size));
    const owner = holder && this.actor(holder);
    let p = owner ? [owner.x, owner.y - 60] : [500, 300];
    const spec = { id, kind, x: p[0], y: p[1], label, size, color: color && this.color(color) };
    kind = specificKind(kind, label, id); // "kind=cell label=camera" → camera
    spec.kind = kind;
    // Colour picture first (if one fits), else a line icon (ours, then Tabler).
    let found = findIcon(kind);
    if (found?.picture) {
      // Loads in a few ms; if it fails, fall back to the line icon.
      const ok = await Promise.race([loadPicture(found.name), new Promise((r) => setTimeout(r, 600))]);
      if (ok) Object.assign(spec, { picture: true, name: found.name, facesLeft: FACES_LEFT.has(found.name) });
      else found = findIcon(kind, { lineOnly: true });
    }
    // Our hand-made line icons (server, database…) beat Tabler's when there's no picture.
    if (!spec.picture && !ICON_KINDS.includes(kind)) {
      if (found) Object.assign(spec, { polys: iconPolylines(found.name, found.ds), name: found.name });
      else {
        this.onMissing?.('icon', kind);
        const text = label || String(kind || '?');
        return this.do_box({ ...step, id, label: '', value: text, w: Math.max(80, measure(text, 24) + 30), h: 56 });
      }
    }
    const ic = new Icon(spec);
    if (!owner && step.noPlace && this.point(at)) { p = this.point(at); ic.x = p[0]; ic.y = p[1]; } // group members keep formation
    else if (!owner) p = this.place(ic, step);
    this.stage.addProp(ic);
    // A bird (or butterfly…) placed in the sky stays alive: it flaps and bobs.
    if (FLAPPERS.has(ic.icon) && p[1] < 430 && !owner) ic.alive = true;
    if (owner) {
      this.hold(owner, ic);
      this.stage.effects.push(new Poof(ic.x, ic.y, owner.color, 14));
      return this.popIn(ic, 260);
    }
    ic.progress = 0;
    const a = who && this.actor(who);
    if (a) { a.setPose('point'); a.face(p[0]); await this.reachTo(a, p, 150); }
    this.stage.effects.push(new Poof(ic.x, ic.y, '#8c959f', 16 * (ic.scale || 1)));
    await this.clock.tween(800, (t) => { ic.progress = t; }, ease.inOut);
    if (a) { this.clearReach(a); a.setPose('stand'); }
  }

  async do_arrow({ id, from, to, label, bend, dashed, color }) {
    const c0 = this.point(from), c1 = this.point(to);
    if (!c0 || !c1) return;
    const p0 = this.edgePoint(from, c1), p1 = this.edgePoint(to, c0);
    id = id || `a${this.autoId++}`;
    const make = (b) => new Arrow({ id, from: p0, to: p1, label, bend: b, dashed, color: color && this.color(color) });
    // Auto-layout: bend the side that crosses fewer things, and put the label
    // in a free spot along the line.
    const obs = obstacles(this.stage, { exclude: [id, from, to] });
    const crossing = (a) => polyRects(a.pts.slice(3, -3), 6).reduce((s, r) => s + cost(r, obs, 2), 0);
    let ar;
    if (bend != null) ar = make(Math.max(-0.7, Math.min(0.7, Number(bend) || 0)));
    else {
      const opts = [0.15, -0.15, 0.3, -0.3, 0.5, -0.5, 0.7, -0.7].map((b) => {
        const a = make(b);
        return { a, c: crossing(a) + Math.abs(b) * 400 };
      });
      ar = opts.reduce((m, o) => (o.c < m.c ? o : m)).a;
    }
    if (label) {
      const [w, h] = ar.labelSize();
      const own = polyRects(ar.pts, 7).map((r) => ({ rect: r, weight: 1 }));
      let best = null, bestS = Infinity;
      for (const t of [0.5, 0.4, 0.6, 0.3, 0.7, 0.22, 0.78]) {
        const { p, n } = ar.at(t);
        const d = Math.abs(n[0]) * (w / 2) + Math.abs(n[1]) * (h / 2) + 5;
        for (const side of [1, -1]) {
          const c = [p[0] + n[0] * d * side, p[1] + n[1] * d * side];
          const s = cost(ar.labelRect(c), [...obs, ...own], 3) * 4 + Math.abs(t - 0.5) * 120 + (side < 0 ? 6 : 0);
          if (s < bestS) { bestS = s; best = c; }
        }
      }
      ar.labelPos = best;
    }
    this.stage.addProp(ar);
    ar.progress = 0;
    await this.clock.tween(300 + Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) * 0.9, (t) => { ar.progress = t; }, ease.inOut);
  }

  async mark(style, { id, target, color }) {
    const t = this.thing(target);
    if (!t) return;
    const m = this.stage.addProp(new Mark({ id: id || `m${this.autoId++}`, target: t.bounds(), style, color }));
    m.progress = 0;
    await this.clock.tween(450, (k) => { m.progress = k; }, ease.out);
  }
  do_highlight(step) { return this.mark('highlight', step); }
  do_cross(step) { return this.mark('cross', step); }
  do_circle(step) { return this.mark('circle', step); }

  // Change a box's value or a label's text in place.
  async do_set({ id, text, value }) {
    const t = this.thing(id);
    // set on a row (set id=nums text="1,3,5,8"): each card takes its new value, left to right.
    const rowCards = !t && this.rowIds?.get(id);
    if (rowCards) {
      const vals = splitList(text ?? value);
      await Promise.all(rowCards.map(async (cid, i) => {
        if (vals[i] == null || String(this.thing(cid)?.text) === vals[i]) return;
        await this.clock.wait(i * 90);
        await this.do_set({ id: cid, text: vals[i] });
      }));
      return;
    }
    if (!t) return;
    await this.clock.tween(140, (k) => { t.alpha = 1 - k * 0.7; });
    const before = t.bounds();
    // A box set to a value shows that value: cards sitting in it would hide it (they did: the
    // answer box stayed covered by the last card sent in, tester 2026-12-01).
    if (t.kind === 'box') { t.value = value ?? text ?? ''; for (const it of t.items.splice(0)) this.fadeRemove(it, 200); }
    else if ('text' in t) { t.text = String(text ?? value ?? ''); t.shown = t.text.length; }
    // A longer text must not run into its neighbours (a row of cards): it shrinks to its old
    // width (not below 60%), and if it still covers something it moves to a free spot.
    if (t.kind === 'label' && !t.holder) {
      const obs = obstacles(this.stage, { exclude: [t, t.id], bubbles: true });
      const b = t.bounds();
      if (b.w > before.w + 2 && cost(b, obs, 4) > 0) t.scale = Math.max(0.6, (t.scale || 1) * before.w / b.w);
      if (cost(t.bounds(), obs, 4) > 0) this.settle(t);
    }
    this.stage.effects.push(new Sparkle(t.x, t.y, { r: 26, n: 4 }));
    await this.clock.tween(180, (k) => { t.alpha = 0.3 + 0.7 * k; });
  }

  // Magically move any prop.
  async do_move({ id, to, ms }) {
    const t = this.thing(id);
    let p = this.point(to);
    if (!t || !p || t.kind === 'actor') return;
    const [x0, y0] = [t.x, t.y];
    // Never onto a 3D model: the script's coordinates are a guess, and a thing moved onto a model
    // hid it (tester T7: `move id=plane to=900,110` landed on the jet). Only then is the spot moved,
    // to the nearest free place; any other move goes exactly where the script says.
    if (t.kind !== 'card3d') {
      const b0 = t.bounds(), b = { ...b0, x: b0.x + p[0] - x0, y: b0.y + p[1] - y0 };
      const on3d = [...this.stage.props.values()].some((c) => c.kind === 'card3d' && c !== t && !c.holder && c.alpha > 0.2 && overlapArea(b, c.drawnBounds()) > 0);
      if (on3d) {
        const c = findSpot([b.x + b.w / 2, b.y + b.h / 2], b.w, b.h, obstacles(this.stage, { exclude: [t, t.id], bubbles: true }), { maxR: 400 });
        p = [p[0] + c[0] - (b.x + b.w / 2), p[1] + c[1] - (b.y + b.h / 2)];
      }
    }
    // Things glide on a small arc (lift, travel, set down) with a soft landing.
    const d = Math.hypot(p[0] - x0, p[1] - y0);
    const lift = Math.min(36, d * 0.12);
    await this.clock.tween(ms ?? Math.max(450, 300 + d * 0.9), (k) => {
      t.x = lerp(x0, p[0], k);
      t.y = lerp(y0, p[1], k) - lift * 4 * k * (1 - k);
    }, ease.smooth);
    this.pulse(t);
    await this.settle(t);
  }

  async do_remove({ id, ids }) {
    const list = ids || [id];
    await Promise.all(list.map((i) => {
      if (this.stage.actors.has(i)) return this.do_despawn({ id: i });
      const p = this.stage.props.get(i);
      if (!p) return null;
      if (p.holder) { p.holder.held = null; this.clearReach(p.holder); p.holder = null; }
      for (const b of this.stage.props.values()) if (b.items?.includes(p)) { b.items = b.items.filter((x) => x !== p); this.arrangeBox(b); }
      return this.fadeRemove(p);
    }));
  }

  async do_clear() {
    await this.wideShot();
    await this.clearBoard();
  }

  async do_wait({ ms }) { await this.clock.wait(ms ?? 500); }

  // Action effects -----------------------------------------------------------

  async do_hold({ who, item }) { return this.do_pickup({ who, item }); }

  // Aim, flash, a projectile flies to the target, impact. with=bullet|arrow|stone|beam
  async do_shoot({ who, at, to, item, with: ammo }) {
    const a = this.actor(who);
    const ref = at ?? to;
    const tgt = this.thing(ref);
    const tp = this.point(ref);
    if (!a || !tp) return;
    await this.rise(a);
    if (item && this.thing(item)?.holder !== a) await this.do_pickup({ who, item });
    if ((!a.held || !a.held.aims) && a.stashed) {
      const w = a.stashed;
      a.stashed = null;
      this.hold(a, w);
      await this.clock.tween(200, (k) => { w.alpha = k; });
    }
    if (!a.held || a.held.kind !== 'icon') {
      await this.do_icon({ kind: ammo === 'arrow' ? 'bow' : 'pistol', holder: a.id });
    }
    const weapon = a.held;
    const style = ammo || (weapon.icon === 'bow' ? 'arrow' : weapon.icon === 'pistol' || weapon.icon === 'rifle' ? 'bullet' : 'stone');
    const aim = tgt?.kind === 'actor' ? [tgt.x, tgt.y - 70] : tp;
    a.face(aim[0]);
    a.setPose('point');
    const sh = a.skeleton().shoulder;
    let dx = aim[0] - sh[0], dy = aim[1] - sh[1];
    const d = Math.hypot(dx, dy) || 1;
    dx /= d; dy /= d;
    const aimPt = [sh[0] + dx * 39.5, sh[1] + dy * 39.5]; // ~full arm length: arm straight
    await this.reachTo(a, aimPt, 220);
    await this.clock.wait(260); // a beat of aiming reads as intent
    const muzzle = weapon.tip ? weapon.tip() : a.skeleton().armA.hand;
    const ang = Math.atan2(aim[1] - muzzle[1], aim[0] - muzzle[0]);
    if (style === 'bullet') { this.stage.effects.push(new Flash(muzzle[0], muzzle[1], ang)); this.stage.shake(140, 2.5); }
    const dist = Math.hypot(aim[0] - muzzle[0], aim[1] - muzzle[1]);
    const ms = style === 'bullet' ? Math.max(140, dist / 1.4) : style === 'beam' ? 260 : Math.max(260, dist / 0.7);
    this.stage.effects.push(new Projectile(muzzle, aim, ms, style, style === 'beam' ? a.color : undefined));
    // Recoil: the arm kicks up and settles.
    const kick = [aimPt[0], aimPt[1] - 10];
    this.clock.tween(80, (t) => { if (a.reach.a) a.reach.a.pt = [aimPt[0] + (kick[0] - aimPt[0]) * t, aimPt[1] + (kick[1] - aimPt[1]) * t]; })
      .then(() => this.clock.tween(180, (t) => { if (a.reach.a) a.reach.a.pt = [kick[0] + (aimPt[0] - kick[0]) * t, kick[1] + (aimPt[1] - kick[1]) * t]; }));
    await this.clock.wait(ms);
    this.stage.effects.push(new Burst(aim[0], aim[1], style === 'beam' ? a.color : '#d1242f'));
    if (tgt?.kind === 'actor') {
      tgt.setPose('hit');
      const x0 = tgt.x, push = Math.sign(tgt.x - a.x || 1) * 14;
      await this.clock.tween(160, (t) => { tgt.x = x0 + push * t; }, ease.out);
    } else if (tgt) {
      const r0 = tgt.rot || 0;
      await this.clock.tween(220, (t) => { tgt.rot = r0 + Math.sin(t * Math.PI * 3) * 0.2 * (1 - t); });
    }
    await this.clock.wait(250);
    this.clearReach(a);
    a.setPose('stand');
  }

  // A stickman falls over and lies down; an object drops to the ground.
  async do_fall({ who, id, to, side }) {
    const t = this.thing(who || id);
    if (!t) return;
    const dest = to ? this.point(to) : null;
    if (t.kind === 'actor') {
      const dir = side === 'forward' ? t.facing : side === 'back' ? -t.facing : -t.facing;
      t.reach.a = null; t.reach.b = null;
      if (t.held) { const it = t.held; t.held = null; it.holder = null; it.rot = 0; it.flipY = false; it.x = t.x + dir * 50; it.y = t.y - 10; }
      t.setPose('hit');
      t.setMood('ouch', Infinity);
      await this.clock.wait(140);
      const [x0, y0] = [t.x, t.y];
      const [x1, y1] = dest ? [dest[0], Math.max(dest[1], y0 - 200)] : [x0 + dir * 24, y0];
      await this.clock.tween(480, (k) => {
        t.bodyRot = dir * (Math.PI / 2) * k;
        t.x = lerp(x0, x1, k); t.y = lerp(y0, y1, k);
      }, ease.in);
      this.stage.effects.push(new Dust(t.x + dir * 50, t.y, 0, 6, 1));
      // small bounce on landing
      await this.clock.tween(160, (k) => { t.bodyRot = dir * (Math.PI / 2) * (1 - 0.06 * Math.sin(k * Math.PI)); });
      t.setPose('down');
      await this.clock.wait(250);
      return;
    }
    // Objects: drop with gravity, spin a little, bounce once.
    t.alive = false;
    t.flap = 0;
    if (t.holder) { t.holder.held = null; this.clearReach(t.holder); t.holder = null; }
    const [x0, y0] = [t.x, t.y];
    const [x1, y1] = dest || [x0 + 30, 545];
    const spin = (x1 >= x0 ? 1 : -1) * Math.PI * 0.9;
    const r0 = t.rot || 0;
    await this.clock.tween(Math.max(350, Math.sqrt(Math.abs(y1 - y0)) * 38), (k) => {
      t.x = lerp(x0, x1, k); t.y = lerp(y0, y1, k * k); t.rot = r0 + spin * k;
    }, ease.linear);
    this.stage.effects.push(new Poof(t.x, t.y + 10, '#8c959f', 16));
    const yb = t.y;
    await this.clock.tween(220, (k) => { t.y = yb - Math.sin(k * Math.PI) * 10; });
  }

  async do_rise({ who }) {
    const a = this.actor(who);
    if (a) await this.rise(a);
  }

  // Move anything along a smooth path. path="x,y x,y ..." (or to=). Birds flap.
  async do_fly({ id, who, path, to, ms, text }) {
    let t = this.thing(id || who);
    let route = this.points(path ?? to);
    if (!t && id && route.length) {
      // Claude flew something it never created (fly id=pk1): make a card for it.
      t = this.stage.addProp(new Label({ id, text: text || cardText(id), x: route[0][0], y: route[0][1], chip: true }));
      await this.popIn(t, 220);
      route = route.slice(1);
    }
    if (!t) return;
    const pts = [[t.x, t.y], ...route];
    if (pts.length < 2) return;
    // Catmull-Rom spline through the points, sampled with arc length.
    const P = (i) => pts[Math.max(0, Math.min(pts.length - 1, i))];
    const samples = [];
    for (let i = 0; i < pts.length - 1; i++) {
      for (let s = 0; s < 16; s++) {
        const u = s / 16, p0 = P(i - 1), p1 = P(i), p2 = P(i + 1), p3 = P(i + 2);
        const f = (a0, a1, a2, a3) => 0.5 * (2 * a1 + (-a0 + a2) * u + (2 * a0 - 5 * a1 + 4 * a2 - a3) * u * u + (-a0 + 3 * a1 - 3 * a2 + a3) * u * u * u);
        samples.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
      }
    }
    samples.push(pts[pts.length - 1]);
    const cum = [0];
    for (let i = 1; i < samples.length; i++) cum.push(cum[i - 1] + Math.hypot(samples[i][0] - samples[i - 1][0], samples[i][1] - samples[i - 1][1]));
    const L = cum[cum.length - 1] || 1;
    const isActor = t.kind === 'actor';
    const flaps = !isActor && FLAPPERS.has(t.icon);
    const wasAlive = t.alive;
    t.alive = false; // the path drives it while flying
    if (isActor) { await this.rise(t); t.setPose('fly'); }
    let lastX = t.x;
    await this.clock.tween(ms ?? (L / (isActor ? 320 : 280)) * 1000, (k) => {
      const target = k * L;
      let i = 1;
      while (i < cum.length - 1 && cum[i] < target) i++;
      const f = (target - cum[i - 1]) / (cum[i] - cum[i - 1] || 1);
      t.x = lerp(samples[i - 1][0], samples[i][0], f);
      t.y = lerp(samples[i - 1][1], samples[i][1], f);
      if (Math.abs(t.x - lastX) > 0.5) {
        if (isActor) t.facing = t.x < lastX ? -1 : 1;
        else t.flipX = t.x < lastX;
      }
      lastX = t.x;
      if (flaps) t.flap = 0.01 + k * L / 9;
    }, ease.inOut);
    if (flaps) t.flap = 0;
    if (flaps && t.y < 430) t.alive = true;
    else t.alive = wasAlive && t.y < 430;
    if (isActor) t.setPose('stand');
    else await this.settle(t);
  }

  // Distance ruler between two things: measure from=A to=B text="about 5 m"
  async do_measure({ id, from, to, text, offset }) {
    const a = this.point(from), b = this.point(to);
    if (!a || !b) return;
    const fa = this.thing(from), fb = this.thing(to);
    const foot = (t, p) => (t?.kind === 'actor' ? [t.x, t.y + 6] : p);
    const m = this.stage.addProp(new Measure({ id: id || `r${this.autoId++}`, from: foot(fa, a), to: foot(fb, b), text, offset: offset ?? 22 }));
    m.progress = 0;
    await this.clock.tween(600, (k) => { m.progress = k; }, ease.out);
  }

  // Freehand doodle: draw id=nest points="x,y x,y ..." [closed=1] [label]
  async do_draw(step) {
    const { id, points, closed, label, color } = step;
    const pts = this.points(points);
    // Models sometimes write draw like an icon ("draw id=ag kind=virus at=200,300 label=…").
    // Skipping it left the screen empty and broke every arrow to it: draw the icon instead.
    if (pts.length < 2 && (step.kind || step.at)) return this.do_icon({ ...step, kind: step.kind || label || id });
    if (pts.length < 2) return;
    const d = this.stage.addProp(new Doodle({ id: id || `d${this.autoId++}`, points: pts, closed: !!closed, label, color: color && this.color(color) }));
    d.progress = 0;
    await this.clock.tween(300 + pts.length * 60, (k) => { d.progress = k; }, ease.inOut);
  }

  // "!" over the head plus a little jump.
  async do_shock({ who, id, text }) {
    // A whole sentence isn't a shock mark: show "!" and say it instead.
    if (text && String(text).length > 6) {
      await this.do_shock({ who, id, text: '!' });
      const a = this.stage.actors.get(who || id);
      if (a) await this.do_say({ who: a.id, text });
      return;
    }
    const t = this.thing(who || id);
    if (t && t.kind !== 'actor') {
      // An object gets the "!" and a little shake.
      this.stage.effects.push(new Exclaim(t, text || '!'));
      const r0 = t.rot || 0;
      await this.clock.tween(300, (k) => { t.rot = r0 + Math.sin(k * Math.PI * 4) * 0.15 * (1 - k); });
      return;
    }
    const a = this.actor(who);
    if (!a) return;
    this.stage.effects.push(new Exclaim(a, text || '!'));
    const prev = a.pose;
    a.setPose('surprised');
    a.setMood('surprised', 1.5);
    a.squish(-0.3);
    await this.clock.tween(260, (k) => { a.yOff = -14 * Math.sin(k * Math.PI); });
    a.yOff = 0;
    await this.clock.wait(300);
    if (a.pose === 'surprised') a.setPose(prev === 'surprised' ? 'stand' : prev);
  }

  async do_shake({ ms, amp }) {
    this.stage.shake(ms ?? 300, amp ?? 5);
    await this.clock.wait(Math.min(ms ?? 300, 300));
  }

  // Scenes -------------------------------------------------------------------

  // Scene heading at the top: title text="1. Find the address". Replaces the last one.
  // table id rows="google.com=142.250.1.1; youtube.com=208.65.153.238" [head="name,number"] [from=book] [label]
  // A list to look things up in. With from=<thing> it opens out of that thing
  // (the phonebook opens and its pages become the table).
  async do_table(step) {
    const { label, from, color } = step;
    const rows = parseRows(step.rows ?? step.text);
    const head = typeof step.head === 'string' ? step.head.split(/\s*[,|/]\s*/).slice(0, 2) : null;
    const t = new Table({ id: step.id || `t${this.autoId++}`, rows, label, head: head?.length === 2 ? head : null, color: color && this.color(color) });
    const src = from && this.thing(from);
    if (src && !readPlacement(step).rel && step.at == null) step = { ...step, right: from };
    this.place(t, step);
    t.fromId = src ? src.id : null;
    this.stage.addProp(t);
    t.progress = 0;
    t.rowsShown = 0;
    if (src) {
      const [sx, sy] = this.point(from);
      const [tx, ty] = [t.x, t.y];
      this.pulse(src); // the book "opens"
      await this.clock.tween(550, (k) => { t.x = lerp(sx, tx, k); t.y = lerp(sy, ty, k); t.scale = 0.12 + 0.88 * k; t.progress = k; }, ease.out);
      t.x = tx; t.y = ty; t.scale = 1;
    } else {
      await this.clock.tween(500, (k) => { t.progress = k; }, ease.out);
    }
    await this.clock.tween(Math.max(200, rows.length * 220), (k) => { t.rowsShown = k * rows.length; }, ease.linear);
    t.rowsShown = rows.length;
  }

  // lookup who in=<table or the thing it came from> key=<what to find> [id=<card for the answer>] [value]
  // The finder walks over, points at each row in turn (misses fade), the match
  // lights up, and the answer appears as a card in their hand.
  async do_lookup(step) {
    const { who, key, value } = step;
    const ref = step.in || step.table || step.target || step.at;
    let t = this.thing(ref);
    if (t && t.kind !== 'table') {
      // lookup in=book with no table yet: open one out of the book.
      const opened = [...this.stage.props.values()].find((p) => p.kind === 'table' && p.fromId === t.id);
      if (opened) t = opened;
      else {
        await this.do_table({ id: `${t.id}_pages`, from: t.id, rows: [[key, value ?? '?']] });
        t = this.thing(`${t.id}_pages`);
      }
    }
    if (!t || t.kind !== 'table' || key == null) { console.warn('lookup: no table or key', ref, key); return; }
    const a = who && this.speaker(who);
    if (a) {
      await this.walkTo(a, this.standPoint(a, t.id));
      a.face(t.x);
      a.setPose('point');
    }
    const norm = (x) => String(x).toLowerCase().replace(/\s+/g, ' ').trim();
    let hit = t.rows.findIndex((r) => norm(r[0]) === norm(key));
    if (hit < 0) hit = t.rows.findIndex((r) => norm(r[0]).includes(norm(key)) || norm(key).includes(norm(r[0])));
    if (hit < 0 && value != null) { t.addRow(key, value); t.rowsShown = t.rows.length; hit = t.rows.length - 1; }
    t.state = [];
    const last = hit < 0 ? t.rows.length - 1 : hit;
    const side = a && a.x < t.x ? -1 : 1;
    for (let i = 0; i <= last && !this.stopRequested; i++) {
      t.scan = i;
      if (a) await this.reachTo(a, t.rowPoint(i, side), 160);
      await this.clock.wait(i === hit ? 350 : 480);
      if (i !== hit) t.state[i] = 'miss';
    }
    t.scan = -1;
    if (a) this.clearReach(a);
    if (hit < 0) {
      if (a) await this.do_say({ who: a.id, text: `${key}? Not in here!`, pose: 'shrug' });
      return;
    }
    t.state[hit] = 'hit';
    const [hx, hy] = t.rowPoint(hit, 0);
    this.stage.effects.push(new Sparkle(hx, hy, { color: '#2da44e', r: t.w / 2 * t.scale, n: 6 }));
    if (a) { a.setMood('aha', 2.5); a.squish(-0.2); a.setPose('cheer'); await this.clock.wait(350); a.setPose('stand'); }
    const answer = t.rows[hit][1];
    if (answer && answer !== '?') {
      await this.do_token({ id: step.id || `${t.id}_answer`, text: answer, ...(a ? { holder: a.id } : { right: t.id }) });
    }
    await this.clock.wait(400);
  }

  async do_title({ text, id }) {
    if (!text) return;
    this.sceneNo = (this.sceneNo || 0) + 1;
    await this.wideShot();
    // A new title starts a new scene on a fresh board, even if the script forgot
    // to clear (Haiku never does). Things it needs again come back by id (revive).
    const old = this.titleProp && this.stage.props.get(this.titleProp.id) === this.titleProp ? this.titleProp : null;
    const used = [...this.stage.props.values()].some((p) => p !== old && p.alpha > 0.05)
      || [...this.stage.actors.values()].some((a) => a !== this.main);
    if (used && !this.inZoom) await this.clearBoard();
    else if (old) await this.fadeRemove(old, 200);
    const t = new Title({ id: id || `title${this.autoId++}`, text, x: 500, y: 40 });
    t.shown = 0;
    this.stage.addProp(t);
    this.titleProp = t;
    const len = t.text.length;
    await this.clock.tween(250 + len * 28, (k) => { t.shown = k * len; }, ease.linear);
    await this.clock.tween(300, (k) => { t.underT = k; }, ease.out);
    // The first title needs no pause before the lesson starts (I-99): the learner has waited.
    if (this.sceneNo > 1) await this.clock.wait(TITLE_PAUSE);
  }

  // Camera: only when the script asks for it (owner: no automatic zooming).
  // closeup target [ids=a,b] [ms]  zoom in on a part to show it clearly; it stays
  // until `wide`, the next scene, or after ms.
  async do_closeup({ target, ids, ms }) {
    const { stage } = this;
    const list = [target, ...(typeof ids === 'string' ? ids.split(/[\s,]+/) : Array.isArray(ids) ? ids : [])];
    stage.focus.clear();
    stage.focusOn(list.filter((x) => typeof x === 'string' && this.thing(x)), 1e9);
    if (!stage.focus.size) return;
    stage.camGoal = null;
    stage.camOn = true;
    await this.clock.wait(1000); // the camera eases in
    if (ms) { await this.clock.wait(Number(ms) || 0); await this.wideShot(); }
  }

  async do_wide() { await this.wideShot(); }

  // ---- data pictures (session 4): rows of cards, weighted links, bars, grids ----

  // row id items="The,cat,sat" [at | below=… ] [label]: a row of cards; card i is id+i
  // (s1, s2, …). Words of a sentence, tokens, steps in order.
  // How wide a row may grow: about two thirds of the board, or the widest free stretch beside
  // tall cards that stay up (a made 3D model stays all lesson, I-87; a live jet lesson's grown row
  // ran under the model, 2026-12-05).
  rowRoom() {
    const cuts = this.tallBlocks().map((b) => [b.x - 20, b.x + b.w + 20]).sort((p, q) => p[0] - q[0]);
    let best = 0, x = 12;
    for (const [a, b] of cuts) { best = Math.max(best, a - x); x = Math.max(x, b); }
    return Math.min(640, Math.max(best, 988 - x));
  }
  tallBlocks() {
    const out = [];
    for (const p of this.stage.props.values()) {
      if (p.kind !== 'card3d' || !(p.alpha > 0.05) || typeof p.bounds !== 'function') continue;
      const b = p.bounds();
      if (b && b.h > 200) out.push(b);
    }
    return out;
  }
  async do_row(step) {
    const id = step.id || `r${this.autoId++}`;
    const items = splitList(step.items ?? step.text ?? step.words).slice(0, 10);
    if (!items.length) return;
    // A short row (ten numbers to search or sort) is the scene's main thing: its cards grow to
    // fill about two thirds of the board instead of a thin strip of ~20 px cards (I-100).
    const make = (size) => items.map((t, i) => new Label({ id: `${id}${i + 1}`, text: t, chip: true, size }));
    const span = (cs, g) => cs.reduce((a, c) => a + c.w, 0) + g * (cs.length - 1);
    let size = 22, cards = make(size);
    const fit = this.rowRoom() / span(cards, 14);
    if (fit > 1.15) { size = Math.min(36, Math.round(22 * fit)); cards = make(size); }
    const gap = Math.round(14 * size / 22);
    const widths = cards.map((c) => c.w);
    const total = span(cards, gap);
    // Reserve the whole row's spot with one stand-in card, then lay the cards out in it.
    const probe = new Label({ id: `${id}__probe`, text: 'x'.repeat(Math.ceil(total / 12)), chip: true, size });
    while (probe.w < total) probe.text += 'x';
    const [cx, cy] = this.place(probe, step);
    this.rowIds = this.rowIds || new Map();
    this.rowIds.set(id, cards.map((c) => c.id));
    let x = cx - total / 2;
    for (const [i, c] of cards.entries()) {
      c.x = x + widths[i] / 2; c.y = cy;
      x += widths[i] + gap;
      this.stage.addProp(c);
      c.scale = 0;
      this.popIn(c, 260);
      await this.clock.wait(120);
    }
    this.lastPlaced = cards[cards.length - 1];
    if (step.label) await this.do_text({ id: `${id}_label`, text: step.label, above: cards[Math.floor(cards.length / 2)].id, size: 18 });
    await this.clock.wait(200);
  }

  // links from to=a,b,c|<row id> weights="0.6,0.3,0.1" [color]: lines from one thing to
  // others; thicker = stronger. Attention between words, how much each part counts.
  async do_links(step) {
    const from = this.thing(step.from);
    if (!from) { console.warn('links: no from', step.from); return; }
    let ids = [];
    for (const r of splitList(step.to ?? step.targets)) ids.push(...(this.rowIds?.get(r) || [r]));
    ids = ids.filter((x) => x !== from.id);
    const things = ids.map((x) => this.thing(x)).filter(Boolean);
    if (!things.length) return;
    const w = parseWeights(step.weights ?? step.values, things.length);
    const id = step.id || `L_${from.id}`;
    const old = this.stage.props.get(id);
    if (old) this.stage.props.delete(id);
    const L = new Links({ id, from, targets: things.map((thing, i) => ({ thing, w: w[i] })), color: step.color && this.color(step.color) });
    this.stage.addProp(L);
    this.pulse(from);
    from.chipT = 1;
    await this.clock.tween(700 + things.length * 90, (k) => { L.progress = k; }, ease.out);
    // The strongest link: that card bumps and sparkles.
    const best = w.indexOf(Math.max(...w));
    const tb = things[best];
    this.pulse(tb);
    const b = tb.bounds();
    this.stage.effects.push(new Sparkle(b.x + b.w / 2, b.y - 6, { color: '#e0662a', r: 22, n: 4 }));
    await this.clock.wait(500);
  }

  // bars id items="good=70; fine=20; cat=1" [label] [pick=good]: an animated bar chart.
  // Same id again = the bars grow/shrink to the new values.
  async do_bars(step) {
    const id = step.id || `bars${this.autoId++}`;
    const items = parseRows(step.items ?? step.values ?? step.rows ?? step.text);
    if (!items.length) return;
    let b = this.stage.props.get(id);
    if (b?.kind === 'bars') {
      b.setItems(items);
      b.grow = 0;
    } else {
      b = new Bars({ id, items, label: step.label, color: step.color && this.color(step.color) });
      this.place(b, step);
      this.stage.addProp(b);
    }
    b.pick = null;
    await this.clock.tween(700 + items.length * 220, (k) => { b.grow = k; }, ease.out);
    for (const it of b.items) it.from = it.shown;
    if (step.pick != null) {
      const key = String(step.pick).toLowerCase();
      let i = b.items.findIndex((it) => it.name.toLowerCase() === key);
      if (i < 0 && /^(max|top|best|highest|most)$/.test(key)) i = b.items.reduce((m, it, j, a) => (it.value > a[m].value ? j : m), 0);
      if (i >= 0) {
        b.pick = i;
        const bb = b.bodyBounds ? b.bodyBounds() : b.bounds();
        const x = b.x - b.w / 2 + 10 + i * (b.colW + 18) + b.colW / 2;
        this.stage.effects.push(new Sparkle(x, bb.y + 20, { color: '#2da44e', r: 30, n: 5 }));
        await this.clock.wait(500);
      }
    }
  }

  // grid id values="0.2,0.9; 0.4,0.1" [rows="cat,dog"] [cols="a,b"] [label]: numbers as
  // coloured cells (a matrix, an attention table, image pixels).
  async do_grid(step) {
    const id = step.id || `g${this.autoId++}`;
    const raw = step.values ?? step.rows_values ?? step.text;
    const cells = (Array.isArray(raw) ? raw : String(raw ?? '').split(/\s*[;|\n]\s*/)).map((r) => (Array.isArray(r) ? r : splitList(r))).filter((r) => r.length).slice(0, 10);
    if (!cells.length) return;
    const rowLabels = step.rows != null && !/[=]/.test(String(step.rows)) ? splitList(step.rows) : null;
    const colLabels = step.cols != null ? splitList(step.cols) : null;
    const g = new Grid({ id, cells, rowLabels, colLabels, label: step.label, color: step.color && this.color(step.color) });
    this.place(g, step);
    this.stage.addProp(g);
    await this.clock.tween(400 + cells.flat().length * 60, (k) => { g.progress = k; }, ease.linear);
  }

  // vector id values="0.2,-1.3,0.8" [label]: a column of numbers (a word as numbers).
  async do_vector(step) {
    const vals = splitList(step.values ?? step.text);
    return this.do_grid({ ...step, values: vals.map((v) => [v]), rows: undefined, cols: undefined });
  }

  // ---- 3D cards (D-017): renderer/engine/card3d.js shows them; the kit (kit3d.js) and the
  // molecule helper (molecule-shape.js) say what is in them. Claude never writes 3D coordinates.

  // molecule id name=water | atoms="C O O" bonds="1=2 1=3"  [at] [size] [label], then the card
  // options below. The shape comes from textbook bond angles.
  async do_molecule(step) {
    const id = step.id || `mol${this.autoId++}`;
    let card = this.thing(id);
    if (card && card.kind !== 'card3d') { console.warn('molecule: id in use by another thing', id); return; }
    if (!card) {
      const lib = findMolecule(step.name ?? step.of ?? step.formula ?? (step.atoms ? null : step.text));
      const topo = step.atoms ? parseTopology(step.atoms, step.bonds) : lib ? parseTopology(lib.atoms, lib.bonds) : null;
      if (!topo) { console.warn('molecule: unknown molecule or bad atoms/bonds', step.name ?? step.atoms); return; }
      const m = moleculeModel(topo, step.atoms ? (step.name || '') : lib?.name || '');
      card = await this.makeCard3d(id, step, { kind3d: 'molecule', model: m, label: step.label || m.label, key: m.key }, 500 + topo.atoms.length * 70);
      // For `angle id=water` with no atoms named: the first atom with two bonds (not a hydrogen).
      const nb = topo.atoms.map(() => []);
      for (const b of topo.bonds) { nb[b.a].push(b.b); nb[b.b].push(b.a); }
      const c = nb.findIndex((n, i) => n.length >= 2 && topo.atoms[i].el !== 'H');
      card.defaultAngle = c >= 0 ? [nb[c][0], c, nb[c][1]].map((i) => topo.atoms[i].id).join(',') : null;
    }
    await this.clock.wait(card.setOptions(step));
  }

  // model3d id [layout=axis|row|nest|ring|free] [label] [size] [at]: an empty 3D card that parts
  // are added to (part3d). Again with the same id: view, spin, glow, cut, explode, flow, labels,
  // angle (see card3d.js).
  async do_model3d(step) {
    const id = step.id || `m3d${this.autoId++}`;
    let card = this.thing(id);
    if (card && card.kind !== 'card3d') { console.warn('model3d: id in use by another thing', id); return; }
    if (!card) {
      // Only options for a card that isn't there (its model was not built, or a replay without
      // it): nothing to make an empty card for.
      const OPTS = ['cut', 'spin', 'view', 'glow', 'explode', 'flow', 'labels', 'angle', 'run', 'colors', 'stop'];
      if (step.layout == null && step.label == null && Object.keys(step).some((k) => OPTS.includes(k)) && Object.keys(step).every((k) => OPTS.includes(k) || ['do', 'id', 'at', 'size', 'ms'].includes(k))) {
        console.warn('model3d: no such 3D card', id);
        return;
      }
      const layout = ['axis', 'row', 'nest', 'ring', 'free'].includes(String(step.layout)) ? String(step.layout) : 'axis';
      if (step.layout != null && layout !== step.layout) console.warn('model3d: unknown layout, using axis', step.layout);
      card = await this.makeCard3d(id, step, { kind3d: 'kit', model: { layout, parts: [] }, label: step.label || '' }, 450);
    }
    await this.clock.wait(card.setOptions(step));
  }

  // part3d <card> <name> kind=fan|tube|cone|ring|… [r len stages blades color label inside from to at]:
  // one part, placed by the card's layout; it pops in and the model re-centres. A missing card is
  // made (axis layout) rather than dropping the part.
  async do_part3d(step) {
    const cardId = step.in ?? step.model ?? step.card ?? step.of;
    let card = cardId != null ? this.thing(String(cardId)) : null;
    if (!card && cardId != null) { await this.do_model3d({ id: String(cardId) }); card = this.thing(String(cardId)); }
    if (card?.kind !== 'card3d') { console.warn('part3d: no such 3D card', cardId); return; }
    const part = card.addPart(step);
    // On a part line, spin= and glow= are about that part.
    const yes = (v) => v != null && !/^(off|no|false|0)$/i.test(String(v));
    if (yes(step.spin)) card.spinning.add(part);
    if (yes(step.glow)) card.glow.add(part);
    await this.clock.wait(450);
  }

  // Card options written as their own line (`glow target=h2o`, `angle id=water`, `cut jet`,
  // `spin jet.fan`, `view jet side`): passed to the 3D card when the target is one. A glow on
  // anything else is a highlight.
  async card3dVerb(verb, step) {
    const ref = String(step.id ?? step.target ?? step.on ?? step.of ?? step.in ?? step.card ?? '');
    let card = this.thing(ref), part = null;
    const dot = ref.lastIndexOf('.');
    if (!card && dot > 0) { card = this.thing(ref.slice(0, dot)); part = ref.slice(dot + 1); }
    if (card?.kind !== 'card3d') {
      if (verb === 'glow' && ref) return this.do_highlight({ ...step, target: ref });
      console.warn(`${verb}: no 3D card`, ref);
      return;
    }
    const value = step[verb] ?? step.value ?? step.parts ?? step.part ?? step.atoms ?? part ?? (verb === 'angle' ? card.defaultAngle : 'on');
    if (value == null) { console.warn(`${verb}: nothing to show on`, ref); return; }
    await this.clock.wait(card.setOptions({ [verb]: value }));
  }
  async do_glow(step) { return this.card3dVerb('glow', step); }
  async do_angle(step) { return this.card3dVerb('angle', step); }
  async do_cut(step) { return this.card3dVerb('cut', step); }
  async do_explode(step) { return this.card3dVerb('explode', step); }
  async do_spin(step) { return this.card3dVerb('spin', step); }
  async do_view(step) { return this.card3dVerb('view', step); }

  async makeCard3d(id, step, spec, ms) {
    const size = Math.max(0.6, Math.min(1.6, Number.parseFloat(step.size) || 1));
    const card = new Card3D({ id, ...spec, size });
    this.place(card, step);
    this.stage.addProp(card);
    card.progress = 0;
    await this.clock.tween(ms, (k) => { card.progress = k; }, ease.linear);
    return card;
  }

  // ---- operations on grids (I-72): show a computation happening, not just its result ----

  // scan id grid with=<filter grid> [stride=1] [how=dot|max|min|avg|sum] [size=2] [label]
  // A window slides over the grid; at each stop the numbers under it are combined (with a
  // filter: multiply cell by cell and add up = a convolution) and the result flies into a
  // new grid `id`, which fills cell by cell. The first stops are slow, the rest speed up.
  // Convolution, image filters (blur, edges), sliding windows, moving averages.
  async do_scan(step) {
    let src = this.thing(step.grid ?? step.in ?? step.over ?? step.from);
    let kg = step.with != null || step.filter != null || step.kernel != null ? this.thing(step.with ?? step.filter ?? step.kernel) : null;
    // Models sometimes name the picture as the filter (`scan id=blurred grid with=px`): with no
    // real source grid, scan the with= grid itself; a window with no filter is most often a blur.
    if (src?.kind !== 'grid' && kg?.kind === 'grid') {
      console.warn('scan: no source grid; scanning', kg.id);
      src = kg; kg = null;
      step = { ...step, how: step.how || step.op || 'avg', size: step.size || 3 };
    }
    if (src?.kind !== 'grid') { console.warn('scan: no such grid', step.grid ?? step.in ?? step.over); return; }
    if ((step.with ?? step.filter ?? step.kernel) != null && kg && kg.kind !== 'grid') console.warn('scan: no such filter grid', step.with ?? step.filter ?? step.kernel);
    const kernel = kg?.kind === 'grid' ? kg.cells : null;
    const num = (v) => { const x = Number.parseFloat(v); return Number.isFinite(x) ? x : 0; };
    const size = Math.max(1, Math.min(5, Number.parseInt(step.size, 10) || 2));
    const kh = kernel ? kernel.length : size, kw = kernel ? Math.max(...kernel.map((r) => r.length)) : size;
    const how = String(step.how || step.op || (kernel ? 'dot' : 'max')).toLowerCase();
    const stride = Math.max(1, Math.min(5, Number.parseInt(step.stride, 10) || (step.pool ? kh : 1)));
    const H = src.cells.length, W = src.cols;
    const oh = Math.floor((H - kh) / stride) + 1, ow = Math.floor((W - kw) / stride) + 1;
    if (oh < 1 || ow < 1) { console.warn('scan: window bigger than the grid'); return; }

    // Compute every output first (so the new grid knows its colours and widths), then animate.
    const out = [], winners = [], terms = [];
    for (let r = 0; r < oh; r++) {
      out.push([]); winners.push([]); terms.push([]);
      for (let c = 0; c < ow; c++) {
        const vals = [], prods = [];
        for (let i = 0; i < kh; i++) for (let j = 0; j < kw; j++) {
          const a = num(src.cells[r * stride + i]?.[c * stride + j]);
          vals.push({ a, i, j });
          if (kernel) prods.push([src.cells[r * stride + i]?.[c * stride + j] ?? '0', kernel[i]?.[j] ?? '0', a * num(kernel[i]?.[j])]);
        }
        let v;
        if (kernel && how !== 'max' && how !== 'min') v = prods.reduce((s, p) => s + p[2], 0);
        else if (how === 'min') v = Math.min(...vals.map((x) => x.a));
        else if (how === 'avg' || how === 'mean' || how === 'average') v = vals.reduce((s, x) => s + x.a, 0) / vals.length;
        else if (how === 'sum') v = vals.reduce((s, x) => s + x.a, 0);
        else v = Math.max(...vals.map((x) => x.a));
        // The cell that wins a max / min pool gets a ring.
        const pick = how === 'max' || how === 'min' ? vals.find((x) => x.a === v) : null;
        out[r].push(fmtNum(v));
        winners[r].push(pick ? [r * stride + pick.i, c * stride + pick.j] : null);
        terms[r].push(prods);
      }
    }

    const id = step.id || `${src.id}_out`;
    // The same scan again (models often write it once, then again as a caption's + line):
    // the result is already there, so point at it instead of computing it twice.
    const sig = JSON.stringify([src.id, src.cells, kernel, how, stride, kh, kw]);
    const done = this.stage.props.get(id);
    if (done?.kind === 'grid' && done.scanSig === sig && !done.hidden.size) { await this.pulse(done); return; }
    const hidden = [];
    for (let r = 0; r < oh; r++) for (let c = 0; c < ow; c++) hidden.push(`${r},${c}`);
    const label = step.label ?? (kernel ? 'result' : `${how} of each ${kh}×${kw}`);
    const old = this.stage.props.get(id);
    if (old) this.stage.props.delete(id);
    const g = new Grid({ id, cells: out, label, hidden, color: step.color && this.color(step.color) });
    g.scanSig = sig;
    const hasPlace = ['at', 'right', 'left', 'above', 'below', 'near'].some((k) => step[k] != null);
    this.place(g, hasPlace ? step : { right: src.id });
    this.stage.addProp(g);
    await this.clock.tween(300, (k) => { g.progress = k; }, ease.linear);
    if (kg) this.pulse(kg);

    const n = oh * ow;
    const SLOW = Math.min(2, n);
    // Fast stops share about 3.5 s however big the grid is.
    const fast = Math.max(70, Math.min(260, 3500 / Math.max(1, n - SLOW)));
    let calc = null;
    for (let i = 0; i < n; i++) {
      const r = Math.floor(i / ow), c = i % ow;
      const slow = i < SLOW;
      src.win = { r: r * stride, c: c * stride, h: kh, w: kw, kernel };
      src.marks = winners[r][c] ? [winners[r][c]] : [];
      if (slow) {
        // Show the sum being made under the grids: "0×-1 + 9×1 + … = 27".
        const t = terms[r][c];
        const cellsIn = src.cells.slice(r * stride, r * stride + kh).flatMap((row) => row.slice(c * stride, c * stride + kw));
        const text = kernel
          ? `${(t.length <= 4 ? t : t.slice(0, 3)).map(([a, k]) => `${a}×${k}`).join(' + ')}${t.length > 4 ? ' + …' : ''} = ${out[r][c]}`
          : cellsIn.length <= 4 ? `${how}(${cellsIn.join(', ')}) = ${out[r][c]}` : `${how} of these ${cellsIn.length} = ${out[r][c]}`;
        if (calc) this.stage.props.delete(calc.id);
        // Under both grids, centred between them, so it never covers a cell.
        const gb = g.bounds(), sb = src.bounds();
        const x0 = Math.min(gb.x, sb.x), x1 = Math.max(gb.x + gb.w, sb.x + sb.w);
        calc = new Label({ id: `${id}__calc`, text, size: 17, noBlock: true });
        calc.x = Math.max(calc.w / 2 + 10, Math.min(990 - calc.w / 2, (x0 + x1) / 2));
        calc.y = Math.min(585, Math.max(gb.y + gb.h, sb.y + sb.h) + 22);
        this.stage.addProp(calc);
        await this.clock.wait(900);
      } else await this.clock.wait(fast * 0.4);
      // The result flies from the window into its cell.
      const [fx, fy] = src.blockCenter(r * stride, c * stride, kh, kw);
      const [tx, ty] = g.cellCenter(r, c);
      const chip = new Label({ id: `${id}__chip`, text: out[r][c], chip: true, size: 16, noBlock: true });
      chip.x = fx; chip.y = fy;
      this.stage.addProp(chip);
      await this.clock.tween(slow ? 520 : fast * 0.6, (k) => { chip.x = lerp(fx, tx, k); chip.y = lerp(fy, ty, k) - Math.sin(k * Math.PI) * (slow ? 40 : 14); }, ease.inOut);
      this.stage.props.delete(chip.id);
      g.hidden.delete(`${r},${c}`);
      if (slow) { this.pulse(g); await this.clock.wait(350); }
    }
    if (calc) this.stage.props.delete(calc.id);
    src.win = null;
    src.marks = [];
    this.lastPlaced = g;
    this.stage.effects.push(new Sparkle(g.x, g.y - g.h / 2 - 10, { color: '#e0662a', r: 26, n: 4 }));
    await this.clock.wait(300);
  }

  // ---- step tracing on rows of cards (I-72): sorting, searching, stacks ----

  // A card named by a script: its id, or the model's usual slips: "id2" or "2" for the
  // 2nd card of the last row made (`row id=nums` makes nums1, nums2…).
  rowCard(ref) {
    const t = this.thing(ref);
    if (t) return t;
    const m = String(ref ?? '').match(/^(?:id|card|item|n)?(\d+)$/i);
    const rows = this.rowIds ? [...this.rowIds.values()] : [];
    const last = rows[rows.length - 1];
    if (m && last) return this.thing(last[Number(m[1]) - 1]) || null;
    return null;
  }

  // compare a b: both cards rise, the sign between them shows how they compare (<, >, =,
  // or ≠ for words), then they settle. One step of a sort, a search, a max.
  async do_compare(step) {
    const a = this.rowCard(step.a ?? step.from ?? step.id), b = this.rowCard(step.b ?? step.to ?? step.with);
    if (!a || !b || a === b) { console.warn('compare: need two cards', step.a ?? step.from, step.b ?? step.to); return; }
    const va = Number.parseFloat(a.text), vb = Number.parseFloat(b.text);
    const sign = Number.isFinite(va) && Number.isFinite(vb) ? (va > vb ? '>' : va < vb ? '<' : '=')
      : String(a.text ?? '').localeCompare(String(b.text ?? '')) === 0 ? '=' : '≠';
    const ya = a.y, yb = b.y;
    const s = new Label({ id: `cmp${this.autoId++}`, text: sign, size: 30, noBlock: true, color: '#e0662a' });
    s.x = (a.x + b.x) / 2; s.y = Math.min(ya, yb) - 34;
    s.alpha = 0;
    this.stage.addProp(s);
    a.chipT = 1; b.chipT = 1;
    await this.clock.tween(260, (k) => { a.y = ya - 16 * k; b.y = yb - 16 * k; s.alpha = k; }, ease.out);
    await this.clock.wait(Number(step.ms) || 520);
    await this.clock.tween(220, (k) => { a.y = ya - 16 * (1 - k); b.y = yb - 16 * (1 - k); s.alpha = 1 - k; }, ease.inOut);
    a.y = ya; b.y = yb;
    this.stage.props.delete(s.id);
  }

  // swap a b: two things trade places along arcs (a sorting step, reordering). Row cards keep
  // their slot names: after `swap nums1 nums2`, nums1 is still the first card from the left,
  // now showing the other value, so the script can go on counting positions.
  async do_swap(step) {
    const a = this.rowCard(step.a ?? step.from ?? step.id), b = this.rowCard(step.b ?? step.to ?? step.with);
    if (!a || !b || a === b) { console.warn('swap: need two things', step.a ?? step.from, step.b ?? step.to); return; }
    const [ax, ay, bx, by] = [a.x, a.y, b.x, b.y];
    const lift = Math.min(70, 26 + Math.abs(bx - ax) * 0.18);
    await this.clock.tween(Number(step.ms) || 620, (k) => {
      a.x = lerp(ax, bx, k); a.y = lerp(ay, by, k) - Math.sin(k * Math.PI) * lift;
      b.x = lerp(bx, ax, k); b.y = lerp(by, ay, k) + Math.sin(k * Math.PI) * lift;
    }, ease.inOut);
    a.x = bx; a.y = by; b.x = ax; b.y = ay;
    // Slot names stay with the places (only for cards of a row; other things keep their ids).
    const inRow = [...(this.rowIds?.values() || [])].some((ids) => ids.includes(a.id) && ids.includes(b.id));
    if (inRow) {
      const ida = a.id;
      this.stage.props.delete(a.id); this.stage.props.delete(b.id);
      a.id = b.id; b.id = ida;
      this.stage.addProp(a); this.stage.addProp(b);
    }
    this.stage.effects.push(new Dust(ax, ay + 18, 0, 1, 0.4), new Dust(bx, by + 18, 0, 1, 0.4));
  }

  // reduce id grid [size=2] [how=max|avg|min|sum]: shrink a grid block by block (pooling,
  // downsampling): each size×size block becomes one cell. A scan with stride = size.
  async do_reduce(step) {
    const size = Math.max(1, Math.min(5, Number.parseInt(step.size, 10) || 2));
    return this.do_scan({ ...step, with: undefined, filter: undefined, kernel: undefined, size, stride: step.stride ?? size, how: step.how || step.op || 'max' });
  }

  // ---- groups, fights, daily-life actions (session 4, step 2) ----

  // group id n=6 at=x,y [label] [color] [kind=soldier|<thing>] [flag=1] [rows=2]
  // A crowd, an army, a team, a bunch of cells. Members are id1..idN; the group id
  // works with walk/run/fall/shoot/say/pose… One label for the whole group.
  async do_group(step) {
    const id = step.id || `grp${this.autoId++}`;
    const n = Math.max(1, Math.min(12, Number.parseInt(step.n ?? step.count ?? step.size, 10) || 5));
    const kind = String(step.kind || 'person').toLowerCase();
    const people = HUMAN.has(kind) || /^(soldier|army|troop|warrior|worker|citizen|crowd|team|player|villager|knight|sailor|slave|farmer)s?$/.test(kind);
    const color = this.color(step.color);
    let [cx, cy] = this.point(step.at) || [500, people ? 540 : 330];
    if (people) cy = Math.max(380, Math.min(565, cy));
    const perRow = Math.min(n, Math.max(1, Number(step.rows) ? Math.ceil(n / Number(step.rows)) : 6));
    const gap = people ? 42 : 60;
    const members = [];
    const face = cx < 500 ? 1 : -1;
    for (let i = 0; i < n; i++) {
      const r = Math.floor(i / perRow), c = i % perRow;
      const inRow = Math.min(perRow, n - r * perRow);
      // Rows behind are a bit higher (further away) and shifted half a step.
      const x = cx + (c - (inRow - 1) / 2) * gap + (r % 2) * gap * 0.5;
      const y = cy - r * 26;
      const mid = `${id}${i + 1}`;
      if (people) {
        const a = new Stickman({ id: mid, x, y, color, label: '' });
        a.groupId = id;
        a.facing = a.facingVis = face;
        a.scale = 0;
        this.stage.addActor(a);
        this.clock.tween(320, (k) => { a.scale = k; }, ease.backOut).then(() => a.squish(0.2));
        this.stage.effects.push(new Dust(x, y, 0, 2, 0.5));
      } else {
        this.do_icon({ id: mid, kind, at: [x, y], size: Number(step.scale) || 0.7, noPlace: true, color: step.color });
      }
      members.push(mid);
      await this.clock.wait(70);
    }
    this.groups = this.groups || new Map();
    const g = { id, members, people, color, kind };
    this.groups.set(id, g);
    if (step.label) {
      const lb = new Label({ id: `${id}_label`, text: step.label, size: 19, color, x: cx, y: (people ? cy + 30 : cy + 50) });
      lb.noBlock = true;
      this.stage.addProp(lb);
      g.labelId = lb.id;
      this.popIn(lb, 260);
    }
    if (step.flag && people) {
      await this.clock.wait(150);
      await this.do_icon({ id: `${id}_flag`, kind: 'flag', holder: members[0], color: step.color });
    }
    await this.clock.wait(300);
  }

  groupMembers(g, { standing = false } = {}) {
    return g.members.map((m) => this.stage.actors.get(m) || this.stage.props.get(m) || this.revive(m))
      .filter((m) => m && (!standing || !m.bodyRot));
  }

  groupCenter(g) {
    const ms = this.groupMembers(g);
    if (!ms.length) return null;
    return [ms.reduce((s, m) => s + m.x, 0) / ms.length, ms.reduce((s, m) => s + m.y, 0) / ms.length];
  }

  // Run an ordinary action for every member of a group.
  async groupDo(g, step) {
    const all = this.groupMembers(g);
    if (!all.length) return;
    const standing = all.filter((m) => !m.bodyRot);
    const key = step.who != null ? 'who' : 'id';
    const one = (m, extra = {}) => this.exec({ ...step, [key]: m.id, ...extra });
    const stagger = async (list, fn, ms = 60) => Promise.all(list.map((m, i) => this.clock.wait(i * ms).then(() => fn(m, i))));
    switch (step.do) {
      case 'say': case 'think': return one(standing[0] || all[0]);
      case 'fall': {
        // fall who=army n=3: only some fall (the front ones first).
        const k = Math.max(1, Math.min(standing.length, Number.parseInt(step.n ?? step.count, 10) || standing.length));
        const c = this.groupCenter(g);
        const front = [...standing].sort((a, b) => Math.abs(a.x - 500) - Math.abs(b.x - 500)).slice(0, k);
        return stagger(front, (m) => one(m, { n: undefined }), 140).then(() => c);
      }
      case 'walk': case 'run': case 'jump': case 'move': case 'fly': {
        const c = this.groupCenter(g);
        let dest = this.point(step.to ?? step.at ?? (step.path && step.path[step.path.length - 1]));
        const other = this.groups?.get(step.to);
        if (other) {
          // Walk up to the other group: stop in front of it, not inside it.
          const oc = this.groupCenter(other);
          const dir = oc[0] > c[0] ? -1 : 1;
          const half = (Math.max(...this.groupMembers(other).map((m) => Math.abs(m.x - oc[0]))) || 0) + 70;
          dest = [oc[0] + dir * (half + Math.max(...all.map((m) => Math.abs(m.x - c[0])))), c[1]];
        }
        if (!dest || !c) return;
        if (g.people) dest = [dest[0], Math.max(380, Math.min(565, dest[1]))];
        // Never march into another group: stop in front of it with a small gap.
        const half = Math.max(...all.map((m) => Math.abs(m.x - c[0])), 0) + 22;
        for (const o of this.groups?.values() || []) {
          if (o === g) continue;
          const om = this.groupMembers(o);
          if (!om.length) continue;
          // A group that is marching at the same time counts where it is going.
          let ox0 = Math.min(...om.map((m) => m.x)) - 22, ox1 = Math.max(...om.map((m) => m.x)) + 22;
          let oy = om.reduce((s2, m) => s2 + m.y, 0) / om.length;
          if (o.heading) ({ x0: ox0, x1: ox1, y: oy } = o.heading);
          if (Math.abs(oy - dest[1]) > 70) continue;
          if (dest[0] + half > ox0 - 30 && dest[0] - half < ox1 + 30) {
            dest = [c[0] <= (ox0 + ox1) / 2 ? ox0 - 40 - half : ox1 + 40 + half, dest[1]];
          }
        }
        g.heading = { x0: dest[0] - half, x1: dest[0] + half, y: dest[1] };
        const lb = g.labelId && this.stage.props.get(g.labelId);
        if (lb) { const [lx, ly] = [lb.x, lb.y]; this.clock.tween(Math.hypot(dest[0] - c[0], dest[1] - c[1]) / 2.2 + 300, (k) => { lb.x = lx + (dest[0] - c[0]) * k; lb.y = ly + (dest[1] - c[1]) * k; }); }
        await stagger(standing, (m) => {
          const to = [m.x + dest[0] - c[0], m.y + dest[1] - c[1]];
          return one(m, { to, path: step.do === 'fly' ? [to] : undefined });
        }, 70);
        g.heading = null;
        return;
      }
      case 'shoot': {
        const shooters = standing.slice(0, 4);
        return stagger(shooters, (m) => {
          const tg = this.groups?.get(step.at ?? step.to);
          const victims = tg ? this.groupMembers(tg, { standing: true }) : null;
          const at = victims?.length ? victims[Math.floor(Math.random() * victims.length)].id : (step.at ?? step.to);
          return one(m, { at, to: undefined });
        }, 160);
      }
      default:
        return stagger(step.do === 'despawn' || step.do === 'remove' ? all : standing, (m) => one(m), 50);
    }
  }

  // attack who at [with=sword|fist|gun|arrow|cannon|stone] [losses=2] [lose=1] [winner=who]
  // A fight between two people or two groups. Close weapons: they charge and disappear
  // into a cartoon dust cloud; ranged: a volley. Then some of the losers fall. No blood.
  async do_attack(step) {
    const aRef = step.who ?? step.from;
    let bRef = step.at ?? step.to ?? step.target;
    const gA = this.groups?.get(aRef);
    let gB = this.groups?.get(bRef);
    // attack at=x,y (a spot, not a who): take the nearest other group or person to it.
    if (!gB && !this.thing(bRef) && this.point(bRef)) {
      const p = this.point(bRef);
      let best = null, bd = Infinity;
      for (const g of this.groups?.values() || []) {
        if (g.id === aRef) continue;
        const c = this.groupCenter(g);
        const d = c ? Math.hypot(c[0] - p[0], c[1] - p[1]) : Infinity;
        if (d < bd) { bd = d; best = g; }
      }
      for (const x of this.stage.actors.values()) {
        if (x === this.main || x.groupId || x.id === aRef) continue;
        const d = Math.hypot(x.x - p[0], x.y - p[1]);
        if (d < bd) { bd = d; best = x; }
      }
      if (best?.members) { gB = best; bRef = best.id; } else if (best) bRef = best.id;
    }
    const A = gA ? this.groupMembers(gA, { standing: true }) : [this.actor(aRef)].filter(Boolean);
    const B = gB ? this.groupMembers(gB, { standing: true }) : [this.thing(bRef)].filter(Boolean);
    if (!A.length || !B.length) { console.warn('attack: missing side', aRef, bRef); return; }
    const weapon = String(step.with || step.weapon || 'sword').toLowerCase();
    const ranged = /gun|rifle|musket|pistol|arrow|bow|cannon|stone|rock|laser|beam/.test(weapon);
    const cA = gA ? this.groupCenter(gA) : [A[0].x, A[0].y];
    const cB = gB ? this.groupCenter(gB) : [B[0].x, B[0].y];
    for (const m of A) if (m.kind === 'actor') m.face(cB[0]);
    for (const m of B) if (m.kind === 'actor') m.face(cA[0]);
    for (const m of A) if (m.kind === 'actor') m.setMood('angry', 6);
    let clash = null;
    if (ranged) {
      const ammo = /arrow|bow/.test(weapon) ? 'arrow' : /stone|rock/.test(weapon) ? 'stone' : /laser|beam/.test(weapon) ? 'beam' : 'bullet';
      const shooters = A.filter((m) => m.kind === 'actor').slice(0, 4);
      await Promise.all(shooters.map((m, i) => this.clock.wait(i * 170).then(() => {
        const v = B[Math.floor(Math.random() * B.length)];
        return this.do_shoot({ who: m.id, at: v.id, with: ammo });
      })));
      if (/cannon/.test(weapon)) this.stage.shake(400, 6);
    } else {
      // Charge: the attackers run at the defenders; they meet in a fight cloud.
      const dir = cB[0] > cA[0] ? 1 : -1;
      const meet = [cA[0] + (cB[0] - cA[0]) * 0.62, Math.max(cA[1], cB[1])];
      const spread = Math.max(...A.map((m) => Math.abs(m.x - cA[0])), 0);
      await Promise.all(A.filter((m) => m.kind === 'actor').map((m, i) => this.clock.wait(i * 60).then(() => {
        m.setPose('release');
        // Keep the formation's spacing; the whole line stops just short of the meeting point.
        return this.walkTo(m, [meet[0] - dir * (30 + spread) + (m.x - cA[0]), m.y], { run: true });
      })));
      clash = [meet[0], meet[1] - 55];
      const width = 120 + Math.min(A.length + B.length, 10) * 14;
      this.stage.effects.push(new Scuffle(clash[0], clash[1], width, 1700));
      this.stage.shake(500, 4);
      for (const m of [...A, ...B]) if (m.kind === 'actor' && Math.abs(m.x - meet[0]) < width) m.alpha = 0.15; // inside the cloud
      await this.clock.wait(1500);
      for (const m of [...A, ...B]) if (m.kind === 'actor') m.alpha = 1;
    }
    // Losers fall (front ones first). Normally the defenders lose; if the script says the
    // defender wins (winner=<defender>), the attackers take the losses instead.
    const defenderWins = step.winner != null && (step.winner === bRef || this.thing(step.winner)?.groupId === bRef);
    const [L, W0] = defenderWins ? [A, B] : [B, A];
    const [cL, cW] = defenderWins ? [cA, cB] : [cB, cA];
    const losses = Math.max(0, Math.min(L.length, Number.parseInt(step.losses ?? step.kills ?? step.n, 10) || Math.ceil(L.length / 2)));
    const lose = Math.max(0, Math.min(W0.length - 1, Number.parseInt(step.lose ?? step.cost, 10) || 0));
    const near = (list, c) => [...list].sort((p, q) => Math.abs(p.x - c[0]) - Math.abs(q.x - c[0]));
    const fallers = [...near(L, cW).slice(0, losses), ...near(W0, cL).slice(0, lose)];
    await Promise.all(fallers.map((m, i) => this.clock.wait(i * 120).then(() => (m.kind === 'actor' ? this.do_fall({ who: m.id, side: 'back' }) : this.do_cross({ target: m.id })))));
    // The winners cheer (default: the attacker if more of the defenders fell).
    const winner = step.winner ?? (defenderWins ? bRef : losses >= lose ? aRef : bRef);
    const gw = this.groups?.get(winner);
    const W = gw ? this.groupMembers(gw, { standing: true }) : [this.thing(winner)].filter((x) => x?.kind === 'actor');
    for (const m of W) { m.setMood('happy', 3); m.setPose('cheer'); m.squish(-0.2); }
    if (W.length) { const c = gw ? this.groupCenter(gw) : [W[0].x, W[0].y]; this.stage.effects.push(new Sparkle(c[0], c[1] - 110, { r: 50, n: 6 })); }
    await this.clock.wait(900);
    for (const m of W) if (m.pose === 'cheer') m.setPose('stand');
  }

  // anim who what=backflip|bow|celebrate|dance|kick|yoga…: a ready-made body move, any word
  // (renderer/engine/moves.js matches it among ~2,300 moves, locally). At most ~4 s in a lesson.
  async do_anim(step) {
    const a = this.actor(step.who || step.id || 'me');
    const what = step.what || step.name || step.move || step.how || step.style || step.text || (step._args || []).join(' ');
    if (!a || !what) return;
    await loadMoves();
    const m = findMove(what);
    if (!m) { this.onMissing?.('move', String(what)); return; }
    const loops = Math.max(1, Math.min(m.t || 1, Math.floor(4 / m.d)));
    const done = playMove(a, m, { loops });
    // The engine clock (pause, speed, stop) decides when it's over.
    await Promise.race([done, this.clock.wait(m.d * loops * 1000 + 250)]);
    a.stopMove();
  }
  do_dance(step) { return this.do_anim({ ...step, what: `${step.what || step.style || ''} dance`.trim() }); }
  do_celebrate(step) { return this.do_anim({ ...step, what: step.what || 'celebrate' }); }
  do_flip(step) { return this.do_anim({ ...step, what: step.what || 'flip' }); }
  do_backflip(step) { return this.do_anim({ ...step, what: 'backflip' }); }
  do_cartwheel(step) { return this.do_anim({ ...step, what: 'cartwheel' }); }
  do_bow(step) { return this.do_anim({ ...step, what: 'bow' }); }
  do_clap(step) { return this.do_anim({ ...step, what: 'clap' }); }

  // `meta` is read by the brain (brain/audience.js), and `learn` is in lessons saved before the
  // learning profile was removed (D-043); in a replay they reach the engine and mean nothing.
  do_meta() {}
  do_learn() {}

  // Words Claude naturally reaches for.
  do_march(step) { return this.exec({ ...step, do: 'walk' }); }
  do_charge(step) { return step.at && !step.to ? this.do_attack(step) : this.exec({ ...step, do: 'run' }); }
  do_fight(step) { return this.do_attack(step); }
  do_battle(step) { return this.do_attack(step); }
  do_build(step) { return this.do_act({ ...step, how: 'build' }); }
  do_eat(step) { return this.do_act({ ...step, how: 'eat' }); }

  // act who how=build|fix|eat|push|pull|plant|hit on=thing [kind=<noun to create>]
  // Everyday work and life. build: hammering makes the thing appear piece by piece.
  async do_act(step) {
    const how = String(step.how || step.verb || step.do2 || 'build').toLowerCase();
    if (/hit|attack|punch|fight|kick|strike/.test(how)) return this.do_attack({ ...step, at: step.on ?? step.at ?? step.target, with: step.with || 'fist', losses: step.losses ?? 0 });
    const g = this.groups?.get(step.who);
    if (g) {
      const ms = this.groupMembers(g, { standing: true });
      // Everyone works; only the first creates the thing.
      // Workers spread out along the thing instead of all standing on one spot.
      return Promise.all(ms.map((m, i) => this.clock.wait(i * 90).then(() => this.do_act({ ...step, who: m.id, kind: i ? undefined : step.kind, _dx: (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 44 }))));
    }
    const a = this.actor(step.who);
    if (!a) return;
    const ref = step.on ?? step.at ?? step.target ?? step.item;
    let t = this.thing(ref);
    if (!t && step.kind) {
      const p = this.point(ref) || [a.x + a.facing * 90, a.y - 40];
      await this.do_icon({ id: typeof ref === 'string' ? ref : undefined, kind: step.kind, at: p, label: step.label, noPlace: false });
      t = this.thing(typeof ref === 'string' ? ref : this.lastPlaced?.id);
      if (t && /build|make|plant|grow/.test(how)) t.progress = 0;
    }
    if (!t) { console.warn('act: nothing to act on', ref); return; }
    if (/eat|drink|bite/.test(how)) {
      if (t.holder !== a) { await this.walkTo(a, this.standPoint(a, t.id)); this.hold(a, t); }
      a.setMood('happy', 4);
      for (let i = 0; i < 3; i++) {
        await this.reachTo(a, a.headPoint().map((v, j) => v + (j ? 6 : a.facing * 6)), 220);
        a.squish(0.08);
        t.scale *= 0.7;
        this.stage.effects.push(new Poof(a.headPoint()[0] + a.facing * 10, a.headPoint()[1] + 6, '#8c959f', 8));
        await this.clock.wait(260);
        this.clearReach(a);
      }
      a.held = null; t.holder = null;
      await this.fadeRemove(t, 200);
      return;
    }
    const sp = this.standPoint(a, t.id);
    await this.walkTo(a, sp && step._dx ? [sp[0] + step._dx, sp[1]] : sp);
    a.face(t.x);
    if (/push|pull/.test(how)) {
      const dir = (/push/.test(how) ? 1 : -1) * (t.x >= a.x ? 1 : -1);
      a.setPose('release');
      const [x0, ax0] = [t.x, a.x];
      const dist = Number(step.distance) || 120;
      this.stage.effects.push(new Dust(t.x, t.y + (t.h || 40) / 2, -dir, 4, 0.8));
      await this.clock.tween(900, (k) => { t.x = x0 + dir * dist * k; a.x = ax0 + dir * dist * k; a.phase += 0.08; }, ease.inOut);
      a.setPose('stand');
      return;
    }
    if (/plant|grow/.test(how)) {
      a.setPose('crouch');
      const s0 = t.scale || 1;
      t.progress = 1;
      await this.clock.tween(900, (k) => { t.scale = s0 * k; }, ease.backOut);
      this.stage.effects.push(new Sparkle(t.x, t.y, { color: '#2da44e', r: 26, n: 4 }));
      a.setPose('stand');
      return;
    }
    // build / fix / make / repair / cut: a hammer goes bang, the thing appears piece by piece.
    if (!a.held || a.held.icon !== 'hammer') await this.do_icon({ kind: 'hammer', holder: a.id });
    // build/make: the thing disappears and comes back piece by piece with each blow.
    const start = /build|make/.test(how) ? 0 : (t.progress ?? 1);
    if (start === 0) t.progress = 0;
    for (let i = 1; i <= 4; i++) {
      a.setPose('windup');
      await this.clock.wait(170);
      a.setPose('release');
      a.squish(0.1);
      this.pulse(t);
      const tb = t.bounds();
      this.stage.effects.push(new Dust(tb.x + tb.w / 2 - a.facing * tb.w / 2, tb.y + tb.h * 0.6, 0, 2, 0.5));
      if (start < 1) t.progress = start + ((1 - start) * i) / 4;
      await this.clock.wait(200);
    }
    this.stage.effects.push(new Sparkle(t.x, t.y, { r: 30, n: 5 }));
    a.setPose('stand');
  }

  // mood who=me mood=happy|sad|surprised|confused|think|aha|ouch|curious  (face only)
  async do_mood({ who, mood, text, ms }) {
    const a = this.actor(who);
    const m = String(mood || text || '').toLowerCase();
    if (!a || !MOODS.has(m)) return;
    a.setMood(m, ms ? ms / 1000 : 3);
    if (m === 'aha') { const [hx, hy] = a.headPoint(); this.stage.effects.push(new Sparkle(hx, hy - 12, { r: 30 })); }
    if (m === 'surprised' || m === 'aha') a.squish(-0.18);
    if (m === 'happy') this.joyMove(a);
    await this.clock.wait(250);
  }

  // A big happy moment (pose cheer, mood happy) gets a real move: a jump for joy, a victory
  // pose. At most once per scene, short, and not waited for (lessons don't get longer); it
  // stops when that stickman has to walk or pose. 0 tokens: Claude doesn't have to ask.
  joyMove(a) {
    if (this.joyScene === this.sceneNo || a.moving || a.held || a.bodyRot) return;
    this.joyScene = this.sceneNo;
    loadMoves().then(() => {
      const m = findMove(['joy', 'victory', 'jumps for joy', 'silent cheer', 'proud'][Math.floor(Math.random() * 5)]);
      if (m && m.d <= 2.5 && !a.moving && this.playing) playMove(a, m, { loops: 1 });
    }).catch(() => {});
  }

  async wideShot() {
    if (this.stage.camOn || !this.stage.camIdentity()) await this.stage.camHome(600);
  }

  // Data travelling through a chain: send item=pkt from=laptop via=router,isp to=server text="packet"
  // The card hops stop to stop; each stop bumps as it passes. If the item doesn't
  // exist yet it is created as a card (text= or a word made from its id).
  async do_send(step) {
    const { from, to, via, text, ms } = step;
    const itemId = step.item || step.id || `k${this.autoId++}`;
    let it = this.thing(itemId);
    const stops = [...refList(from), ...refList(via), ...refList(to)];
    const pts = stops.map((s) => this.point(s));
    if (pts.some((p) => !p)) console.warn('send: unknown stop in', stops.join(' '));
    const hops = stops.map((s, i) => ({ ref: s, pt: pts[i] })).filter((h) => h.pt);
    if (!hops.length) return;
    if (!it) {
      const first = from != null ? hops.shift() : null;
      it = new Label({ id: itemId, text: text || cardText(itemId), chip: true });
      const start = first ? this.stopSpot(it, first.ref, first.pt) : (() => { const m = this.main; return [m.x + m.facing * 30, m.y - 70]; })();
      [it.x, it.y] = start;
      this.stage.addProp(it);
      await this.popIn(it, 220);
      if (!hops.length) return; // the only stop was where it started
    } else {
      if (text) it.text = String(text);
      this.takeOut(it);
      it.holder = null;
      if (from != null && hops.length > 1 && Math.hypot(it.x - hops[0].pt[0], it.y - hops[0].pt[1]) < 40) hops.shift();
    }
    it.scale = 1;
    it.chipT = 1;
    const speed = 380;
    for (let i = 0; i < hops.length; i++) {
      const h = hops[i];
      const last = i === hops.length - 1;
      const thing = this.thing(h.ref);
      // At a stop the card sits beside the thing (its free side), never on its middle: the
      // thing and its label stay readable (owner, 2026-12-01: cards covered boxes and icons).
      const dest = thing?.kind === 'actor' ? thing.holdPoint(it.w) : this.stopSpot(it, h.ref, h.pt);
      const [x0, y0] = [it.x, it.y];
      const d = Math.hypot(dest[0] - x0, dest[1] - y0);
      await this.clock.tween(ms ? ms / hops.length : Math.max(320, (d / speed) * 1000), (k) => {
        it.x = lerp(x0, dest[0], k);
        it.y = lerp(y0, dest[1], k) - Math.min(40, d * 0.12) * 4 * k * (1 - k);
      }, ease.smooth);
      it.scale = 1.12; // a little "plop" as it arrives
      this.clock.tween(180, (k) => { it.scale = 1.12 - 0.12 * k; });
      this.pulse(thing);
      if (!last) await this.clock.wait(140);
    }
    this.claimed?.delete(it);
    const end = this.thing(hops[hops.length - 1].ref);
    if (end?.kind === 'actor') {
      if (end.held && end.held !== it) { const old = end.held; old.holder = null; this.fadeRemove(old, 150); }
      end.held = it;
      it.holder = end;
      it.scale = 0.85;
    } else if (end?.kind === 'box') {
      this.putInBox(end, it);
    } else {
      // Rest just below the last stop, not on top of it.
      const b = end ? end.bounds() : null;
      if (b) {
        const y1 = b.y + b.h + it.h / 2 + 6, [x0, y0] = [it.x, it.y];
        await this.clock.tween(200, (k) => { it.x = lerp(x0, b.x + b.w / 2, k); it.y = lerp(y0, y1, k); }, ease.out);
      }
      await this.settle(it);
    }
  }

  // Where a travelling card waits at a stop: just above the thing, else to its right, left or
  // below, whichever covers the least (the stop itself and the card don't count).
  stopSpot(card, ref, pt) {
    const t = this.thing(ref);
    if (!t || !t.bounds) return pt;
    const b = (t.bodyBounds || t.bounds).call(t);
    const w = card.w || 60, h = card.h || 30, g = 6;
    const cands = [
      [b.x + b.w / 2, b.y - h / 2 - g, 0],
      [b.x + b.w + w / 2 + g, b.y + b.h / 2, 30],
      [b.x - w / 2 - g, b.y + b.h / 2, 30],
      [b.x + b.w / 2, (t.bounds().y + t.bounds().h) + h / 2 + g, 60],
    ];
    const obs = obstacles(this.stage, { exclude: [card, t, card.id, t.id], bubbles: true });
    // Spots other cards are heading for right now (two cards sent together to one stop).
    for (const [other, r] of this.claimed || []) if (other !== card) obs.push({ rect: r, weight: 2, owner: other });
    let best = cands[0], bestCost = Infinity;
    for (const [x, y, extra] of cands) {
      const c = cost({ x: x - w / 2, y: y - h / 2, w, h }, obs, 4) + extra;
      if (c < bestCost) { bestCost = c; best = [x, y]; }
    }
    (this.claimed ||= new Map()).set(card, { x: best[0] - w / 2, y: best[1] - h / 2, w, h });
    return best;
  }

  // Open up a component to show what's inside: zoom target=router [title="Inside the router"]
  // Everything else is cleared; the component shrinks to the top-left corner and a big
  // dashed frame (with magnifier lines) becomes the new board. Place the inner parts after it.
  async do_zoom({ target, title, text }) {
    const t = this.thing(target);
    if (!t) return;
    const name = title || text || `Inside: ${t.label || cardText(target)}`;
    const me = this.main;
    await this.wideShot();
    await this.clearBoard({ keep: [t, t.held] });
    if (me !== t) {
      me.held = null;
      this.clearReach(me);
      this.walkTo(me, LESSON_START).then(() => me.face(me.x + 10)); // out of the way of the frame
    }
    this.titleProp = null;
    this.lastPlaced = null;
    const frame = { x: 200, y: 140, w: 770, h: 390 };
    let corner;
    if (t.kind === 'actor') {
      await this.walkTo(t, [110, 300]);
      t.face(600);
      const b = t.bounds();
      corner = [b.x + b.w, b.y + 10, b.y + b.h - 10];
    } else {
      t.holder = null;
      const [x0, y0, s0] = [t.x, t.y, t.scale];
      const dest = [95, 230];
      await this.clock.tween(500, (k) => { t.x = lerp(x0, dest[0], k); t.y = lerp(y0, dest[1], k); t.scale = lerp(s0, 1.1, k); }, ease.inOut);
      const b = t.bounds();
      corner = [b.x + b.w, b.y + 6, b.y + b.h - 6];
    }
    const box = this.stage.addProp(new Box({ id: `zoom${this.autoId++}`, x: frame.x + frame.w / 2, y: frame.y + frame.h / 2, w: frame.w, h: frame.h, dashed: true, noBlock: true, color: '#8c959f' }));
    const l1 = this.stage.addProp(new Doodle({ id: `zl${this.autoId++}`, points: [[corner[0] + 4, corner[1]], [frame.x, frame.y]], dashed: true, noBlock: true, color: '#8c959f' }));
    const l2 = this.stage.addProp(new Doodle({ id: `zl${this.autoId++}`, points: [[corner[0] + 4, corner[2]], [frame.x, frame.y + frame.h]], dashed: true, noBlock: true, color: '#8c959f' }));
    box.progress = 0; l1.progress = 0; l2.progress = 0;
    await Promise.all([
      this.clock.tween(600, (k) => { box.progress = k; }, ease.out),
      this.clock.tween(400, (k) => { l1.progress = k; l2.progress = k; }, ease.out),
      (async () => { this.inZoom = true; await this.do_title({ text: name }); this.inZoom = false; })(),
    ]);
    // New things flow from the frame's top-left corner.
    this.zoomFrame = frame;
  }

  async do_together({ steps }) {
    await Promise.all((steps || []).map((s) => this.exec(s)));
  }

  // Interaction ---------------------------------------------------------------

  putInBox(box, item) {
    box.items = box.items.filter((x) => x !== item);
    // A box showing a value is a variable: a new value replaces the old one.
    // A plain container keeps everything (three packets in "your message").
    if (box.value !== '' && box.value != null) {
      for (const old of box.items) this.fadeRemove(old, 200);
      box.items = [];
    }
    box.items.push(item);
    if (!this.arrangeBox(box)) {
      const old = box.items.shift();
      this.fadeRemove(old, 200);
      this.arrangeBox(box);
    }
  }

  // Lay out the cards inside a box in rows, shrinking them to fit. Returns false
  // if they can't fit even when small.
  arrangeBox(box) {
    const items = box.items;
    if (!items.length) return true;
    const pad = 8, gap = 6, W = box.bw - pad * 2, H = box.bh - pad * 2;
    const rowsFor = (s) => {
      const rows = [[]];
      let x = 0;
      for (const it of items) {
        const w = it.w * s;
        if (x && x + w > W) { rows.push([]); x = 0; }
        rows[rows.length - 1].push(it);
        x += w + gap;
      }
      return rows;
    };
    let s = 1, rows = rowsFor(1);
    const height = (rs, k) => rs.reduce((h, r) => h + Math.max(...r.map((it) => it.h * k)), 0) + gap * (rs.length - 1);
    while ((height(rows, s) > H || rows.some((r) => r.reduce((w, it) => w + it.w * s, 0) + gap * (r.length - 1) > W)) && s > 0.5) {
      s -= 0.05;
      rows = rowsFor(s);
    }
    const fits = height(rows, s) <= H + 1;
    let y = box.y - height(rows, s) / 2;
    for (const r of rows) {
      const rh = Math.max(...r.map((it) => it.h * s));
      let x = box.x - (r.reduce((w, it) => w + it.w * s, 0) + gap * (r.length - 1)) / 2;
      for (const it of r) {
        it.scale = s;
        it.x = x + (it.w * s) / 2;
        it.y = y + rh / 2;
        x += it.w * s + gap;
      }
      y += rh + gap;
    }
    return fits;
  }

  // Taking a value out of a box leaves its answer written there (like a
  // returned value staying in the call's frame).
  takeOut(item) {
    for (const b of this.stage.props.values()) {
      if (b.items?.includes(item)) {
        b.items = b.items.filter((x) => x !== item);
        if (item.text != null && b.value !== '' && b.value != null) b.value = item.text;
        this.arrangeBox(b);
      }
    }
    if (item.holder) { item.holder.held = null; this.clearReach(item.holder); }
  }

  async do_pickup({ who, item }) {
    const a = this.actor(who);
    const it = this.thing(item);
    if (!a || !it || it.kind === 'actor' || it.holder === a) return;
    // A weapon/tool gets slung on the back (see hold()); anything else is put down first.
    if (a.held && !a.held.aims) await this.do_drop({ who, at: [a.x + a.facing * 40, a.y - 20] });
    const side = a.x <= it.x ? -1 : 1;
    const spot = [it.x + side * (it.w / 2 + 26), it.y + 70];
    if (Math.hypot(spot[0] - a.x, spot[1] - a.y) > 8) await this.walkTo(a, spot);
    a.face(it.x);
    a.setPose(it.y > a.y - 45 ? 'crouch' : 'catch');
    await this.reachTo(a, [it.x, it.y], 220);
    if (it.kind === 'icon') {
      this.hold(a, it);
      a.reach.a = null;
      a.setPose('stand');
      await this.clock.wait(200);
      return;
    }
    this.takeOut(it);
    it.holder = a;
    a.held = it;
    await this.clock.tween(200, (t) => { it.chipT = Math.max(it.chipT ?? 0, t); it.scale = 1 - 0.15 * t; });
    a.setPose('stand');
    await this.clock.wait(150);
  }

  async do_drop({ who, into, at }) {
    const a = this.actor(who);
    const it = a?.held;
    if (!a || !it) return;
    const box = into && this.thing(into);
    let dest = box ? [box.x, box.y] : this.point(at) || [a.x + a.facing * 50, a.y - 30];
    if (box) await this.walkTo(a, this.standPoint(a, into));
    else if (Math.hypot(dest[0] - a.x, dest[1] - a.y) > 160) await this.walkTo(a, [dest[0] - a.facing * 55, dest[1] + 65]);
    a.face(dest[0]);
    a.held = null;
    it.holder = null;
    this.clearReach(a);
    a.setPose('point');
    const [x0, y0] = [it.x, it.y];
    await this.clock.tween(380, (t) => {
      it.x = lerp(x0, dest[0], t);
      it.y = lerp(y0, dest[1], t) - 40 * 4 * t * (1 - t);
    }, ease.inOut);
    if (box?.kind === 'box') this.putInBox(box, it);
    else await this.settle(it);
    a.setPose('stand');
  }

  // Throw a carried item to another actor (they catch it), into a box, or at a point.
  async do_throw({ who, item, to }) {
    const a = this.actor(who);
    if (!a) return;
    if (item && this.thing(item)?.holder !== a) await this.do_pickup({ who, item });
    const it = a.held;
    if (!it) return;
    const target = this.thing(to);
    const dest = target?.kind === 'actor' ? target.holdPoint(it.w * it.scale) : this.point(to);
    if (!dest) return;
    a.face(dest[0]);
    if (target?.kind === 'actor') { target.face(a.x); target.setPose('catch'); }

    a.setPose('windup');
    await this.clock.wait(260);
    a.setPose('release');
    a.squish(-0.15);
    a.held = null;
    it.holder = null;
    this.clearReach(a);
    const [x0, y0] = [it.x, it.y];
    const dist = Math.hypot(dest[0] - x0, dest[1] - y0);
    this.stage.effects.push(new SpeedTrail(it, (350 + dist * 0.75) / this.clock.speed));
    const arc = 60 + dist * 0.22;
    const spin = (dest[0] > x0 ? 1 : -1) * Math.PI * 2;
    await this.clock.tween(350 + dist * 0.75, (t) => {
      const end = target?.kind === 'actor' ? target.holdPoint(it.w * it.scale) : dest;
      it.x = lerp(x0, end[0], t);
      it.y = lerp(y0, end[1], t) - arc * 4 * t * (1 - t);
      it.rot = spin * t;
    }, ease.linear);
    it.rot = 0;
    if (target?.kind === 'actor') {
      if (target.held) { target.held.holder = null; this.fadeRemove(target.held, 150); }
      target.held = it;
      it.holder = target;
      target.squish(0.2); // caught it!
      target.setMood('happy', 1.2);
      target.setPose('stand');
    } else if (target?.kind === 'box') {
      this.putInBox(target, it);
    } else {
      await this.settle(it);
    }
    a.setPose('stand');
  }
}
