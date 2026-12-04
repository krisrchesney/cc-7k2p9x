// Spaced repetition for openings (a simple Leitner scheme).
// A clean run (finished, no slips, no hints) moves an opening up a box, so it comes back later.
// A finished run with slips or hints stays in its box, and an unfinished run drops back to box 0.
export const INTERVAL_DAYS = [0, 1, 3, 7, 14, 30];
const DAY = 86400000;

const key = (r) => `${r.opening}|${String(r.color).toLowerCase()}`;
export const keyFor = (name, color) => `${name}|${color === 'w' ? 'white' : color === 'b' ? 'black' : color}`;

// records: saved drill records. Returns Map key -> { box, last, due, runs, clean }.
export function schedule(records) {
  const by = new Map();
  const sorted = [...records].filter((r) => r && r.opening && (r.endedAt || r.startedAt))
    .sort((a, b) => Date.parse(a.endedAt || a.startedAt) - Date.parse(b.endedAt || b.startedAt));
  for (const r of sorted) {
    const k = key(r);
    const s = by.get(k) || { box: 0, last: 0, due: 0, runs: 0, clean: 0 };
    // choosing a different book move than the line you set out to learn is not a clean run of that line
    const clean = r.completed && !r.slips && !r.hints && !r.studentDeviations;
    if (clean) { s.box = Math.min(s.box + 1, INTERVAL_DAYS.length - 1); s.clean++; }
    else if (!r.completed) s.box = 0;
    // a finished run with slips or hints keeps its box
    s.runs++;
    s.last = Date.parse(r.endedAt || r.startedAt);
    s.due = s.last + INTERVAL_DAYS[s.box] * DAY;
    by.set(k, s);
  }
  return by;
}

// 'new' (never practised), 'due' (time to review), or 'later' with a text like "in 3 days".
export function status(s, now = Date.now()) {
  if (!s) return { state: 'new', text: 'Not practised yet' };
  if (s.due <= now) return { state: 'due', text: 'Due now' };
  const days = Math.ceil((s.due - now) / DAY);
  return { state: 'later', text: days <= 1 ? 'Due tomorrow' : `Due in ${days} days` };
}
