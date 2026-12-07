// Track maps for the game themes. Each theme draws its own scene (a travel map, a block world, a side-scrolling
// level, a star map) and lays the six level tiles on it. Nothing here knows about puzzles: the caller gives the
// state of each level ('done' | 'cur' | 'lock') and a click handler.
const LOCK = '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path d="M7 10V7a5 5 0 0110 0v3h1a1 1 0 011 1v9a1 1 0 01-1 1H6a1 1 0 01-1-1v-9a1 1 0 011-1zm2 0h6V7a3 3 0 00-6 0z"/></svg>';
const CHECK = '<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><path d="M9 16.2L4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4z"/></svg>';
const SHIP = '<svg viewBox="0 0 24 24" width="26" height="26"><path d="M12 2l6 18-6-4-6 4z" fill="#fff" stroke="#22e1ff" stroke-width="1.5" stroke-linejoin="round"/></svg>';
const BOSS_GLYPH = { fantasy: '♜', mario: '♜', scifi: '♛' };

const div = (cls) => { const d = document.createElement('div'); d.className = cls; return d; };
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

export function makeNode(theme, i, st, isBoss, label, onClick) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'qnode ' + st + (isBoss ? ' boss' : '');
  b.setAttribute('aria-label', label);
  if (st === 'lock') { b.disabled = true; b.innerHTML = LOCK; }
  else if (isBoss && st !== 'done') b.innerHTML = `<span class="crown">${(BOSS_GLYPH[theme] || '♚') + '︎'}</span>`;
  else if (st === 'done') b.innerHTML = CHECK;
  else b.textContent = String(i + 1);
  b.onclick = onClick;
  return b;
}

// A tile in the scene, with the hero (a knight, or a ship in space) standing on the next one.
function slot(theme, node, st, style) {
  const w = div('qpos');
  Object.assign(w.style, style);
  w.appendChild(node);
  if (st === 'cur') {
    const h = document.createElement('span');
    h.className = 'qhero' + (theme === 'scifi' ? ' ship' : '');
    if (theme === 'scifi') h.innerHTML = SHIP; else h.textContent = '♞︎';
    w.appendChild(h);
  }
  return w;
}

