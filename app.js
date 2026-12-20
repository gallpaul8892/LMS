// Front end: reads data/latest.json (written by the twice-daily GitHub Actions run) and renders it.
// League choices are kept in the browser's localStorage.
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const PREFS_KEY = 'lms.prefs.v1';
const DEFAULT_LEAGUES = ['scottish-premiership', 'scottish-championship']; // shown until the visitor saves their own choice
const state = { league: '', q: '' };
const extra = {};          // league key -> extra older rounds revealed
const showAllPicks = {};   // league key -> show every suggested winner, not just the top 5
let D = null;

// ---------------- preferences (localStorage) ----------------
function loadPrefs() {
  try {
    const p = JSON.parse(localStorage.getItem(PREFS_KEY));
    if (p && Array.isArray(p.leagues)) return p;
  } catch { /* storage blocked or corrupt: fall back to defaults */ }
  return null; // null = never saved → use DEFAULT_LEAGUES
}
function savePrefs(p) {
  try { localStorage.setItem(PREFS_KEY, JSON.stringify(p)); return true; } catch { return false; }
}
let prefs = loadPrefs();
const allKeys = () => D.leagues.map(l => l.key);
const selectedKeys = () => (prefs ? prefs.leagues : DEFAULT_LEAGUES);
const chosen = () => D.leagues.filter(l => selectedKeys().includes(l.key));

