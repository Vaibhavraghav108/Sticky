# Visual test report: highlighting, labels, arrows, 3D (branch visual-polish)

Date 2026-12-06, Linux (Electron via `npm run shot -- --no-sandbox`), zero AI calls (canned scripts only).
Work area of this machine is 1849x1164 (fixtures are resized to it; see "Harness notes").
Evidence lives under `shots/` (git-ignored) inside this worktree. Composites = frame laid over the fixture.
No product code was changed. New files: `tools/fixtures/dark-diagram.html`, `tools/lessons/visual-light.txt`,
`tools/lessons/visual-dark.txt`, `tools/lessons/visual-board.txt`, `tools/visual-run.py` (replay + composite + scaling).
Console: no errors in any run. Only warnings: `whiteboard off: skipped title` in the quick jet run (expected) and the npm `onnxruntime-node-install-cuda` config warning.

Verdict against the HeyClicky references: the owner's three complaints are all confirmed. Marks are 3 px hand-drawn strokes, labels are 16 px white paper tags in one colour, arrows are 2.2 px black hairlines, and the jet is white/grey.

## Findings

### 1. Label chips ignore `color=`, are small, white, and always orange-outlined (HIGH)
Every mark/flow label is a `#fffdf6` chip with an orange `#e8590c` outline, orange dashed leader and brown `#a3360a` text, whatever `color=` the mark has (blue box gets an orange chip, purple circle gets an orange chip, teal pulse the same). Text is 16 px handwriting font; the chip is ~22 px tall, so on a 1849 px screen it reads as a footnote. The reference uses bright pill chips filled with the part's own colour (yellow, pink, green, orange) with bold dark text.
- Evidence: `shots/visual-light/z14.png` (chips for blue/purple/red/teal marks all identical), `shots/visual-dark/z17.png`.
- Repro: run 1 and 2 below.
- Code: `renderer/screen.js:157-175` (`drawLabel`: fill line 167, stroke `MARK_COLOR` lines 164/167, text colour line 171, `LABEL_PX = 16` line 26). The mark's own `this.color` is never read.
- Fix direction: pill (`roundRect` radius = h/2), fill = mark colour, text white or near-black by luminance, 17-18 px bold, leader line in the mark colour and 2.5 px with a dot on the target.

