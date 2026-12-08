// Sound and small effects that make the lesson boards feel like a game. Sounds are synthesized (no files), start
// only after the first tap, and can be turned off from the bar at the top of Midgame and Finish.
const KEY = 'chesscoach.sound';
let on = true;
try { on = localStorage.getItem(KEY) !== '0'; } catch { /* default on */ }
let ctx = null;

function ac() {
  if (!ctx) { const C = window.AudioContext || window.webkitAudioContext; if (!C) return null; try { ctx = new C(); } catch { return null; } }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}
if (typeof document !== 'undefined') document.addEventListener('pointerdown', () => { if (on) ac(); }, { once: true, capture: true });

function tone(freq, t0, dur, type = 'sine', vol = 0.12, slideTo = 0) {
  const c = ac(); if (!c || !on) return;
  const o = c.createOscillator(), g = c.createGain(), t = c.currentTime + t0;
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(c.destination); o.start(t); o.stop(t + dur + 0.03);
}
function thud(t0, dur, vol) {
  const c = ac(); if (!c || !on) return;
  const len = Math.floor(c.sampleRate * dur), buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 2;
  const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
  f.type = 'lowpass'; f.frequency.value = 900; g.gain.value = vol; s.buffer = buf;
  s.connect(f); f.connect(g); g.connect(c.destination); s.start(c.currentTime + t0);
}

export const soundOn = () => on;
export function setSound(v) { on = !!v; try { localStorage.setItem(KEY, on ? '1' : '0'); } catch { /* optional */ } if (on) ac(); }

export const sfx = {
  move() { tone(540, 0, 0.07, 'triangle', 0.13, 380); },
  capture() { thud(0, 0.14, 0.5); tone(200, 0, 0.12, 'square', 0.08, 90); },
  check() { tone(880, 0, 0.09, 'sine', 0.14); tone(1175, 0.1, 0.14, 'sine', 0.14); },
  mate() { tone(220, 0, 0.5, 'sawtooth', 0.09, 110); tone(330, 0.02, 0.5, 'triangle', 0.09, 165); thud(0, 0.25, 0.5); },
  good() { tone(660, 0, 0.1, 'triangle', 0.13); tone(880, 0.1, 0.1, 'triangle', 0.13); tone(1320, 0.2, 0.22, 'triangle', 0.13); },
  bad() { tone(220, 0, 0.2, 'sawtooth', 0.08, 120); },
  win() { [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.09, 0.2, 'triangle', 0.13)); },
};

// A short burst of confetti from the middle of an element.
export function confetti(host) {
  if (!host || !host.animate || (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches)) return;
  const colors = ['#f2b84b', '#4cc2ae', '#ef7466', '#7aa7ff', '#ffffff', '#c78bff'];
  const box = document.createElement('div');
  box.className = 'confetti';
  host.appendChild(box);
  for (let i = 0; i < 70; i++) {
    const p = document.createElement('i');
    p.style.background = colors[i % colors.length];
    box.appendChild(p);
    const ang = Math.random() * Math.PI * 2, dist = 90 + Math.random() * 190;
    p.animate([
      { transform: 'translate(0, 0) rotate(0deg)', opacity: 1 },
      { transform: `translate(${Math.cos(ang) * dist}px, ${Math.sin(ang) * dist + 60}px) rotate(${Math.random() * 720 - 360}deg)`, opacity: 0 },
    ], { duration: 900 + Math.random() * 500, easing: 'cubic-bezier(.2,.8,.4,1)', fill: 'forwards' });
  }
  setTimeout(() => box.remove(), 1600);
}

// The big one, for winning a game, clearing a track or earning a badge: cannons from both lower corners and a shower
// from the top of the whole screen, for about five seconds.
export function celebrate() {
  if (typeof document === 'undefined' || !document.body.animate || (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches)) return;
  const colors = ['#f2b84b', '#4cc2ae', '#ef7466', '#7aa7ff', '#ffffff', '#c78bff', '#7bd96b', '#ff8fd0'];
  const layer = document.createElement('div');
  layer.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2000;overflow:hidden';
  document.body.appendChild(layer);
  const W = window.innerWidth, H = window.innerHeight;
  const piece = (x, y, kf, dur, delay) => {
    const p = document.createElement('i');
    const w = 6 + Math.random() * 8;
    p.style.cssText = `position:absolute;left:${x}px;top:${y}px;width:${w}px;height:${w * (1 + Math.random())}px;background:${colors[Math.floor(Math.random() * colors.length)]};border-radius:${Math.random() < .3 ? '50%' : '2px'}`;
    layer.appendChild(p);
    p.animate(kf, { duration: dur, delay, easing: 'cubic-bezier(.15,.7,.4,1)', fill: 'both' });
  };
  for (const side of [0, 1]) {
    for (let i = 0; i < 70; i++) {
      const ang = (side ? Math.PI - 0.35 - Math.random() * 0.9 : 0.35 + Math.random() * 0.9) * -1;
      const v = H * (0.5 + Math.random() * 0.55);
      const dx = Math.cos(ang) * v, dy = Math.sin(ang) * v;
      piece(side ? W - 10 : 10, H - 10, [
        { transform: 'translate(0,0) rotate(0deg)', opacity: 1 },
        { transform: `translate(${dx}px,${dy}px) rotate(${Math.random() * 540}deg)`, opacity: 1, offset: .45 },
        { transform: `translate(${dx * 1.15}px,${dy + H * 0.9}px) rotate(${Math.random() * 1080 - 360}deg)`, opacity: 0 },
      ], 2200 + Math.random() * 1500, Math.random() * 400);
    }
  }
  for (let i = 0; i < 90; i++) {
    const x = Math.random() * W, drift = Math.random() * 120 - 60;
    piece(x, -20, [
      { transform: 'translate(0,0) rotate(0deg)', opacity: 1 },
      { transform: `translate(${drift}px,${H + 40}px) rotate(${Math.random() * 900 - 450}deg)`, opacity: 1 },
    ], 2400 + Math.random() * 1800, 300 + Math.random() * 1500);
  }
  setTimeout(() => layer.remove(), 5400);
}
