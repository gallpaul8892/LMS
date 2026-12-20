// Works out "rounds" from a league's results and fixtures.
// A round always STARTS ON A FRIDAY and runs Friday → Thursday, so a weekend and the midweek
// games that follow it are one round, and the next round begins on the next Friday.
import { ukDate, addDays } from './util.mjs';

const dow = ymd => new Date(ymd + 'T12:00:00Z').getUTCDay(); // Sun 0 … Fri 5, Sat 6
/** The Friday that starts the round a date belongs to. */
export const roundStart = ymd => addDays(ymd, -((dow(ymd) + 2) % 7));

const shape = r => ({ id: r.id, ko: r.ko, day: ukDate(r.ko), h: r.hn, a: r.an, hs: r.hs, as: r.as });
const byKo = (a, b) => a.ko.localeCompare(b.ko) || a.id.localeCompare(b.id);

function group(matches) {
  const m = new Map();
  for (const x of matches) {
    const s = roundStart(x.day);
    if (!m.has(s)) m.set(s, []);
    m.get(s).push(x);
  }
  return m;
}
const finish = (start, matches) => {
  matches.sort(byKo);
  return { start, from: matches[0].day, to: matches.at(-1).day, matches };
};

/** Completed rounds, newest first (results only). */
export function buildRounds(results, maxRounds = 5) {
  const ms = results.filter(r => r.hs !== null && r.as !== null).map(shape);
  return [...group(ms)].sort((a, b) => b[0].localeCompare(a[0])).slice(0, maxRounds).map(([s, m]) => finish(s, m));
}

/**
 * Splits what's coming into the round in play and the next round.
 * - current: the round of the first upcoming fixture, if some of its matches are already played.
 *   Played matches carry their score (hs/as); unplayed ones have none.
 * - next: the first round after that (or that same round, if none of it is played yet).
 */
export function planAhead(results, fixtures) {
  const fx = fixtures.filter(f => f.day).map(f => ({ id: f.id, ko: f.ko, day: f.day, h: f.hn, a: f.an, hk: f.h, ak: f.a }));
  if (!fx.length) return { current: null, next: null };
  const fxBy = group(fx);
  const starts = [...fxBy.keys()].sort();
  const played = (group(results.filter(r => r.hs !== null && r.as !== null).map(shape)).get(starts[0])) || [];
  if (!played.length) return { current: null, next: finish(starts[0], fxBy.get(starts[0])) };
  const cur = finish(starts[0], [...played, ...fxBy.get(starts[0])]);
  cur.played = played.length;
  cur.total = cur.matches.length;
  return { current: cur, next: starts[1] ? finish(starts[1], fxBy.get(starts[1])) : null };
}
