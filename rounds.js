// Groups matches into rounds. Runs in the browser, so each visitor's own round setting is used.
// A round is a window of days: it starts on `start` and ends on `end` (day numbers, Sunday = 0 … Saturday = 6;
// default Friday to Monday). Matches on days outside the window (e.g. Tuesday to Thursday) join the NEXT round.
const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit' });
export const ukDay = iso => fmt.format(new Date(iso));
const addDays = (ymd, n) => { const d = new Date(ymd + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const dow = ymd => new Date(ymd + 'T12:00:00Z').getUTCDay();

export const DEFAULT_ROUND = { start: 5, end: 1 };
export const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** The date a round starts on, for a match played on `day`. */
export function roundKey(day, { start, end }) {
  const len = ((end - start + 7) % 7) + 1;      // days in the window
  const off = (dow(day) - start + 7) % 7;        // days since the window opened
  return off < len ? addDays(day, -off) : addDays(day, 7 - off); // outside the window → next round
}

const byKo = (a, b) => a.ko.localeCompare(b.ko) || a.id.localeCompare(b.id);
const tag = m => ({ ...m, day: ukDay(m.ko) });
function group(matches, round) {
  const g = new Map();
  for (const m of matches) {
    const k = roundKey(m.day, round);
    if (!g.has(k)) g.set(k, []);
    g.get(k).push(m);
  }
  return g;
}
const finish = (start, matches) => {
  matches = [...matches].sort(byKo);
  return { start, from: matches[0].day, to: matches.at(-1).day, matches };
};

/**
 * results: [{id, ko, h, a, hs, as}], fixtures: [{id, ko, h, a, ...}] (anything extra, like a prediction, is kept).
 * Returns
 *  - rounds:  completed rounds, newest first (results only)
 *  - current: the round of the first upcoming fixture, if some of its matches are already played
 *             (played ones carry hs/as, unplayed ones don't); else null
 *  - next:    the first round after that, or that same round if none of it is played yet
 */
export function computeRounds(results, fixtures, round = DEFAULT_ROUND, maxRounds = 6) {
  const rBy = group(results.filter(r => r.hs != null && r.as != null).map(tag), round);
  const fBy = group(fixtures.map(tag), round);
  const fKeys = [...fBy.keys()].sort();
  let current = null, next = null;
  if (fKeys.length) {
    const played = rBy.get(fKeys[0]) || [];
    if (played.length) {
      current = finish(fKeys[0], [...played, ...fBy.get(fKeys[0])]);
      current.played = played.length;
      current.total = current.matches.length;
      next = fKeys[1] ? finish(fKeys[1], fBy.get(fKeys[1])) : null;
    } else next = finish(fKeys[0], fBy.get(fKeys[0]));
  }
  const rounds = [...rBy].filter(([k]) => k !== current?.start).sort((a, b) => b[0].localeCompare(a[0])).slice(0, maxRounds).map(([k, m]) => finish(k, m));
  return { rounds, current, next };
}
