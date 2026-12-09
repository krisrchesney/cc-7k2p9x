// Offline support. On the first visit every file the app needs is saved, so after that it opens and plays with no
// internet (installed to the home screen or just reopened in the browser). While online it stays network first, so
// updates show up; if the network is slow or gone it uses the saved copy.
// When you add or rename a file, add it to FILES and change CACHE (tools/check_precache.py checks the list).
const CACHE = 'chess-coach-v37';
const FILES = [
  './', 'index.html', 'style.css', 'gate.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png',
  'alternatives.js', 'app.js', 'ask.js', 'board.js', 'book.js', 'calm.js', 'coach.js', 'drill.js', 'engine.js', 'explain.js',
  'feedback.js', 'gamelog.js', 'notation.js', 'openings.js', 'patterns.js', 'play.js', 'profile.js', 'progress.js',
  'repertoire.js', 'srs.js', 'lessonboard.js', 'trainlog.js', 'traps.js', 'finish.js', 'midgame.js', 'puzzles.js', 'subtabs.js', 'quest.js', 'tracks.js', 'themes.js', 'strategy.js', 'store.js', 'player.js', 'boot.js', 'pexplain.js', 'settings.js', 'maps.js', 'fx.js',
  'vendor/chess.js', 'vendor/stockfish-19-lite-single.js', 'vendor/stockfish-19-lite-single.wasm',
  'data/traps.json', 'data/finish.json', 'data/midgame.json', 'data/puzzles.json', 'data/tracks.json', 'data/strategy.json', 'data/a.txt', 'data/b.txt', 'data/c.txt', 'data/d.txt', 'data/e.txt',
  'data/openings-human/b0.json', 'data/openings-human/b1.json', 'data/openings-human/b2.json', 'data/openings-human/b3.json',
  'data/openings-human/b4.json', 'data/openings-human/b5.json', 'data/openings-human/b6.json', 'data/openings-human/b7.json',
];
const SLOW_MS = 4000; // with a saved copy, stop waiting for a slow network after this long

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => Promise.all(FILES.map((f) => c.add(new Request(f, { cache: 'reload' })).catch(() => { /* one miss must not stop the rest */ }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const saved = await caches.match(req, { ignoreSearch: true });
    const network = fetch(req).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
      return res;
    });
    try {
      if (!saved) return await network;
      return await Promise.race([network, new Promise((_, no) => setTimeout(no, SLOW_MS))]);
    } catch {
      if (saved) return saved;
      if (req.mode === 'navigate') return (await caches.match('index.html')) || Response.error();
      return Response.error();
    }
  })());
});
