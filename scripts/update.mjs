// UPDATE RUN (twice a day from GitHub Actions)
// 1. Pull results since the last stored one for each league (or 3 months for a new league).
// 2. Drop results older than `keepDays`.
// 3. Pull upcoming fixtures (next `fixtureDaysAhead` days) and work out the next round.
// 4. Work out the latest rounds per league and write data/latest.json for the site.
import { pathToFileURL } from 'node:url';
import { fetchLeague, asResult } from './lib/bbc.mjs';
import { buildRounds, planAhead } from './lib/rounds.mjs';
import { setConfig, buildContext, predict } from './lib/model.mjs';
import { config, today, addDays, addMonths, ukDate, readJSON, writeJSON, loadResults, saveResults, mergeResults, log } from './lib/util.mjs';

// Tuned-model pick for every unplayed match in the round in play and the next round.
// p = { pick: 'H'|'A'|'D', gap, pts: [home, away], bank?: true } (bank = strong favourite: win-or-draw ~85% in backtest)
function addPredictions(leagues, resultsByLeague) {
  setConfig(config);
  const ctx = buildContext(resultsByLeague);
  for (const l of leagues) {
    const slug = new Map();
    for (const r of resultsByLeague[l.key] || []) { slug.set(r.hn, r.h); slug.set(r.an, r.a); }
    for (const round of [l.current, l.next]) {
      for (const m of round?.matches || []) {
        if (m.hs != null) { delete m.p; continue; }
        const h = m.hk || slug.get(m.h), a = m.ak || slug.get(m.a);
        if (!h || !a) { delete m.p; continue; }
        const pr = predict(ctx, { id: m.id, lg: l.key, ko: m.ko, day: m.day, h, a, hn: m.h, an: m.a });
        const t = pr.tuned;
        m.p = { pick: t.pick, gap: t.margin, pts: t.pts, ...(pr.banker ? { bank: true } : {}) };
      }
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
    let fixtures = null; // stays null if the fetch fails or is skipped → previous current/next are kept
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
        fixtures = matches.filter(m => m.kind === 'fixture' && m.day >= T);
        log(`${lg.name}: ${from} → ${T}, +${added} new results`);
      } catch (e) {
        failed.push(lg.key);
        log(`${lg.name}: fetch failed (${e.message}) — keeping stored results`);
      }
    }
    results = results.filter(r => ukDate(r.ko) >= addDays(T, -config.keepDays));
    saveResults(lg.key, results);
    resultsByLeague[lg.key] = results;
    let { current, next } = fixtures ? planAhead(results, fixtures) : { current: prev[lg.key]?.current ?? null, next: prev[lg.key]?.next ?? null };
    // matches of the round in play are shown with the fixtures, not repeated under Results
    const inPlay = new Set((current?.matches || []).map(m => m.id));
    leagues.push({
      key: lg.key, name: lg.name, country: lg.country,
      rounds: buildRounds(results.filter(r => !inPlay.has(r.id)), config.maxRounds),
      current, next,
    });
  }

  addPredictions(leagues, resultsByLeague);
  writeJSON('latest.json', { generatedAt: new Date().toISOString(), today: T, failed, leagues });
  log(`\nRun ${T}: ${newResults} new results, ${failed.length} league(s) failed.`);
  return { newResults, failed };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  runUpdate({ skipFetch: process.argv.includes('--offline') }).catch(e => { console.error(e); process.exit(1); });
}
