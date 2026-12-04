// The small menu that opens when the user taps one thing on the board during a lesson (I-74):
//   ↺ Show me again   → its steps replay slower with a close-up (no AI call)
//   ? Explain this    → a short, simpler explanation of just that part (one small AI call)
// The lesson pauses while the menu is open; app.js resumes it on a pick, Esc or a tap elsewhere.

const CSS = `
#part-menu { position: fixed; z-index: 40; display: none; gap: 6px; padding: 8px; border-radius: 12px;
  background: #fffdf6; border: 1.5px solid #1f2328; box-shadow: 0 6px 18px rgba(0,0,0,.18);
  font: 16px "Patrick Hand", system-ui, sans-serif; color: #1f2328; flex-direction: column; min-width: 170px; }
#part-menu.open { display: flex; }
#part-menu .pm-what { font-size: 14px; color: #57606a; padding: 0 4px 2px; max-width: 220px;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
#part-menu button { font: inherit; text-align: left; padding: 6px 10px; border-radius: 8px; cursor: pointer;
  border: 1px solid #d0d7de; background: #fff; color: inherit; }
#part-menu button:hover, #part-menu button:focus-visible { background: #fff3bf; border-color: #bf8700; outline: none; }
`;

export function createPartMenu({ onPick }) {
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.appendChild(style);
  const el = document.createElement('div');
  el.id = 'part-menu';
  el.setAttribute('role', 'menu');
  el.innerHTML = '<div class="pm-what"></div>'
    + '<button type="button" data-kind="again" role="menuitem">↺ Show me again, slowly</button>'
    + '<button type="button" data-kind="explain" role="menuitem">? Explain this part</button>';
  document.body.appendChild(el);
  const what = el.querySelector('.pm-what');
  let target = null;

  el.addEventListener('pointerdown', (e) => e.stopPropagation());
  el.addEventListener('click', (e) => {
    const kind = e.target?.closest?.('button')?.dataset.kind;
    if (!kind || !target) return;
    const t = target;
    close();
    onPick(kind, t);
  });

  function open(thing, x, y, label) {
    target = thing;
    what.textContent = label ? `“${label}”` : '';
    el.classList.add('open');
    // Beside the tap, kept on screen.
    const r = el.getBoundingClientRect();
    el.style.left = `${Math.max(8, Math.min(innerWidth - r.width - 8, x + 14))}px`;
    el.style.top = `${Math.max(8, Math.min(innerHeight - r.height - 8, y - r.height / 2))}px`;
    el.querySelector('button')?.focus({ preventScroll: true });
  }
  function close() { target = null; el.classList.remove('open'); }
  const isOpen = () => el.classList.contains('open');
  function contains(x, y) {
    if (!isOpen()) return false;
    const r = el.getBoundingClientRect();
    return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
  }
  function rects() {
    if (!isOpen()) return [];
    const r = el.getBoundingClientRect();
    return [{ x: r.left - 6, y: r.top - 6, width: r.width + 12, height: r.height + 12 }];
  }
  return { open, close, isOpen, contains, rects };
}
