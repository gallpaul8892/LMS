// Works out "rounds" of fixtures from a league's stored results.
// A round = a run of consecutive match days (Fri–Sat–Sun–Mon), so a weekend is one round and a
// midweek set is another. A cluster smaller than half a round (e.g. one rearranged game) is
// attached to the next round if that starts within a week, otherwise it is left out. If the newest
// cluster is small and from the last few days it stands alone, flagged `partial` (round in
// progress); if it is small and older it is attached to the round before.
import { ukDate, addDays } from './util.mjs';

const shape = r => ({ id: r.id, ko: r.ko, day: ukDate(r.ko), h: r.hn, a: r.an, hs: r.hs, as: r.as });

export function buildRounds(results, today, maxRounds = 5) {
  const ms = results.filter(r => r.hs !== null && r.as !== null).map(shape).sort((a, b) => a.ko.localeCompare(b.ko) || a.id.localeCompare(b.id));
  if (!ms.length) return [];

  // half a round = teams / 4 matches (a full round is teams / 2)
  const latest = ms.at(-1).day;
  const teams = new Set();
  for (const r of results) if (ukDate(r.ko) >= addDays(latest, -45)) { teams.add(r.h); teams.add(r.a); }
  const minSize = Math.max(1, Math.floor(teams.size / 4));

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
      if (c.at(-1).day >= addDays(today, -3) || !rounds.length) rounds.push(finish(c, c.at(-1).day >= addDays(today, -3)));
      else { const prev = rounds.pop(); rounds.push(finish([...prev.matches, ...c], false)); }
      return;
    }
    rounds.push(finish(matches, false));
  });
  return rounds.reverse().slice(0, maxRounds);
}

function finish(matches, partial) {
  return { from: matches[0].day, to: matches.at(-1).day, partial, matches };
}
