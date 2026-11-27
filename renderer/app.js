// Wires the stage, the main stickman, mouse interaction and menu commands.
//
//   left-click the stickman  → play the next demo (click again to stop)
//   drag the stickman        → pick it up by the head and move it
//   right-click              → menu (demos, stop, speed, quit)
//   Ctrl+Alt+Q               → quit

import { Stage } from './engine/stage.js';
import { Stickman } from './engine/stickman.js';
import { Runner } from './engine/runner.js';
import { DEMOS, DEMO_ORDER } from './demos.js';

const overlay = window.overlay || { setHitRects() {}, setInteractive() {}, showMenu() {}, onCommand() {}, platform: 'web' };
const SHOT_MODE = new URLSearchParams(location.search).get('shot') === '1';

await document.fonts.load('20px "Patrick Hand"').catch(() => {});

const canvas = document.getElementById('stage');
const stage = new Stage(canvas, { onHitRects: (r) => overlay.setHitRects(r) });
const [hx, hy] = stage.homePoint();
const me = stage.addActor(new Stickman({ id: 'me', x: hx, y: hy, main: true }));
me.facing = me.facingVis = -1;
const runner = new Runner(stage);

let demoIdx = 0;
function playDemo(name) {
  name = name || DEMO_ORDER[demoIdx++ % DEMO_ORDER.length];
  return runner.play(DEMOS[name]);
}

// --- mouse --------------------------------------------------------------------
let press = null;
let dragging = false;
let lastWave = 0;

canvas.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  if (!stage.hitActor(me, e.clientX, e.clientY)) return;
  press = { x: e.clientX, y: e.clientY };
  canvas.setPointerCapture(e.pointerId);
});

canvas.addEventListener('pointermove', (e) => {
  if (overlay.platform !== 'linux') overlay.setInteractive(isInteractive(e.clientX, e.clientY));
  if (!press) {
    // Say hi when the cursor comes close (not more than every few seconds).
    if (!runner.playing && stage.hitActor(me, e.clientX, e.clientY) && performance.now() - lastWave > 6000) {
      lastWave = performance.now();
      me.setPose('wave');
      setTimeout(() => { if (me.pose === 'wave') me.setPose('stand'); }, 1100);
    }
    return;
  }
  if (!dragging && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 6 && !runner.playing) {
    dragging = true;
    me.setPose('dangle');
  }
  if (dragging) {
    // Hold it by the head: the head follows the cursor.
    const [sx, sy] = stage.toStage(e.clientX, e.clientY);
    me.x = sx;
    me.y = sy + 82;
  }
});

canvas.addEventListener('pointerup', async () => {
  if (!press) return;
  const wasDrag = dragging;
  press = null;
  dragging = false;
  if (wasDrag) {
    me.setPose('crouch');
    setTimeout(() => me.setPose('stand'), 180);
    return;
  }
  if (runner.playing) await runner.stop();
  else playDemo();
});

canvas.addEventListener('contextmenu', (e) => {
  e.preventDefault();
  overlay.showMenu();
});

function isInteractive(x, y) {
  return stage.hitActor(me, x, y) || stage.backdrop.alpha > 0.01;
}

// --- menu commands -----------------------------------------------------------
overlay.onCommand(async (cmd) => {
  if (cmd.startsWith('demo:')) playDemo(cmd.slice(5));
  else if (cmd === 'stop') runner.stop();
  else if (cmd.startsWith('speed:')) stage.clock.speed = Number(cmd.slice(6)) || 1;
});

// Dev: `npm run shot` plays both demos automatically while frames are captured.
if (SHOT_MODE) {
  setTimeout(async () => {
    await playDemo('dns');
    await playDemo('recursion');
  }, 600);
}

// Handy from DevTools: window.play([...steps])
window.play = (script) => runner.play(script);