// A smooth curve through the points (Catmull-Rom turned into cubic curves).
function smooth(pts) {
  let d = `M${pts[0][0]} ${pts[0][1]}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || p2;
    d += ` C${p1[0] + (p2[0] - p0[0]) / 6} ${p1[1] + (p2[1] - p0[1]) / 6} ${p2[0] - (p3[0] - p1[0]) / 6} ${p2[1] - (p3[1] - p1[1]) / 6} ${p2[0]} ${p2[1]}`;
  }
  return d;
}

const WINDING = [[62, 306], [205, 282], [92, 222], [212, 162], [84, 102], [190, 46]]; // x, y in a 300 x 360 scene

/* ---------- Fantasy: an inked travel map ---------- */
function fantasy(states, label, onNode) {
  const sc = div('qscene fantasy');
  const tree = (x, y, s = 1) => `<path d="M${x} ${y - 15 * s}L${x - 7 * s} ${y}H${x + 7 * s}Z M${x} ${y - 24 * s}L${x - 5 * s} ${y - 10 * s}H${x + 5 * s}Z" fill="#7d9a58" stroke="#4a3a1c" stroke-width="1.1"/><path d="M${x} ${y}v5" stroke="#4a3a1c" stroke-width="1.6"/>`;
  const mount = (x, y, w, h) => `<path d="M${x} ${y}L${x + w / 2} ${y - h}L${x + w} ${y}Z" fill="#d8c08a" stroke="#4a3a1c" stroke-width="1.3"/><path d="M${x + w / 2} ${y - h}l-5 ${h * .42}l5 -4l4 6l-4 ${h * .3}" fill="none" stroke="#4a3a1c" stroke-width="1"/><path d="M${x + w / 2 - 7} ${y - h + 11}l7 -2l7 2" fill="none" stroke="#fffaf0" stroke-width="2"/>`;
  sc.innerHTML = `<svg viewBox="0 0 300 360" aria-hidden="true">
    <defs><radialGradient id="pg" cx="50%" cy="45%" r="75%"><stop offset="0" stop-color="#f3e6c4"/><stop offset="1" stop-color="#d9c08a"/></radialGradient></defs>
    <rect width="300" height="360" fill="url(#pg)"/>
    <g opacity=".55" stroke="#4a3a1c" stroke-width=".7" fill="none"><path d="M8 8H292V352H8Z"/><path d="M13 13H287V347H13Z"/></g>
    ${mount(18, 84, 52, 44)}${mount(52, 80, 56, 52)}${mount(236, 126, 48, 38)}
    ${tree(28, 150)}${tree(40, 160, .9)}${tree(22, 168, .8)}${tree(245, 236)}${tree(258, 246, .9)}${tree(236, 250, .8)}${tree(150, 330, .9)}${tree(162, 338, .8)}
    <path d="M196 300q12-14 36-6q16 8-2 20q-24 10-38-2z" fill="#a9c5c9" stroke="#4a3a1c" stroke-width="1.2"/><path d="M206 304q10-4 18 0M210 310q8-3 14 0" stroke="#fff" stroke-width="1" fill="none" opacity=".8"/>
    <g stroke="#4a3a1c" stroke-width="1.2" fill="#c9b27a"><path d="M158 74v-18h8v-6h6v6h8v-6h6v6h8v18z"/><path d="M168 74v-8h12v8z" fill="#7a5a2c"/></g>
    <path d="${smooth(WINDING)}" fill="none" stroke="#8a1f17" stroke-width="3" stroke-linecap="round" stroke-dasharray="1 7"/>
    <g transform="translate(262 328)" stroke="#4a3a1c" fill="#efe0b0"><circle r="19" stroke-width="1.3"/><path d="M0-19L4 0L0 19L-4 0Z" fill="#8a1f17" stroke-width=".8"/><path d="M-19 0L0 4L19 0L0-4Z" stroke-width=".8"/><text y="-23" text-anchor="middle" font-family="Cinzel,serif" font-size="9" font-weight="700" fill="#4a3a1c" stroke="none">N</text></g>
    </svg>`;
  WINDING.forEach(([x, y], i) => {
    const n = makeNode('fantasy', i, states[i], i === 5, label(i), () => onNode(i));
    sc.appendChild(slot('fantasy', n, states[i], { left: (x / 3) + '%', top: (y / 3.6) + '%' }));
  });
  return sc;
}

/* ---------- Minecraft style: a block world you climb ---------- */
function minecraft(states, label, onNode) {
  const sc = div('qscene minecraft');
  const R = rng(7);
  const groups = [[0, 1, 320], [2, 4, 280], [5, 6, 240], [7, 9, 200], [10, 11, 160], [12, 14, 120]];
  let blocks = '';
  const speck = (x, y, c) => `<rect x="${x}" y="${y}" width="4" height="4" fill="${c}"/>`;
  for (const [a, b, top] of groups) {
    for (let c = a; c <= b; c++) {
      for (let y = top; y < 400; y += 20) {
        const x = c * 20, depth = (y - top) / 20;
        let base, d1, d2;
        if (depth === 0) { base = '#5ec23a'; d1 = '#3f9a26'; d2 = '#86e05f'; }
        else if (depth < 3) { base = '#8b5a2b'; d1 = '#6d4320'; d2 = '#a8733b'; }
        else { base = '#7d7d7d'; d1 = '#5f5f5f'; d2 = '#9a9a9a'; }
        blocks += `<rect x="${x}" y="${y}" width="20" height="20" fill="${base}"/>`;
        if (depth === 0) blocks += `<rect x="${x}" y="${y + 12}" width="20" height="8" fill="#8b5a2b"/>${speck(x + 3, y + 14, '#6d4320')}${speck(x + 12, y + 15, '#a8733b')}`;
        else blocks += speck(x + 2 + Math.floor(R() * 12), y + 2 + Math.floor(R() * 12), d1) + speck(x + 2 + Math.floor(R() * 12), y + 2 + Math.floor(R() * 12), d2);
        if (depth >= 3 && R() < .1) blocks += speck(x + 6, y + 6, '#55e5ff') + speck(x + 10, y + 10, '#55e5ff');
        else if (depth >= 3 && R() < .1) blocks += speck(x + 5, y + 5, '#222') + speck(x + 11, y + 11, '#222');
        blocks += `<rect x="${x}" y="${y}" width="20" height="20" fill="none" stroke="rgba(0,0,0,.18)" stroke-width="1"/>`;
      }
    }
  }
  const cloud = (x, y) => `<g fill="#fff" opacity=".95"><rect x="${x}" y="${y + 10}" width="64" height="14"/><rect x="${x + 10}" y="${y}" width="34" height="12"/></g>`;
  sc.innerHTML = `<svg viewBox="0 0 300 400" shape-rendering="crispEdges" aria-hidden="true"><rect width="300" height="400" fill="#7ec0ff"/><rect y="150" width="300" height="250" fill="#a9d6ff"/>
    <rect x="22" y="22" width="28" height="28" fill="#ffd84a"/><rect x="28" y="28" width="16" height="16" fill="#fff1a8"/>
    ${cloud(110, 36)}${cloud(30, 100)}${cloud(205, 84)}${cloud(150, 170)}${blocks}</svg>`;
  const xs = [21, 70, 120, 170, 220, 268];
  groups.forEach(([, , top], i) => {
    const n = makeNode('minecraft', i, states[i], i === 5, label(i), () => onNode(i));
    sc.appendChild(slot('minecraft', n, states[i], { left: (xs[i] / 3) + '%', top: ((top - 22) / 4) + '%' }));
  });
  return sc;
}

/* ---------- Mario style: a side-scrolling level ---------- */
function mario(states, label, onNode) {
  const sc = div('qscene mario');
  const inner = div('mscene');
  const add = (cls, style) => { const d = div(cls); Object.assign(d.style, style); inner.appendChild(d); return d; };
  add('mhill', { left: '10px', width: '170px', height: '84px' });
  add('mhill dark', { left: '330px', width: '130px', height: '62px' });
  add('mhill', { left: '520px', width: '180px', height: '92px' });
  add('mcloud', { left: '40px', top: '24px' }); add('mcloud', { left: '250px', top: '44px' }); add('mcloud', { left: '470px', top: '20px' }); add('mcloud', { left: '640px', top: '56px' });
  add('mpipe', { left: '236px', height: '46px' }); add('mpipe', { left: '448px', height: '62px' });
  [[110, 168], [130, 186], [150, 168], [350, 176], [372, 190], [394, 176], [590, 138]].forEach(([x, y]) => add('mcoin', { left: x + 'px', bottom: y + 'px' }));
  add('mflag', { left: '598px' });
  add('mground', {});
  const pos = [[70, 100], [185, 140], [300, 104], [410, 148], [520, 108]];
  pos.forEach(([x, y], i) => {
    const n = makeNode('mario', i, states[i], false, label(i), () => onNode(i));
    inner.appendChild(slot('mario', n, states[i], { left: x + 'px', bottom: y + 'px' }));
  });
  const boss = makeNode('mario', 5, states[5], true, label(5), () => onNode(5));
  inner.appendChild(slot('mario', boss, states[5], { left: '668px', bottom: '44px' }));
  sc.appendChild(inner);
  const hint = div('mhint'); hint.textContent = 'Swipe sideways →';
  sc.appendChild(hint);
  requestAnimationFrame(() => { const cur = inner.querySelector('.qnode.cur'); const w = cur && cur.parentElement; if (w && sc.clientWidth) sc.scrollLeft = Math.max(0, w.offsetLeft - sc.clientWidth / 2); });
  return sc;
}

/* ---------- Sci-fi: a star map ---------- */
function scifi(states, label, onNode) {
  const sc = div('qscene scifi');
  const R = rng(11);
  let stars = '';
  for (let i = 0; i < 70; i++) stars += `<circle cx="${(R() * 300).toFixed(1)}" cy="${(R() * 360).toFixed(1)}" r="${(0.4 + R() * 1.1).toFixed(2)}" fill="#fff" opacity="${(0.3 + R() * 0.7).toFixed(2)}"/>`;
  sc.innerHTML = `<svg viewBox="0 0 300 360" aria-hidden="true"><defs>
    <radialGradient id="pl1" cx="35%" cy="30%" r="80%"><stop offset="0" stop-color="#7fe7ff"/><stop offset=".6" stop-color="#2a6fb0"/><stop offset="1" stop-color="#0a1f4a"/></radialGradient>
    <radialGradient id="pl2" cx="35%" cy="30%" r="80%"><stop offset="0" stop-color="#ffb37a"/><stop offset=".6" stop-color="#b8472a"/><stop offset="1" stop-color="#40140c"/></radialGradient>
    <radialGradient id="pl3" cx="35%" cy="30%" r="80%"><stop offset="0" stop-color="#d9b8ff"/><stop offset=".6" stop-color="#6a3fc0"/><stop offset="1" stop-color="#1c0f4a"/></radialGradient>
    <radialGradient id="neb1"><stop offset="0" stop-color="#8b3dff" stop-opacity=".45"/><stop offset="1" stop-color="#8b3dff" stop-opacity="0"/></radialGradient>
    <radialGradient id="neb2"><stop offset="0" stop-color="#22e1ff" stop-opacity=".3"/><stop offset="1" stop-color="#22e1ff" stop-opacity="0"/></radialGradient></defs>
    <rect width="300" height="360" fill="#04070f"/><circle cx="70" cy="90" r="120" fill="url(#neb1)"/><circle cx="250" cy="280" r="130" fill="url(#neb2)"/>${stars}
    <circle cx="252" cy="236" r="40" fill="url(#pl1)"/><ellipse cx="252" cy="236" rx="58" ry="11" fill="none" stroke="#7fe7ff" stroke-opacity=".55" stroke-width="2" transform="rotate(-18 252 236)"/>
    <circle cx="36" cy="160" r="22" fill="url(#pl2)"/><circle cx="268" cy="44" r="12" fill="url(#pl3)"/><circle cx="150" cy="330" r="6" fill="url(#pl3)"/>
    <g fill="#8aa2b8" opacity=".7"><circle cx="140" cy="168" r="2.2"/><circle cx="150" cy="176" r="1.6"/><circle cx="158" cy="166" r="2"/><circle cx="146" cy="182" r="1.3"/><circle cx="164" cy="178" r="1.5"/></g>
    <path d="${smooth(WINDING)}" fill="none" stroke="#22e1ff" stroke-width="2" stroke-dasharray="3 7" stroke-linecap="round" opacity=".9"/>
    <circle cx="190" cy="46" r="34" fill="none" stroke="#8b3dff" stroke-opacity=".5" stroke-width="1.5" stroke-dasharray="2 5"/></svg>`;
  WINDING.forEach(([x, y], i) => {
    const n = makeNode('scifi', i, states[i], i === 5, label(i), () => onNode(i));
    sc.appendChild(slot('scifi', n, states[i], { left: (x / 3) + '%', top: (y / 3.6) + '%' }));
  });
  return sc;
}

const SCENES = { fantasy, minecraft, mario, scifi };
export const hasMap = (theme) => theme in SCENES;
// states: ['done' | 'cur' | 'lock' x 6]; label(i) names a tile for screen readers; onNode(i) opens that level.
export const sceneFor = (theme, states, label, onNode) => SCENES[theme](states, label, onNode);
