# Latest Results (English & Scottish leagues)

A static GitHub Pages site plus a GitHub Actions job. Twice a day the job pulls scores from BBC Sport's feed, works out each league's previous round, the round in play (if part-played) and the next round and commits `data/latest.json`. The site only reads that file.

Built from the same pieces as the football-predictor project (same look and feel, same BBC fetcher, same schedule). It also suggests winners for the next round using the football-predictor **tuned model** (`scripts/lib/model.mjs`, settings in `config.json`): wins in the last 5 games, ¼ point per table point ahead, +3 home bonus. The update run attaches a pick and points gap to each unplayed match in `data/latest.json`, and the Results tab ranks them as *Suggested winners* (bigger gap = safer pick; ★ = strong favourite).

## Leagues
England: Premier League, Championship, League One, League Two, National League, National League North/South. Scotland: Premiership, Championship, League One, League Two. Edit `config.json` to add or remove leagues (`slug` is the part of the BBC URL, e.g. `bbc.co.uk/sport/football/<slug>/scores-fixtures`).

## Preferences
The **Preferences** tab lets each visitor pick which leagues to show. The choice is saved in the browser's `localStorage` under the key `lms.prefs.v1`.

## Getting started
1. Push these files to the repo's `main` branch.
2. **Settings → Pages**: Source = *Deploy from a branch*, Branch = `main`, folder `/ (root)`.
3. **Settings → Actions → General → Workflow permissions**: *Read and write*.
4. **Actions → Update (twice daily) → Run workflow** once to check it. After that it runs by itself at 07:23 and 22:47 UTC.

## Files
- `scripts/update.mjs`: fetches new results, keeps the last `keepDays` (120) per league, writes `data/latest.json`
- `scripts/lib/rounds.mjs`: a round is Friday → Thursday. `buildRounds` groups results into rounds; `planAhead` splits fixtures into the round in play (played matches keep their score) and the next round
- `scripts/lib/model.mjs`: the tuned prediction model (copied from football-predictor)
- `scripts/lib/bbc.mjs`: BBC feed client
- `data/results/<league>.json`: stored results
- `data/latest.json`: what the site shows

## Run locally
```
node scripts/update.mjs
npx serve .
```
