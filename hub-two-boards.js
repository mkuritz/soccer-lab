/* Soccer Hub: Upcoming | Live & Results boards (PPCA-138). Additive card at the top of the hub. Display only.
   Reads the same published files the hub already reads (league fixtures, live scores, saved Matchup Board history, Highlighted log). Opens the hub's own player profile and match view. */
(function () {
  if (typeof CFG === 'undefined' || typeof TB === 'undefined' || !document.getElementById('tbh')) return;
  var $ = function (id) { return document.getElementById(id); }, E = TB.esc, today = TB.etDay(new Date()), YD = TB.addDays(today, -1), TM = TB.addDays(today, 1);
  var F = TB.loadF(), board = 'up', day = '', ALL = [], GS = {}, FX = {}, NAMES = {}, LS = {}, DAYS = {}, IDX = { days: [], tally: {} }, HLG = {}, HLL = [], CH = null, CHLOAD = 0, COMPS = {}, SIG = '', LOADING = {};
  var LEAGUES = CFG.leagues.filter(function (l) { return l[0] !== 'all'; }), lgName = function (k) { var x = LEAGUES.find(function (l) { return l[0] === k; }); return x ? x[1].replace(/ 🏆$/, '') : ((IDX.lgn || {})[k] || k); };
  var fmtT = function (t) { return new Date(t).toLocaleString('en-US', { timeZone: 'America/New_York', weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) + ' ET'; };
  var clk = function (t) { return new Date(t).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'America/New_York' }) + ' ET'; };
  function save() { TB.saveF(F); }
  function rebuild() { ALL = TB.withStatus(TB.universe(COMPS, DAYS), FX, LS, Date.now()); GS = {}; ALL.forEach(function (g) { GS[g.id] = g; }); }
  function inDay(d) { if (board === 'up') return day === 'all' || (day === 'later' ? d > TM : d === day); return day === 'earlier' ? d < YD : d === day; }
  function counts(b) { var m = {}; ALL.filter(function (g) { return g.st.board === b; }).forEach(function (g) { m[g.day] = (m[g.day] || 0) + 1; }); return m; }
  function ensureDay(d) { if (!/^\d{4}-\d\d-\d\d$/.test(d) || d in DAYS || LOADING[d] || (IDX.days || []).indexOf(d) < 0) return; LOADING[d] = 1; j(BL + 'data/soccer_matchup_history/' + d + '.json', null).then(function (x) { DAYS[d] = x || { matches: {} }; delete LOADING[d]; redraw(); }); }
  function viewDates() { return board === 'up' ? [] : day === 'earlier' ? (IDX.days || []).filter(function (d) { return d < YD; }).sort().reverse().slice(0, 5) : [day]; }
  function hlGames() {   // Highlighted plays -> the match their club plays at that kickoff
    var h = {}, P = (window.SOC_PROFILES || {}).players || {};
    HLL.forEach(function (x) { var t = (P[x.aid] || {}).team; if (!t) return; ALL.forEach(function (g) { if ((g.home === t || g.away === t) && Math.abs(new Date(g.time) - new Date(x.start)) < 3600e3) h[g.id] = 1; }); }); return h;
  }
  function chgKeep(it) {
    var g = GS[it.g]; if (F.comp !== 'all' && it.lg !== F.comp) return false;
    if (it.k !== 'drop' && it.k !== 'gdrop' && g && g.st.board !== 'up') return false;
    if (it.k !== 'drop' && it.k !== 'gdrop' && !inDay(g ? g.day : TB.etDay(it.t))) return false;
    if (it.k === 'gnew' || it.k === 'gdrop') return true;
    return TB.rowOk({ aid: it.aid, name: it.nm, team: it.tm, opp: it.op, game: it.g }, F, { hl: HLG, names: NAMES, lg: it.lg, cat: it.c, gst: null });
  }
  function drawChanges() {
    var el = $('tbh-chg'), was = $('tb-chg') ? $('tb-chg').open : false; if (board !== 'up') { el.innerHTML = ''; return; }
    var first = !CH || CH.prev == null, G = TB.chgGroups(first ? null : CH, chgKeep);
    el.innerHTML = TB.changesHTML(G, { first: first && CHLOAD === 2, open: was, prev: CH && CH.prev ? fmtT(CH.prev) : null, lgName: lgName, when: fmtT, loading: CHLOAD === 1 || CHLOAD === 0 });
    var d = $('tb-chg'); if (d) d.addEventListener('toggle', function () { if (d.open && !CHLOAD) loadChanges(); }, { once: true });
  }
  function loadChanges() { CHLOAD = 1; drawChanges(); $('tb-chg').open = true; j(BL + 'data/soccer_matchups.json', null).then(function (x) { CH = (x && x.changes) || null; CHLOAD = 2; drawChanges(); $('tb-chg').open = true; }); }
  function draw() {
    if (!ALL.length && !Object.keys(FX).length) return; rebuild();
    var up = counts('up'), lv = counts('live'), nUp = ALL.filter(function (g) { return g.st.board === 'up'; }).length, nowLive = ALL.filter(function (g) { return g.st.k === 'live'; }).length, fin = ALL.filter(function (g) { return (g.st.k === 'final' || g.st.k === 'graded') && g.day === today; }).length;
    $('tbh-seg').innerHTML = '<button type="button" class="' + (board === 'up' ? 'on' : '') + '" aria-pressed="' + (board === 'up') + '" data-tbh-board="up">Upcoming <small>' + nUp + ' ' + (nUp === 1 ? 'match' : 'matches') + '</small></button><button type="button" class="' + (board === 'live' ? 'on' : '') + '" aria-pressed="' + (board === 'live') + '" data-tbh-board="live">Live &amp; Results <small>' + nowLive + ' live · ' + fin + ' finished today</small></button>';
    var lab = function (d) { return new Date(d + 'T12:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }); }, P, opts, idxN = function (d) { var o = (IDX.mc || {})[d]; return o ? Object.keys(o).reduce(function (s, k) { return s + o[k]; }, 0) : (lv[d] || 0); };
    if (board === 'up') {
      var cl = Object.keys(up).filter(function (d) { return d > TM; }).reduce(function (s, d) { return s + up[d]; }, 0);
      P = [[today, 'Today', lab(today) + ' · ' + (up[today] || 0)], [TM, 'Tomorrow', lab(TM) + ' · ' + (up[TM] || 0)], ['later', 'Later', 'after ' + lab(TM) + ' · ' + cl]];
      opts = [['all', 'All upcoming dates']].concat(Object.keys(up).sort().map(function (d) { return [d, TB.dayLabel(d, today) + ' (' + up[d] + ')']; }));
    } else {
      var all = [today].concat((IDX.days || []).filter(function (d) { return d < today; })).sort().reverse(), ear = (IDX.days || []).filter(function (d) { return d < YD; }).length;
      P = [[today, 'Today', lab(today) + ' · ' + idxN(today)], [YD, 'Yesterday', lab(YD) + ' · ' + idxN(YD)], ['earlier', 'Earlier', 'last ' + Math.min(5, ear) + ' saved days']];
      opts = all.slice(0, 16).map(function (d) { return [d, TB.dayLabel(d, today) + ' (' + idxN(d) + ')']; });
    }
    $('tbh-pills').innerHTML = P.map(function (p) { return '<button type="button" aria-pressed="' + (p[0] === day) + '" class="' + (p[0] === day ? 'on' : '') + '" data-tbh-day="' + p[0] + '"><b>' + p[1] + '</b><small>' + E(p[2]) + '</small></button>'; }).join('');
    $('tbh-dsel').innerHTML = (day === 'later' || day === 'earlier' ? '<option value="' + day + '" selected>' + (day === 'later' ? 'Later days' : 'Earlier saved days') + '</option>' : '') + opts.map(function (o) { return '<option value="' + o[0] + '" ' + (o[0] === day ? 'selected' : '') + '>' + E(o[1]) + '</option>'; }).join('');
    var base = ALL.filter(function (g) { return g.st.board === board && inDay(g.day); }), by = {}; base.forEach(function (g) { by[g.lg] = (by[g.lg] || 0) + 1; });
    $('tbh-comp').innerHTML = '<option value="all" ' + (F.comp === 'all' ? 'selected' : '') + '>All competitions (' + base.length + ')</option>' + Object.keys(by).concat(F.comp !== 'all' && !by[F.comp] ? [F.comp] : []).map(function (l) { return '<option value="' + E(l) + '" ' + (l === F.comp ? 'selected' : '') + '>' + E(lgName(l)) + ' (' + (by[l] || 0) + ')</option>'; }).join('');
    $('tbh-stat').innerHTML = board === 'live' ? '<span class="tb-lb">Status</span>' + [['all', 'All'], ['live', 'Live'], ['final', 'Final'], ['graded', 'Graded']].map(function (s) { return '<button type="button" class="' + (F.status === s[0] ? 'on' : '') + '" aria-pressed="' + (F.status === s[0]) + '" data-tbh-status="' + s[0] + '">' + s[1] + '</button>'; }).join('') : '';
    var q = $('tbh-q'); if (q.value !== F.q && document.activeElement !== q) q.value = F.q; $('tbh-hl').className = F.hl ? 'on' : ''; $('tbh-hl').setAttribute('aria-pressed', F.hl); $('tbh-rst').style.display = TB.dirty(F) ? '' : 'none';
    var L = base.filter(function (g) { return TB.gameOk(g, F, { names: NAMES, blob: {}, hlGames: hlGames() }); }), G = TB.groupByDate(L, board);
    var note = board === 'live' ? 'Matches that have kicked off: Live, then Final (full time, grading pending), then Graded.' : 'Matches that have not kicked off. They move to Live &amp; Results on their own at kickoff.';
    $('tbh-gms').innerHTML = (L.length ? '<div class="tb-lbl-h">' + note + ' Tap a match for its detail.</div>' + TB.gamesHTML(G, today, NAMES, F.comp === 'all', lgName) : '<div class="tb-nores">' + (TB.dirty(F) ? 'No matches fit these filters.' : board === 'up' ? 'No upcoming matches for this day.' : 'No live or finished matches for this day.') + '</div>');
    drawChanges(); SIG = ALL.map(function (g) { return g.id + g.st.k + g.st.sc; }).join(',');
  }
  function redraw() { rebuild(); viewDates().forEach(ensureDay); draw(); }
  function setBoard(b) { board = b; if (b === 'up') { var u = counts('up'); day = u[today] ? today : u[TM] ? TM : Object.keys(u).length ? 'later' : today; } else { day = today; } redraw(); }
  function openGame(gid) {
    var g = GS[gid]; if (!g) return; var fx = (FX[g.lg] || {})[gid]; if (!fx) return;
    var cur = (D.games || []).find(function (x) { return String(x.id) === String(gid); });
    if (!cur) { D.games = D.games || []; D.games.push(Object.assign({ _lg: g.lg }, fx)); }
    openMatchModal(gid);
    var m = document.querySelector('#sl-modal-root .sl-modal'); if (m) { var b = document.createElement('div'); b.className = 'tb-kp'; b.innerHTML = '<span class="tb-bd ' + g.st.k + '">' + E(g.st.k === 'pre' ? 'Not started' : g.st.label) + '</span>' + (g.st.sc ? '<span><b>' + E(g.away) + ' ' + E(g.st.sc.split('-')[0]) + ' – ' + E(g.st.sc.split('-')[1]) + ' ' + E(g.home) + '</b></span>' : '') + '<span>' + E(board === 'up' || g.st.k === 'pre' ? 'Upcoming board' : 'Live & Results board') + '</span>'; var h = m.querySelector('.sl-m-hdr'); if (h) h.after(b); }
  }
  document.addEventListener('click', function (e) {
    var t = e.target, x;
    if ((x = t.closest('[data-tb-player]'))) { e.preventDefault(); e.stopPropagation(); openPlayerModal(x.dataset.tbPlayer, x.dataset.tbName, x.dataset.tbTeam); return; }
    if ((x = t.closest('[data-tb-game]'))) { e.preventDefault(); openGame(x.dataset.tbGame); return; }
    if ((x = t.closest('[data-tbh-board]'))) { setBoard(x.dataset.tbhBoard); return; }
    if ((x = t.closest('[data-tbh-day]'))) { day = x.dataset.tbhDay; redraw(); return; }
    if ((x = t.closest('[data-tbh-status]'))) { F.status = x.dataset.tbhStatus; save(); draw(); return; }
  });
  document.addEventListener('keydown', function (e) { if ((e.key === 'Enter' || e.key === ' ') && e.target && e.target.matches && e.target.matches('.tb-pl[data-tb-game],.tb-pl[data-tb-player]')) { e.preventDefault(); e.target.click(); } });
  $('tbh-dsel').onchange = function (e) { if (e.target.value) { day = e.target.value; redraw(); } };
  $('tbh-comp').onchange = function (e) { F.comp = e.target.value; save(); draw(); };
  $('tbh-q').oninput = function (e) { F.q = e.target.value; save(); clearTimeout(window.__tbhq); window.__tbhq = setTimeout(draw, 180); };
  $('tbh-hl').onclick = function () { F.hl = !F.hl; save(); draw(); };
  $('tbh-rst').onclick = function () { TB.resetF(F); $('tbh-q').value = ''; save(); draw(); };
  TB.injectCss();
  async function init() {
    var res = await Promise.all(LEAGUES.map(function (l) { return j('data/' + l[0] + '.json', null); }));
    res.forEach(function (x, i) {
      var lg = LEAGUES[i][0]; FX[lg] = {}; COMPS[lg] = { games: [] }; if (!x) return;
      (x.games || []).forEach(function (g) { if (!g || !g.id) return; FX[lg][String(g.id)] = g; COMPS[lg].games.push({ id: g.id, away: g.away && g.away.abbr, home: g.home && g.home.abbr, time: g.date }); [g.home, g.away].forEach(function (t) { if (t && t.abbr && t.name) NAMES[t.abbr] = t.name; }); });
    });
    var r2 = await Promise.all([j(BL + 'data/live_stats.json', null), j(BL + 'data/soccer_matchup_history/index.json', null), fetch(BL + 'data/edge_log.jsonl?t=' + Date.now()).then(function (r) { return r.ok ? r.text() : ''; }).catch(function () { return ''; }), j(BL + 'data/edge_tiers.json', {})]);
    if (r2[0] && r2[0].g) LS = r2[0].g; if (r2[1] && r2[1].tally) IDX = r2[1]; HLG = TB.hlSet(r2[2], r2[3]); HLL = TB.hlList(r2[2], r2[3]);
    await Promise.all([today, YD].filter(function (d) { return (IDX.days || []).indexOf(d) >= 0; }).map(function (d) { return j(BL + 'data/soccer_matchup_history/' + d + '.json', null).then(function (o) { DAYS[d] = o || { matches: {} }; }); }));
    rebuild(); var u = counts('up'); setBoard(Object.keys(u).length ? 'up' : 'live');
  }
  init();
  /* keeps itself current: matches move boards at kickoff, full time and grading without any new job */
  setInterval(function () { if (document.hidden || !ALL.length) return; Promise.all([j(BL + 'data/live_stats.json', null), j(BL + 'data/soccer_matchup_history/' + today + '.json', null)]).then(function (r) { if (r[0] && r[0].g) LS = r[0].g; if (r[1]) DAYS[today] = r[1]; rebuild(); var s = ALL.map(function (g) { return g.id + g.st.k + g.st.sc; }).join(','); if (s !== SIG) draw(); }); }, 60000);
  setInterval(function () { if (document.hidden || !ALL.length) return; rebuild(); var s = ALL.map(function (g) { return g.id + g.st.k + g.st.sc; }).join(','); if (s !== SIG) draw(); }, 20000);
})();
