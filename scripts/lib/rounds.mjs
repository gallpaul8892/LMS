// Works out "rounds" of fixtures from a league's stored results.
// A round = a run of consecutive match days (Fri–Sat–Sun–Mon), so a weekend is one round and a
// midweek set is another. A cluster smaller than half a round (e.g. one rearranged game) is
// attached to the next round if that starts within a week, otherwise it is left out. If the newest
// cluster is small and from the last few days it stands alone; if it is small and older it is
// attached to the round before. (A round that is part-played is handled by planAhead below.)
import { ukDate, addDays } from './util.mjs';

const shape = r => ({ id: r.id, ko: r.ko, day: ukDate(r.ko), h: r.hn, a: r.an, hs: r.hs, as: r.as });

/** Half a round = teams / 4 matches (a full round is teams / 2). Teams counted from the newest 45 days of results. */
export function halfRound(results) {
  if (!results.length) return 1;
  const latest = results.map(r => ukDate(r.ko)).sort().at(-1);
  const teams = new Set();
  for (const r of results) if (ukDate(r.ko) >= addDays(latest, -45)) { teams.add(r.h); teams.add(r.a); }
  return Math.max(1, Math.floor(teams.size / 4));
}

/** The next round: upcoming fixtures from the first match day, joined to following days (consecutive, or within a week if the round is still small). */
export function nextRound(fixtures, minSize) {
  const fx = fixtures.map(f => ({ id: f.id, ko: f.ko, day: f.day, h: f.hn, a: f.an })).sort((a, b) => a.ko.localeCompare(b.ko) || a.id.localeCompare(b.id));
  if (!fx.length) return null;
  const out = [];
  for (const f of fx) {
    const gap = out.length && f.day > addDays(out.at(-1).day, 1);
    if (gap && (out.length >= minSize || f.day > addDays(out.at(-1).day, 7))) break;
    out.push(f);
  }
  return { from: out[0].day, to: out.at(-1).day, matches: out };
}

export function buildRounds(results, today, maxRounds = 5) {
  const ms = results.filter(r => r.hs !== null && r.as !== null).map(shape).sort((a, b) => a.ko.localeCompare(b.ko) || a.id.localeCompare(b.id));
  if (!ms.length) return [];

  const minSize = halfRound(results);

  // clusters of consecutive match days
  const clusters = [];
  for (const m of ms) {
    const c = clusters.at(-1);
    if (c && m.day <= addDays(c.at(-1).day, 1)) c.push(m); else clusters.push([m]);
  }

  const rounds = [];
  let pending = [];
  clusters.forEach((c, i) => {
    const last = i === clusters.length - 1;
    if (c.length < minSize && !last) { pending.push(...c); return; }
    let matches = c;
    if (pending.length) {
      const near = pending.filter(m => m.day >= addDays(c[0].day, -7));
      matches = [...near, ...c];
      pending = [];
    }
    if (c.length < minSize && last) {
      // newest cluster is small
      if (c.at(-1).day >= addDays(today, -3) || !rounds.length) rounds.push(finish(c));
      else { const prev = rounds.pop(); rounds.push(finish([...prev.matches, ...c])); }
      return;
    }
    rounds.push(finish(matches));
  });
  return rounds.reverse().slice(0, maxRounds);
}

function finish(matches) {
  return { from: matches[0].day, to: matches.at(-1).day, matches };
}

/**
 * Splits what's coming into the round in play and the next round.
 * - current: a round with some matches already played and some still to come. Played matches carry
 *   their score (hs/as); unplayed ones have none. null if no round is part-played.
 * - next: the first round after that (or the first round, if nothing is in play).
 */
export function planAhead(results, fixtures, minSize) {
  const fx = fixtures.filter(f => f.day);
  if (!fx.length) return { current: null, next: null };
  const first = fx.map(f => f.day).sort()[0];

  // results connected to the first fixture day by consecutive match days
  const rs = results.filter(r => r.hs !== null && r.as !== null).map(shape);
  const days = [...new Set(rs.map(r => r.day))].sort().reverse();
  const keep = new Set();
  let cursor = first;
  for (const d of days) {
    if (d >= first) keep.add(d);
    else if (d >= addDays(cursor, -1)) { keep.add(d); cursor = d; }
    else break;
  }
  const played = rs.filter(r => keep.has(r.day));
  if (!played.length) return { current: null, next: nextRound(fx, minSize) };

  const rest = nextRound(fx, Math.max(0, minSize - played.length)); // fixtures that belong to this round
  const ids = new Set(rest.matches.map(m => m.id));
  const matches = [...played, ...rest.matches].sort((a, b) => a.ko.localeCompare(b.ko) || a.id.localeCompare(b.id));
  const current = { from: matches[0].day, to: matches.at(-1).day, played: played.length, total: matches.length, matches };
  return { current, next: nextRound(fx.filter(f => !ids.has(f.id)), minSize) };
}
