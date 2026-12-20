// UPDATE RUN (twice a day from GitHub Actions)
// 1. Pull results since the last stored one for each league (or `historyMonths` for a new league), plus
//    upcoming fixtures for the next `fixtureDaysAhead` days.
// 2. Drop results older than `keepDays`.
// 3. Attach the tuned model's pick to every upcoming fixture.
// 4. Write data/latest.json: the last `shipDays` of results and the upcoming fixtures per league.
//    Rounds are worked out in the browser (rounds.js) so each visitor can choose their own round days.
import { pathToFileURL } from 'node:url';
import { fetchLeague, asResult } from './lib/bbc.mjs';
import { setConfig, buildContext, predict } from './lib/model.mjs';
import { config, today, addDays, addMonths, ukDate, readJSON, writeJSON, loadResults, saveResults, mergeResults, log } from './lib/util.mjs';

// Tuned-model pick for every unplayed fixture.
// p = { pick: 'H'|'A'|'D', gap, pts: [home, away], bank?: true } (bank = strong favourite: win-or-draw ~85% in backtest)
function addPredictions(leagues, resultsByLeague) {
  setConfig(config);
  const ctx = buildContext(resultsByLeague);
  for (const l of leagues) {
    for (const m of l.fresh || []) {
      if (!m.h || !m.a) continue;
      const pr = predict(ctx, { id: m.id, lg: l.key, ko: m.ko, day: m.day, h: m.h, a: m.a, hn: m.hn, an: m.an });
      const t = pr.tuned;
      m.p = { pick: t.pick, gap: t.margin, pts: t.pts, ...(pr.banker ? { bank: true } : {}) };
    }
  }
}

export async function runUpdate({ skipFetch = false } = {}) {
  const T = today();
  const leagues = [];
  const resultsByLeague = {};
  const failed = [];
  const prev = Object.fromEntries((readJSON('latest.json', { leagues: [] }).leagues).map(l => [l.key, l]));
  const windowEnd = addDays(T, config.fixtureDaysAhead);
  let newResults = 0;

  for (const lg of config.leagues) {
    let results = loadResults(lg.key);
    let fresh = null; // stays null if the fetch fails or is skipped → previous fixtures are kept
    if (!skipFetch) {
      let from;
      if (!results.length) {
        from = addMonths(T, -config.historyMonths);
        log(`${lg.name}: new league — backfilling ${config.historyMonths} months`);
      } else {
        // a week before the newest stored result catches late corrections
        from = addDays(ukDate(results.at(-1).ko), -7);
        if (from < addDays(T, -60)) from = addDays(T, -60);
      }
      try {
        const matches = await fetchLeague(lg, from, windowEnd);
        const added = mergeResults(results, matches.filter(m => m.kind === 'result').map(asResult));
        newResults += added;
        fresh = matches.filter(m => m.kind === 'fixture' && m.day >= T).sort((a, b) => a.ko.localeCompare(b.ko) || a.id.localeCompare(b.id));
        log(`${lg.name}: ${from} → ${windowEnd}, +${added} new results, ${fresh.length} upcoming fixtures`);
      } catch (e) {
        failed.push(lg.key);
        log(`${lg.name}: fetch failed (${e.message}) — keeping stored results and fixtures`);
      }
    }
    results = results.filter(r => ukDate(r.ko) >= addDays(T, -config.keepDays));
    saveResults(lg.key, results);
    resultsByLeague[lg.key] = results;
    leagues.push({ key: lg.key, name: lg.name, country: lg.country, results, fresh });
  }

  addPredictions(leagues, resultsByLeague);

  const shipFrom = addDays(T, -config.shipDays);
  const out = leagues.map(l => ({
    key: l.key, name: l.name, country: l.country,
    results: l.results.filter(r => ukDate(r.ko) >= shipFrom).map(r => ({ id: r.id, ko: r.ko, h: r.hn, a: r.an, hs: r.hs, as: r.as })),
    fixtures: l.fresh
      ? l.fresh.map(f => ({ id: f.id, ko: f.ko, h: f.hn, a: f.an, ...(f.p ? { p: f.p } : {}) }))
      : (prev[l.key]?.fixtures ?? []).filter(f => ukDate(f.ko) >= T),
  }));
  writeJSON('latest.json', { generatedAt: new Date().toISOString(), today: T, failed, leagues: out });
  log(`\nRun ${T}: ${newResults} new results, ${failed.length} league(s) failed.`);
  return { newResults, failed };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  runUpdate({ skipFetch: process.argv.includes('--offline') }).catch(e => { console.error(e); process.exit(1); });
}
