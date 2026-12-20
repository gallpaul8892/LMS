# Latest Results (English & Scottish leagues)

A static GitHub Pages site plus a GitHub Actions job. Twice a day the job pulls scores from BBC Sport's feed, commits `data/latest.json` (recent results and upcoming fixtures per league). The site only reads that file, and works out the rounds itself in the browser so each visitor can choose which days a round covers.

Built from the same pieces as the football-predictor project (same look and feel, same BBC fetcher, same schedule). It also suggests winners for the next round using the football-predictor **tuned model** (`scripts/lib/model.mjs`, settings in `config.json`): wins in the last 5 games, ¼ point per table point ahead, +3 home bonus. The update run attaches a pick and points gap to each unplayed match in `data/latest.json`, and the Results tab ranks them as *Suggested winners* (bigger gap = safer pick; ★ = strong favourite).

## Leagues
England: Premier League, Championship, League One, League Two, National League, National League North/South. Scotland: Premiership, Championship, League One, League Two. Edit `config.json` to add or remove leagues (`slug` is the part of the BBC URL, e.g. `bbc.co.uk/sport/football/<slug>/scores-fixtures`).

## Preferences
The **Preferences** tab lets each visitor pick which leagues to show and which days a round starts and ends on (default Friday to Monday). The choice is saved in the browser's `localStorage` under the key `lms.prefs.v1`.

The **Teams** tab lists every team; ticking one marks it as already used (a team can only be picked once) and removes it from *Suggested winners*. The ticks are saved under `lms.used.v1`, and *Clear all* asks for confirmation.

## Getting started
1. Push these files to the repo's `main` branch.
2. **Settings → Pages**: Source = *Deploy from a branch*, Branch = `main`, folder `/ (root)`.
3. **Settings → Actions → General → Workflow permissions**: *Read and write*.
4. **Actions → Update (twice daily) → Run workflow** once to check it. After that it runs by itself at 07:23 and 22:47 UTC.

## Files
- `scripts/update.mjs`: fetches new results and fixtures, keeps the last `keepDays` of results per league, adds the tuned-model pick to each fixture, writes the last `shipDays` of results and the upcoming fixtures to `data/latest.json`
- `rounds.js`: runs in the browser. A round is a window of days (default Friday → Monday, changeable under Preferences; games outside the window join the next round). `computeRounds` returns the completed rounds, the round in play (played matches keep their score) and the next round
- `scripts/lib/model.mjs`: the tuned prediction model (copied from football-predictor)
- `scripts/lib/bbc.mjs`: BBC feed client
- `data/results/<league>.json`: stored results
- `data/latest.json`: what the site shows

## Run locally
```
node scripts/update.mjs
npx serve .
```
