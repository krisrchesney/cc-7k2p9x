// A simple family code screen. This is a courtesy lock, not real security: the page is static, so the check
// runs in the browser and anyone who reads this file can work around it. It keeps casual visitors out and
// asks each device for the code only once. The code itself is not stored here, only a salted hash of it.
(function () {
  const HASH = 1515447415598892;
  const KEY = 'chesscoach.unlock';
  // No code needed while developing on this computer, unless the address ends in ?gate to try the code screen.
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname) && !/[?&]gate\b/.test(location.search);

  // cyrb53: a small, fast, non-cryptographic hash (no secure context needed, so it works over plain http too).
  function hash(str) {
    let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
    for (let i = 0; i < str.length; i++) {
      const c = str.charCodeAt(i);
      h1 = Math.imul(h1 ^ c, 2654435761);
      h2 = Math.imul(h2 ^ c, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return 4294967296 * (2097151 & h2) + (h1 >>> 0);
  }
  const check = (code) => hash('cc1:' + String(code).trim().toLowerCase()) === HASH;

  function start() {
    document.body.classList.remove('locked');
    const s = document.createElement('script');
    s.type = 'module';
    s.src = 'boot.js'; // asks who is playing, then loads app.js
    document.body.appendChild(s);
  }

  let remembered = false;
  try { remembered = Number(localStorage.getItem(KEY)) === HASH; } catch { /* storage blocked: ask every visit */ }
  if (local || remembered) { start(); return; }

  document.body.classList.add('locked');
  const box = document.createElement('div');
  box.id = 'gate';
  box.innerHTML = '<form id="gate-form" autocomplete="off"><div class="logo" aria-hidden="true">♞</div><h1>Chess Coach</h1>'
    + '<p>Enter the family code to open the app.</p>'
    + '<input id="gate-code" type="text" autocapitalize="none" autocorrect="off" spellcheck="false" aria-label="Family code" placeholder="Code">'
    + '<button class="primary" type="submit">Open</button><div id="gate-msg" class="msg" role="alert"></div>'
    + '<p class="note small">You only need to type this once on each device.</p></form>';
  document.body.appendChild(box);
  const input = box.querySelector('#gate-code');
  input.focus();
  box.querySelector('#gate-form').onsubmit = (e) => {
    e.preventDefault();
    if (!check(input.value)) { box.querySelector('#gate-msg').textContent = 'That code is not right. Try again.'; input.select(); return; }
    try { localStorage.setItem(KEY, String(HASH)); } catch { /* ignore */ }
    box.remove();
    start();
  };
})();
