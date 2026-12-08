// "Who is playing?" Nothing in the app opens until a player name is chosen, so every game and puzzle is saved under a
// name. Returns when a player is chosen. Switching player later reloads the page (see settings.js).
import { listPlayers, choosePlayer, activeSlug, legacyName, cleanName } from './store.js';

export function ensurePlayer() {
  if (activeSlug()) return Promise.resolve();
  return new Promise((resolve) => {
    document.body.classList.add('locked');
    const box = document.createElement('div');
    box.id = 'player-gate';
    const form = document.createElement('form'); form.autocomplete = 'off';
    const logo = document.createElement('div'); logo.className = 'logo'; logo.setAttribute('aria-hidden', 'true'); logo.textContent = '♞';
    const h = document.createElement('h1'); h.textContent = 'Who is playing?';
    const p = document.createElement('p'); p.textContent = 'Your name keeps your games, puzzles and progress together, saved on this device.';
    form.append(logo, h, p);
    const done = (name) => { if (!choosePlayer(name)) return false; box.remove(); document.body.classList.remove('locked'); resolve(); return true; };

    const names = listPlayers();
    if (names.length) {
      const list = document.createElement('div'); list.className = 'pg-list';
      for (const n of names) { const b = document.createElement('button'); b.type = 'button'; b.className = 'pg-name'; b.textContent = n; b.onclick = () => done(n); list.appendChild(b); }
      const or = document.createElement('p'); or.className = 'note small'; or.textContent = 'Someone new? Type a name:';
      form.append(list, or);
    }
    const input = document.createElement('input'); input.type = 'text'; input.maxLength = 30; input.placeholder = 'Your name'; input.setAttribute('aria-label', 'Your name'); input.autocomplete = 'off';
    if (!names.length) input.value = legacyName();
    const go = document.createElement('button'); go.type = 'submit'; go.className = 'primary'; go.textContent = names.length ? 'Start as a new player' : 'Start';
    const msg = document.createElement('div'); msg.className = 'msg'; msg.setAttribute('role', 'alert');
    form.append(input, go, msg);
    form.onsubmit = (e) => {
      e.preventDefault();
      if (!cleanName(input.value)) { msg.textContent = 'Please type a name first.'; input.focus(); return; }
      done(input.value);
    };
    box.appendChild(form);
    document.body.appendChild(box);
    input.focus();
  });
}