// ---------------- formatting ----------------
const fmtDay = ymd => new Date(ymd + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
const fmtShort = ymd => new Date(ymd + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
const fmtTime = iso => new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/London' });
const range = r => (r.from === r.to ? fmtShort(r.from) : `${fmtShort(r.from)} – ${fmtShort(r.to)}`);

// ---------------- results ----------------
function matchRow(m) {
  const hw = m.hs > m.as, aw = m.as > m.hs;
  return `<div class="match res">
    <span class="time">${fmtTime(m.ko)}</span>
    <span class="team home ${hw ? 'fav' : ''}"><span class="nm">${esc(m.h)}</span></span>
    <span class="score"><span class="pts">${m.hs} – ${m.as}</span><small>FT</small></span>
    <span class="team ${aw ? 'fav' : ''}"><span class="nm">${esc(m.a)}</span></span>
  </div>`;
}

function filterMatches(list) {
  const q = state.q.trim().toLowerCase();
  return q ? list.filter(m => m.h.toLowerCase().includes(q) || m.a.toLowerCase().includes(q)) : list;
}

function fixtureRow(m) {
  if (m.hs != null) return matchRow(m); // already played: show the score
  const p = m.p, hp = p?.pick === 'H', ap = p?.pick === 'A';
  return `<div class="match res">
    <span class="time">${fmtTime(m.ko)}</span>
    <span class="team home ${hp ? 'fav' : ''}"><span class="nm">${esc(m.h)}</span></span>
    <span class="score"><span class="pts muted">v</span></span>
    <span class="team ${ap ? 'fav' : ''}"><span class="nm">${esc(m.a)}</span></span>
    ${p ? `<span class="pickline muted small">Tuned pick: <b class="win">${p.pick === 'D' ? 'Draw' : esc(hp ? m.h : m.a) + ' win'}</b> · gap ${p.gap}${p.bank ? ' <span class="badge bank">★ win or draw</span>' : ''}</span>` : ''}
  </div>`;
}

// ---------------- suggested winners (tuned model) ----------------
const picksOf = l => {
  const n = l.current || l.next;
  if (!n) return { n, list: [] };
  const list = n.matches.filter(m => m.hs == null && m.p && m.p.pick !== 'D').map(m => {
    const home = m.p.pick === 'H';
    return { team: home ? m.h : m.a, opp: home ? m.a : m.h, home, gap: m.p.gap, bank: !!m.p.bank, day: m.day, league: l.name, key: l.key };
  }).sort((a, b) => b.gap - a.gap || a.team.localeCompare(b.team));
  return { n, list };
};
const pickRow = (s, withLeague) => `<tr><td class="l"><b class="win">${esc(s.team)}</b> <span class="muted">${s.home ? 'v' : 'at'} ${esc(s.opp)}${withLeague ? ` · ${esc(s.league)}` : ''}</span>${s.bank ? ' <span class="badge bank">★</span>' : ''}</td><td class="muted">${fmtShort(s.day)}</td><td>${s.gap}</td></tr>`;
const picksTable = (rows, withLeague) => `<div class="tbl"><table><thead><tr><th class="l">Team to win</th><th>Date</th><th>Gap</th></tr></thead><tbody>${rows.map(r => pickRow(r, withLeague)).join('')}</tbody></table></div>`;

function suggestedBlock(view) {
  const q = state.q.trim().toLowerCase();
  const per = view.map(l => ({ l, ...picksOf(l) })).map(x => ({ ...x, list: q ? x.list.filter(s => s.team.toLowerCase().includes(q) || s.opp.toLowerCase().includes(q)) : x.list })).filter(x => x.list.length);
  if (!per.length) return `<div class="empty">No suggestions yet — fixtures for the next round haven't been announced.</div>`;
  const all = per.flatMap(x => x.list).sort((a, b) => b.gap - a.gap || a.team.localeCompare(b.team));
  let h = '';
  if (per.length > 1) h += `<h3>Strongest picks across your leagues</h3>${picksTable(all.slice(0, 5), true)}`;
  for (const x of per) {
    const shown = showAllPicks[x.l.key] ? x.list : x.list.slice(0, 5);
    h += `<h3>${esc(x.l.name)} <span class="muted">· ${x.l.current ? 'round in play' : 'next round'}, ${range(x.n)}</span></h3>${picksTable(shown, false)}`;
    if (x.list.length > 5) h += `<div class="row"><button class="btn" data-allpicks="${x.l.key}">${showAllPicks[x.l.key] ? 'Show top 5 only' : `Show all ${x.list.length} picks`}</button></div>`;
  }
  return h + `<p class="muted small">Ranked by the tuned model's points gap — the bigger the gap, the safer the pick. ★ = strong favourite (win or draw about 85% in backtest). Plan around a team you can use later, not just this round.</p>`;
}

// Winning teams of a round: one line per win, plus a count of draws.
function winnersBlock(l, r) {
  const ms = filterMatches(r.matches);
  const wins = ms.filter(m => m.hs !== m.as).map(m => (m.hs > m.as ? { w: m.h, l: m.a, s: `${m.hs}–${m.as}` } : { w: m.a, l: m.h, s: `${m.as}–${m.hs}` }));
  const draws = ms.length - wins.length;
  if (!ms.length) return '';
  return `<h3>${esc(l.name)} <span class="muted">· previous round, ${range(r)}</span></h3>
  <div class="tbl"><table><tbody>${wins.map(w => `<tr><td class="l"><b class="win">${esc(w.w)}</b> <span class="muted">beat ${esc(w.l)}</span></td><td>${w.s}</td></tr>`).join('')
    || `<tr><td class="l muted">No winners — every match was drawn.</td><td></td></tr>`}</tbody></table></div>
  ${draws ? `<p class="muted small">${draws} draw${draws > 1 ? 's' : ''} not listed.</p>` : ''}`;
}

function nextBlock(l) {
  const n = l.current || l.next;   // a part-played round stays here, with scores, until it is complete
  const q = state.q.trim().toLowerCase();
  const ms = n ? (q ? n.matches.filter(m => m.h.toLowerCase().includes(q) || m.a.toLowerCase().includes(q)) : n.matches) : [];
  if (n && !ms.length) return '';
  const tag = l.current ? `round in play, ${l.current.played} of ${l.current.total} played · ${range(n)}` : n ? range(n) : '';
  let h = `<h3>${esc(l.name)}${tag ? ` <span class="muted">· ${tag}</span>` : ''}</h3>`;
  if (!n) return q ? '' : h + `<div class="empty">No fixtures announced yet.</div>`;
  let day = '';
  for (const m of ms) {
    if (m.day !== day) { day = m.day; h += `<div class="lgname">${fmtDay(day)}</div>`; }
    h += fixtureRow(m);
  }
  return h;
}

function renderResults() {
  const el = $('#results');
  if (!D) return (el.innerHTML = `<div class="empty">No data yet. Run the <b>Update</b> workflow in GitHub Actions first.</div>`);
  const mine = chosen();
  if (!mine.length) return (el.innerHTML = `<div class="empty">No leagues selected. Pick some under <a href="#prefs" data-go="prefs">Preferences</a>.</div>`);
  const view = mine.filter(l => !state.league || l.key === state.league);

  // summary of the latest round of each shown league
  const latest = view.map(l => l.rounds[0]).filter(Boolean).flatMap(r => filterMatches(r.matches));
  const goals = latest.reduce((s, m) => s + m.hs + m.as, 0);
  const hw = latest.filter(m => m.hs > m.as).length, dr = latest.filter(m => m.hs === m.as).length, aw = latest.filter(m => m.as > m.hs).length;
  let html = `<div class="stats">
    <div class="stat"><b>${latest.length}</b><span>matches in the latest round${view.length > 1 ? 's' : ''}</span></div>
    <div class="stat"><b>${latest.length ? (goals / latest.length).toFixed(2) : '–'}</b><span>goals per game</span></div>
    <div class="stat"><b>${hw} / ${dr} / ${aw}</b><span>home wins / draws / away wins</span></div>
  </div>`;

  const win = view.filter(l => l.rounds[0]).map(l => winnersBlock(l, l.rounds[0])).join('');
  html += `<h2>Winning teams · previous round</h2>${win || `<div class="empty">${state.q ? `No winning team matches “${esc(state.q)}”.` : 'No results stored yet.'}</div>`}`;
  html += `<h2>Suggested winners <span class="muted lgc">(tuned prediction model)</span></h2>${suggestedBlock(view)}`;
  const nxt = view.map(nextBlock).join('');
  html += `<h2>Next round fixtures <span class="muted lgc">(a part-played round stays here with scores until it's finished)</span></h2>${nxt || `<div class="empty">No fixtures match “${esc(state.q)}”.</div>`}`;
  html += `<h2>Results</h2>`;

  let shown = 0;
  for (const l of view) {
    const n = 1 + (extra[l.key] || 0);
    const rounds = l.rounds.slice(0, n);
    const body = rounds.map((r, i) => {
      const ms = filterMatches(r.matches);
      if (!ms.length) return '';
      shown += ms.length;
      let h = `<div class="day">${i === 0 ? 'Previous round' : 'Earlier round'} · ${range(r)}</div>`;
      let day = '';
      for (const m of ms) {
        if (m.day !== day) { day = m.day; h += `<div class="lgname">${fmtDay(day)}</div>`; }
        h += matchRow(m);
      }
      return h;
    }).join('');
    if (!body && state.q) continue;
    html += `<h3>${esc(l.name)} <span class="muted">· ${esc(l.country)}</span></h3>`;
    html += body || `<div class="empty">No results stored for this league yet.</div>`;
    if (l.rounds.length > n) html += `<div class="row"><button class="btn" data-more="${l.key}">Show an earlier round</button></div>`;
  }
  if (state.q && !shown) html += `<div class="empty">No team matches “${esc(state.q)}” in the latest rounds.</div>`;
  el.innerHTML = html;
}

// ---------------- preferences page ----------------
function renderPrefs() {
  const el = $('#prefs');
  if (!D) return (el.innerHTML = '');
  const on = new Set(selectedKeys());
  const countries = [...new Set(D.leagues.map(l => l.country))];
  let html = `<h2>Preferences</h2>
  <p class="muted">Choose which leagues appear on the Results tab. Your choice is saved in this browser only (localStorage), so it stays after you close the page.</p>
  <div class="row">
    <button class="btn" data-sel="all">Select all</button>
    <button class="btn" data-sel="none">Clear all</button>
    ${countries.map(c => `<button class="btn" data-sel="${esc(c)}">Only ${esc(c)}</button>`).join('')}
  </div>`;
  for (const c of countries) {
    html += `<h3>${esc(c)}</h3><div class="tbl"><table><tbody>${D.leagues.filter(l => l.country === c).map(l =>
      `<tr><td class="l"><label class="chk"><input type="checkbox" data-lg="${l.key}" ${on.has(l.key) ? 'checked' : ''}> ${esc(l.name)}</label></td></tr>`).join('')}</tbody></table></div>`;
  }
  html += `<p class="muted" id="prefs-note">${prefs ? `${on.size} of ${D.leagues.length} leagues selected.` : `Nothing saved yet — showing the default leagues (${on.size}).`}</p>
  <div class="row"><button class="btn" data-reset="1">Reset to defaults</button></div>`;
  el.innerHTML = html;
}

function applyPrefs(keys) {
  prefs = { leagues: keys, savedAt: new Date().toISOString() };
  const ok = savePrefs(prefs);
  refreshLeagueSelect();
  renderResults(); renderPrefs();
  if (!ok) $('#prefs-note').textContent = 'Your browser blocked storage, so this choice will be lost when you leave the page.';
}

function refreshLeagueSelect() {
  const mine = chosen();
  if (state.league && !mine.some(l => l.key === state.league)) state.league = '';
  $('#league').innerHTML = `<option value="">All my leagues</option>` + mine.map(l => `<option value="${l.key}" ${l.key === state.league ? 'selected' : ''}>${esc(l.country)} · ${esc(l.name)}</option>`).join('');
}

// ---------------- wiring ----------------
function showTab(name) {
  document.querySelectorAll('#tabs button, .tab').forEach(x => x.classList.remove('on'));
  $(`#tabs button[data-tab="${name}"]`)?.classList.add('on'); $('#' + name)?.classList.add('on');
  if (location.hash.slice(1) !== name) history.replaceState(null, '', '#' + name);
}
document.addEventListener('click', e => {
  const t = e.target.closest('#tabs button, [data-go]');
  if (t) { e.preventDefault(); showTab(t.dataset.tab || t.dataset.go); return; }
  const ap = e.target.closest('[data-allpicks]');
  if (ap) { showAllPicks[ap.dataset.allpicks] = !showAllPicks[ap.dataset.allpicks]; renderResults(); return; }
  const more = e.target.closest('[data-more]');
  if (more) { extra[more.dataset.more] = (extra[more.dataset.more] || 0) + 1; renderResults(); return; }
  const sel = e.target.closest('[data-sel]');
  if (sel) {
    const v = sel.dataset.sel;
    applyPrefs(v === 'all' ? allKeys() : v === 'none' ? [] : D.leagues.filter(l => l.country === v).map(l => l.key));
    return;
  }
  if (e.target.closest('[data-reset]')) {
    try { localStorage.removeItem(PREFS_KEY); } catch { /* ignore */ }
    prefs = null; refreshLeagueSelect(); renderResults(); renderPrefs();
  }
});
document.addEventListener('change', e => {
  if (e.target.matches('input[data-lg]')) applyPrefs([...document.querySelectorAll('input[data-lg]:checked')].map(i => i.dataset.lg));
});
$('#league').addEventListener('change', e => { state.league = e.target.value; renderResults(); });
$('#search').addEventListener('input', e => { state.q = e.target.value; renderResults(); });

(async () => {
  try { const r = await fetch(`data/latest.json?v=${Date.now()}`); D = r.ok ? await r.json() : null; } catch { D = null; }
  if (D) {
    refreshLeagueSelect();
    $('#meta').textContent = `English & Scottish leagues · updated ${new Date(D.generatedAt).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}`;
  } else $('#meta').textContent = 'No data yet';
  renderResults(); renderPrefs();
  const h = location.hash.slice(1);
  if (h === 'prefs') showTab('prefs');
})();