### 2. Highlight style is washed out on light pages, muddy olive on dark pages, and `color=` is ignored (HIGH)
`style=highlight` always paints `rgba(255,214,10,0.42)`. On white it is a pale cream bar that is barely distinguishable from the page (the owner's "very normal, can't see it properly"). On dark pages it turns the text background a dull olive/brown and lowers contrast of the very words being explained (grey text on olive). `color=pink`, `color=black` on highlight style change nothing (colour is hard-coded).
- Evidence: `shots/visual-light/z14.png` (privacy highlight, long paragraph highlight), `shots/visual-dark/z12.png` ("the intro" olive slab over light text), `shots/visual-dark/z17.png` (black-colour highlight on the code block shows yellow-olive).
- Code: `renderer/screen.js:144-147` (`width = max(10,h); color = 'rgba(255,214,10,0.42)'`).
- Fix direction: honour `color`; use multiply-like blend on light pages, a stronger translucent fill with a bright edge on dark pages (detect page luminance under the mark, or draw a soft glow plus solid marker underline); add the reference "dashed ring + spotlight" so the target stands out (dim the rest).

### 3. Mark strokes are thin (3.2 px, wobbly) and weak on dark backgrounds (HIGH)
Box, circle, underline and pulse use `width = 3.2/s`. The dark-blue box on the dark Gateway node, the teal flow and the green underline under "Cache" nearly merge with the dark page (`shots/visual-dark/z12.png`). The underline style is a 3 px line and is the least visible mark on both pages. The pulse rings fade quickly and are thin; the reference ring is a thick dashed saturated circle with a spotlight.
- Evidence: `shots/visual-dark/z12.png`, `shots/visual-light/z14.png` (green underline under "integrity" is easy to miss, and it runs into the leader line strike-through, see 4).
- Code: `renderer/screen.js:105` (width), `:117-140` (pulse), `:141-143` (underline); `drawPaths` halo option.
- Fix direction: 5-6 px strokes, a dark+light double outline (halo) so it reads on any page, optional dashed ring for circle style, brighter colour variants for dark pages.

### 4. Label leader lines strike through the text they sit next to (MEDIUM)
Leaders are dashed 1.6 px orange lines that cross the paragraph text to reach margin chips: the "integrity" and "authenticity" leaders run along and through a text line, looking like strikethrough on "(nobody can change them" and "without it being noticed) and".
- Evidence: `shots/visual-light/z14.png`, `shots/visual-light/zoom-arrow.png`.
- Code: `renderer/screen.js:157-166`, label placement in `ScreenRunner.placeMarkLabel` (`renderer/screen.js`, search `placeMarkLabel`).
- Fix direction: place chips directly above/below the mark when the margin leader would cross text, or draw leaders as a short elbow/straight stub with a halo.

### 5. Label chips collide with page content and other marks (MEDIUM)
Dark run: "the intro" chip sits on the title/text, "black mark" chip covers the first code line ("def handle(" hidden), "the database" chip is crossed by the flow arrowhead and its label overlaps the flow line, "request" chip is cut by the long arrow, "across the page" label is printed in the dark band along the arrow top; "the code" label sits on the spotlight line. Light run: "paragraph start"/"black" chips stacked above the paragraph at the margin; one chip (`the padlock`) is drawn on the spotlight border.
- Evidence: `shots/visual-dark/z17.png`, `shots/visual-light/z14.png`.
- Repro: runs 1, 2.
- Code: `placeMarkLabel` and `labelRect` avoidance (`renderer/screen.js`); avoidance does not consider other arrows/flows or page text.

### 6. Screen arrows (`arrow from=<mark> to=<mark>`) are 1 px-looking white/black hairlines with tiny heads (HIGH)
On the screen the arrow is a thin curved line (about 2 px) with a small open-V head; it is black on light pages and near-white on dark pages (the outline helps a little), the label ("long arrow", "sends", "across the page") is plain 14 px text with a halo, not a chip. The long cross-page arrow crosses the whole text and spotlight and is hard to follow. The reference has thick (6-8 px) saturated arrows with big solid heads and a long sweeping curve.
- Evidence: `shots/visual-dark/z17.png` (Send request -> Service, Gateway -> Database), `shots/visual-light/z14.png` ("sends" arrow, thin black curve under the boxes).
- Code: `renderer/engine/props.js:713-790` (`Arrow`: head built from two 13 px strokes at `:739-741`, widths 2.2 at `:777` and `:782`, `color` from the board ink).
- Fix direction: width 5-7, filled triangular head ~24 px, colour from the target mark, chip label at the middle, a soft glow/halo, animate with a travelling dash or growing head.

### 7. Board arrows are the same thin black ink; no colour, no emphasis (HIGH)
On the board (`SHOT_ANSWER=board`) `arrow` is a 2.2 px black pencil line with a 13 px open head and a tiny handwriting label (looks fine as a sketch but the owner asked for thick saturated arrows). Dashed arrows use `[7,7]`. No arrow colour parameter reaches the drawing (`colour` stays the board ink). Bubble-sort `compare`/`swap` arrows are tiny red marks (`shots/board-bubble/sheet.png`, third frame).
- Evidence: `shots/board-visual/crop-9.png` (3 arrows with labels "asks", "looks up", "the address"), `shots/board-bubble/sheet.png`.
- Code: `renderer/engine/props.js:713-790`.

### 8. Flow track: arrowheads are small, low contrast, and hidden behind page text (MEDIUM)
The animated flow is an 11 px translucent band (alpha 0.22) plus a 2.4 px core with ~10 px arrowheads. On the light page it is a pale orange smear over the "readable text" caption, unreadable (`shots/visual-light/z14.png`: "readable text" caption is covered by arrowheads over the Wi-Fi/ISP box). On dark pages the teal and purple flows are visible but thin (`shots/visual-dark/z12.png`).
- Code: `renderer/screen.js:240-267`.
- Fix direction: wider solid band (8-10 px) with white edge, bigger heads (16-20 px), and place the label chip so the track does not cover it.

### 9. Spotlight/dim on a dark page is invisible; a stray diagonal line crosses the circle (LOW-MEDIUM, harness suspected)
The user's circle (`style: 'loop'`) is a thin orange glow outline; the dim outside it is rgba dark so on a dark page nothing visibly happens, the "spotlight" has no effect (`shots/visual-dark/z12.png`). In every frame an orange diagonal line runs across the circled area (top-left to bottom-right in `shots/visual-light/zoom-last.png`, from the page title to the browser box; in the dark run through the code block). This may come from the harness-made loop in `renderer/app.js:1064-1070` (the loop is a generated ellipse polygon and `sketchPath(..., closed:true)` may draw its closing segment), not from a real hand-drawn circle. A real circle should be re-checked by hand.
- Code: `renderer/screen.js:107-124` (loop), `renderer/app.js:1067`.
- The reference has a dashed ring plus a visible bright spotlight; consider a brighter inner region and a thicker dashed ring.

### 10. 3D jet is monochrome white/grey; colour only appears as a pale-cream glow (HIGH)
In `jet-3d` the body, wings, tail and engine are all near-white/light-grey with a soft shadow, so on the cream board and especially on a light page the model has little contrast, and nothing is "coloured". A shown part glows pale cream and its name turns red. Hand-written model code (`tools/lessons/jet-3d.model.txt`) gives no part colours. The reference cutaways are saturated (red/blue/orange/green) per part.
- Evidence: `shots/board-jet/crop-12.png`, `shots/quick-jet/over-blog-1.png`, `shots/quick-jet/over-dark-diagram.png` (white jet on dark is fine, on light almost disappears).
- Repro: runs 3 and 4.
- Code: materials at `renderer/engine/card3d.js:571` (`MeshStandardMaterial({ color: p.color, roughness: 0.5, ...})`), model code colour choices in `tools/lessons/jet-3d.model.txt`, modeller prompt `brain/model3d.js` / `brain/prompt.js` (no instruction to colour by function).
- Fix direction: part colour palette by role (casing grey, fan orange, combustor red, intake blue), tint on `show`, stronger saturation/rim light, optional outline.

### 11. 3D part labels: 13 px ink text with hairline leaders, truncated and overlapping (HIGH)
Labels are 13 px ink text with ~1 px dark leaders (`leader()` draws a light under-stroke). On the jet: "compressor, burne..." is truncated with an ellipsis, the labels `fan`, `wings`, `compressor` stack with leaders that cross or run parallel and overlap at the engine, leaders end at tiny dots deep inside the model, and label colours are ink (black) so they depend on the halo to read on dark pages (white halo blobs, `shots/quick-jet/over-dark-diagram.png`). No chips; the reference uses coloured pill chips.
- Evidence: `shots/board-jet/crop-12.png`, `shots/quick-jet/over-dark-diagram.png`, `shots/quick-jet/over-blog-1.png`.
- Code: `renderer/engine/card3d.js:1146-1240` (side labels, `size: 13` at `:1174` and `:1240`, `leader` at `:1269`), truncation inside the same label-fit code, hint text `:831` (12 px grey "drag to turn..." caption is nearly unreadable on both backgrounds).

### 12. Kit 3D card: coloured parts but small, end-on, mutually occluding, off to the side (MEDIUM)
`visual-board.txt` scene 2 (kit `model3d layout=axis` with coloured parts): parts do have saturated colours (blue casing hidden, orange fan, green compressor), which is the look the owner wants, but the card is only ~120 px wide, placed at the left, seen end-on so the casing is invisible and the fan/compressor overlap; labels `fan`, `compressor`, `casing` run on top of each other. Flame/nozzle never appeared in the capture window (40 s) so the flow was not seen; re-run with longer total if needed.
- Evidence: `shots/board-visual/crop-18.png`.
- Code: `renderer/engine/kit3d.js:50-51,97` (palette/colour), layout/size in `renderer/engine/card3d.js`.

### 13. Light page: labels and marks contrast OK but all marks end up in one orange family (LOW)
Default orange spotlight loop, orange chips, orange pulse look the same hue, so multi-mark pages don't read as colour-coded. Related to finding 1 (see `shots/visual-light/sheet.png`).

### 14. Whole overlay disappears abruptly at lesson end (INFO)
After the final line all marks, labels, arrows and the dim vanish at once (`shots/visual-light/z23.png`, `shots/visual-dark/z20.png`). Probably by design; noted since a lingering result might be wanted for evaluating highlight visibility.

## Harness notes
- `npm run shot` needs `-- --no-sandbox` on this machine (SUID sandbox helper is not configured in the shared `node_modules`).
- In script replay `screen.png` is not saved, so frames must be composited over the fixture (done by `tools/visual-run.py`).
- The fixture is resized to the work area (1849x1164 here), so a point in the 1920x1080 page maps by x*1849/1920, y*1164/1080. `tools/visual-run.py` scales `box=`, `px:` and the circle; scripts `visual-light.txt` and `visual-dark.txt` are written in 1920x1080 fixture pixels (offsets relative to the circle given in the commands below). Set `STICKY_WA=WxH` on a different display. `visual-board.txt` is a plain board script with no coordinates problem (board space).
- Speech pace makes the scripts take 50-70 s of replay for the full light/dark sequences; use `SHOT_TOTAL=75000 SHOT_EVERY=3000`.
- Frames are transparent PNGs of the overlay; board/quick frames were flattened on white for viewing.

## Re-runnable commands (repo root `/home/asta/Desktop/Asta/sticky-visual`)
```bash
cd /home/asta/Desktop/Asta/sticky-visual
# 0. render fixtures (adds shots/fixtures/dark-diagram.png)
env -u ELECTRON_RUN_AS_NODE npx electron tools/render-fixtures.js --no-sandbox

# 1. light page, every mark style, flow, arrow, draw (-> shots/visual-light/comp-NNN.png, log shots/visual-light.log)
SHOT_TOTAL=75000 SHOT_EVERY=3000 python3 tools/visual-run.py blog-1 "530,100,860,540" tools/lessons/visual-light.txt visual-light

# 2. dark page (-> shots/visual-dark/comp-NNN.png)
SHOT_TOTAL=75000 SHOT_EVERY=3000 python3 tools/visual-run.py dark-diagram "60,130,1840,560" tools/lessons/visual-dark.txt visual-dark

# 3. board lessons (no coordinates; frames are transparent, flatten on white to view)
env -u ELECTRON_RUN_AS_NODE XDG_CONFIG_HOME=$(mktemp -d) SHOT_DIR=$PWD/shots/board-bubble SHOT_TOTAL=40000 SHOT_EVERY=2500 SHOT_ANSWER=board SHOT_SCRIPT=$PWD/tools/lessons/bubble-sort.txt npm run shot -- --no-sandbox
env -u ELECTRON_RUN_AS_NODE XDG_CONFIG_HOME=$(mktemp -d) SHOT_DIR=$PWD/shots/board-visual SHOT_TOTAL=60000 SHOT_EVERY=2000 SHOT_ANSWER=board SHOT_SCRIPT=$PWD/tools/lessons/visual-board.txt npm run shot -- --no-sandbox

# 4. 3D jet, board and quick (no AI)
env -u ELECTRON_RUN_AS_NODE XDG_CONFIG_HOME=$(mktemp -d) SHOT_DIR=$PWD/shots/board-jet SHOT_TOTAL=40000 SHOT_EVERY=2500 SHOT_ANSWER=board SHOT_PICS=$PWD/tools/lessons/jet-3d.pics.json SHOT_SCRIPT=$PWD/tools/lessons/jet-3d.txt npm run shot -- --no-sandbox
env -u ELECTRON_RUN_AS_NODE XDG_CONFIG_HOME=$(mktemp -d) SHOT_DIR=$PWD/shots/quick-jet SHOT_TOTAL=40000 SHOT_EVERY=2500 SHOT_ANSWER=quick SHOT_PICS=$PWD/tools/lessons/jet-3d.pics.json SHOT_SCRIPT=$PWD/tools/lessons/jet-3d.txt npm run shot -- --no-sandbox

# 5. composite a quick-jet frame over a light/dark fixture (judge 3D contrast)
python3 - <<'PY'
from PIL import Image
for fx in ('dark-diagram','blog-1'):
    base=Image.open(f'shots/fixtures/{fx}.png').convert('RGBA').resize((1849,1164))
    base.alpha_composite(Image.open('shots/quick-jet/frame-012.png').convert('RGBA'))
    base.convert('RGB').crop((650,300,1849,1000)).save(f'shots/quick-jet/over-{fx}.png')
PY
```
Regression checks to apply after fixes: chip colour follows `color=`; highlight visible and colour-aware on both fixtures; arrows >= 5 px with filled heads; jet parts coloured and labels not truncated; labels not over text in the dark/light runs.

---

## Re-test (2026-12-07, after I-125..I-131; Linux, zero AI calls)

Same commands as above, re-run on the changed worktree. Old evidence kept in `shots/old/`. New evidence: `shots/visual-light/rz14.png`, `shots/visual-dark/rz12.png` + `rz17.png`, `shots/board-visual/rcrop-9.png` + `rcrop-18.png`, `shots/board-jet/rcrop-12.png`, `shots/quick-jet/over-blog-1.png` + `over-dark-diagram.png`, `shots/board-bubble/rcrop-9.png`.
Console: no errors or warnings in any run (only the expected `whiteboard off: skipped title` in the quick jet run).
(Chips cut at the left edge of `rz14.png` are my crop at x=400, not a product clip.)

| # | Finding | Status | Evidence / note |
|---|---------|--------|-----------------|
| 1 | Chips ignore `color=`, small, white | FIXED | Pills in the mark's colour with dot leaders (blue, pink, green, purple, teal, red), 18 px bold; `rz14.png`, `rz17.png`. |
| 2 | Highlight pale / olive, ignores `color=` | IMPROVED-BUT-NOT-DONE | Now an outlined see-through band with glowing edge and marker stroke, honours colour; text stays readable on light (`privacy` in `rz14.png`) and on dark (`the intro` in `rz17.png`, no olive slab). On white the default yellow is still pale; the edge does the work. `color=black` highlight on the dark page becomes a white-outlined dark band with a white rule (`rz17.png`, code block) which reads as a strikethrough bar, odd. |
| 3 | Thin strokes, weak on dark | FIXED | 5.5 px two-tone strokes; blue box, green underline, red pulse clearly visible on the dark page. Spotlight dim on a dark page still shows no visible dim (outside the loop is dark anyway; the glow loop is thin): NOT fixed for that sub-point. |
| 4 | Leaders strike through text | IMPROVED-BUT-NOT-DONE | Leaders are now short elbows with dots and mostly run in margins; the `integrity` leader still crosses the `privacy` line gap and the `authenticity` leader runs along the line above the word (`rz14.png`), less like strikethrough than before. |
| 5 | Chips collide with content/marks | IMPROVED-BUT-NOT-DONE | Dark: `the intro`, `the button`, `cache`, `2. the service` now sit clear of text. Still: `black mark` chip covers `def h` of the code line; `3. the database` chip is crossed by the purple `query` flow (known I-129); `across the page` / `long arrow` chips sit on the arrows' mid-points over page areas (acceptable). Light: `the padlock` chip is on the spotlight edge; `sends` chip touches the flow track. |
| 6 | Screen arrows hairline | FIXED | Thick, coloured by the target mark, solid head, chip label (`rz17.png`, `rz14.png`). New: the long `across the page` arrow runs through the Gateway box corner and over the `request` flow, and ends on the Service ring, a busy crossing. |
| 7 | Board arrows black hairlines | FIXED | Thick orange arrows, solid heads, orange pill labels (`board-visual/rcrop-9.png`). All board arrows are the same orange (no per-arrow colour). Bubble-sort compare/swap sign unchanged (small yellow blobs `board-bubble/rcrop-9.png`; not arrows, unchanged). |
| 8 | Flow track weak, buries text | IMPROVED-BUT-NOT-DONE | Slimmer solid track with bigger heads; on dark (`request`, `query`) clear. On the light page the orange flow heads still sit on the `readable text` captions and over the `Wi-Fi / ISP` box, and the `sends` arrow lies on the same path (`rz14.png`), so the captions are still unreadable. |
| 9 | Dim invisible on dark; diagonal line | IMPROVED-BUT-NOT-DONE | Coordinator says the diagonal is the harness polygon; the new frames agree (straight polygon edges, orange). Dim on dark page: NOT fixed (see 3). |
| 10 | 3D jet monochrome | FIXED for colour, NEW problem for look | Parts are coloured (body pink, wings green, engine lilac). Judgement below: not natural. |
| 11 | 3D labels small, truncated, tangled | FIXED | Chips in part colours, `compressor, burner, turbine` not cut, coloured leaders, readable on light and dark (`board-jet/rcrop-12.png`, `over-dark-diagram.png`). Still: `fan` and `engine casing` leaders run nearly parallel and cross near the engine; the `drag to turn...` hint is 12 px grey, and on dark it keeps a white halo blob. |
| 12 | Kit card small, end-on, crowded | NOT FIXED (I-130 open) | Parts are coloured and chips are now coloured (`board-visual/rcrop-18.png`), but the card is still ~120 px, end-on, the `casing` chip overlaps the `compressor` chip and its leader, and the flame/nozzle are still not visible by 60 s. |
| 13 | One orange family | FIXED | Marks and chips use their own colours. |
| 14 | Overlay vanishes at once at end | NOT FIXED (I-131, by design, owner to decide) | Same as before (`rz18.png` shows a clean page). |

### Judgements asked for
- **Pastel 3D palette natural?** No. The airliner is bubble-gum pink with mint-green wings and a lilac engine (`shots/quick-jet/over-blog-1.png`, `board-jet/rcrop-12.png`). It is clearly coloured and high-contrast on both pages and matches the label chips, but it looks like a toy, not a plane. Suggest keeping function-based hues but with realistic, deeper tones for large structural parts (white/silver or a single livery colour for the fuselage, blue/red only for the parts being explained). Colour by part name also makes `passenger seats` orange show through the body as a bright dot with no visible interior (no cutaway cue).
- **Highlight on light pages readable?** Yes. The text stays fully legible under and inside the band (`privacy` and the long paragraph highlight in `rz14.png`); the band is a pale yellow with a brighter edge. It is not "obscuring" anything. Visibility is better than before but still subtle on a white page, mainly from the edge glow.

### New problems introduced
1. 3D palette looks cartoonish (pink body), see above (MEDIUM, taste).
2. `color=black` highlight draws a dark band with a white rule that looks like a strikethrough bar over code (LOW).
3. Long cross-page arrow with a thick stroke crosses the Gateway box and the `request` flow; thick arrows now cover more page content (LOW-MEDIUM).
4. `black mark` chip covers code text; `3. the database` chip crossed by the flow (known I-129).
5. Light-page flow heads still hide the `readable text` captions (carried over from 8).
6. No console errors, no clipping at the overlay edges, no animation glitches seen in the sampled frames (only sampled every 2.5-3 s; pop-in and glide animation themselves were not frame-checked).
