// Keeps the area under the board calm: of the detail panels (warning, coach card, hint, explanation, better moves,
// recap) only the most recently updated one is shown. The explanation and "better moves" belong together, so they
// count as one. Nothing is removed; a panel comes back as soon as it is updated again.
const GROUPS = [['nudge'], ['coach-card'], ['play-hint'], ['play-explain', 'better'], ['recap']];

export function initCalm() {
  const stamp = new Map(); // group index -> time of the latest change
  const els = GROUPS.map((g) => g.map((id) => document.getElementById(id)));
  const filled = (el) => el && !el.hidden && el.textContent.trim() !== '';
  const refresh = () => {
    let top = -1, topT = -1;
    els.forEach((g, i) => { if (g.some(filled) && (stamp.get(i) || 0) >= topT) { top = i; topT = stamp.get(i) || 0; } });
    els.forEach((g, i) => g.forEach((el) => el && el.classList.toggle('calm-hide', i !== top)));
  };
  els.forEach((g, i) => g.forEach((el) => {
    if (!el) return;
    new MutationObserver(() => { if (filled(el)) stamp.set(i, performance.now()); refresh(); })
      .observe(el, { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ['hidden'] });
  }));
  // The "..." menu closes when you tap elsewhere.
  document.addEventListener('click', (e) => { const m = document.getElementById('more-menu'); if (m && m.open && !m.contains(e.target)) m.open = false; });
  refresh();
}
