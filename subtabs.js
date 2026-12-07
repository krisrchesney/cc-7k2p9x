// Splits a long tab into short parts: a bar of buttons shows one part (a [data-panel]) at a time.
export function initSubtabs(root) {
  const bar = root.querySelector('.subtabs');
  if (!bar) return;
  const buttons = [...bar.querySelectorAll('button')];
  const panels = [...root.querySelectorAll('[data-panel]')];
  const show = (name) => {
    buttons.forEach((b) => { const on = b.dataset.sub === name; b.setAttribute('aria-selected', on ? 'true' : 'false'); b.classList.toggle('on', on); });
    panels.forEach((p) => { p.hidden = p.dataset.panel !== name; });
    window.dispatchEvent(new Event('resize')); // boards in a panel that was hidden need to re-fit
  };
  buttons.forEach((b) => { b.type = 'button'; b.onclick = () => show(b.dataset.sub); });
  show(buttons[0].dataset.sub);
}
