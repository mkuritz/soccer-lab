/* Sports Labs "two boards" helpers (PPCA-138): Upcoming vs Live & Results for the Soccer Matchup Board and the Soccer Hub.
   Pure logic (status, grouping, filters, change grouping) + small HTML builders. No network, no storage side effects except the shared filter state.
   Display only: reads published files, derives status from kickoff time plus the score / final fields that already exist, never writes data. */
(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(); else root.TB = factory(); })(typeof self !== 'undefined' ? self : this, function () {
  var LIVE_MIN = 130, STALE_MIN = 180, KEY = 'sl_tb_v1';
  var DEF = { board: 'up', comp: 'all', cat: 'goal', q: '', status: 'all', hl: false };
  var CATN = { goal: 'Anytime Goal', ast: 'Assists', ga: 'Goal or Assist', shots: 'Shots', sot: 'Shots on Target', saves: 'Saves' };
  var MKT = { 'anytime goal': 'goal', 'assists': 'ast', 'goal or assist': 'ga', 'shots': 'shots', 'shots on target': 'sot', 'saves': 'saves' };
  var ORDER = { live: 0, final: 1, graded: 2, pre: 0 };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function etDay(t) { return new Date(t).toLocaleDateString('en-CA', { timeZone: 'America/New_York' }); }
  function addDays(d, n) { var x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); }
  function norm(s) { return String(s || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim(); }

  /* ---- shared filter state (same keys on both pages; board/comp/cat/q/hl carry across the two boards, status only means something on Live & Results) ---- */
  function loadF(st) { var f = Object.assign({}, DEF); try { var o = JSON.parse((st || localStorage).getItem(KEY) || '{}'); Object.keys(DEF).forEach(function (k) { if (o[k] != null && typeof o[k] === typeof DEF[k]) f[k] = o[k]; }); } catch (e) {} return f; }
  function saveF(f, st) { try { (st || localStorage).setItem(KEY, JSON.stringify(f)); } catch (e) {} }
  function resetF(f) { var b = f.board; Object.keys(DEF).forEach(function (k) { f[k] = DEF[k]; }); f.board = b; return f; }
  function dirty(f) { return f.comp !== 'all' || f.q !== '' || f.status !== 'all' || f.hl; }   // cat is the view, not a filter

  /* ---- feed + status ---- */
  /* ls = live_stats row ['in'|'post'|'pre', "33'"|'Final', awayAbbr, awayScore, homeAbbr, homeScore, start]; fx = fixture entry of data/<league>.json. Live stats win (fresher). */
  function feedOf(id, fx, ls) {
    if (ls && ls.length >= 6 && ls[0] && ls[0] !== 'pre') return { state: ls[0], status: ls[1] || '', a: ls[3], h: ls[5] };
    if (fx && (fx.state === 'in' || fx.state === 'post')) return { state: fx.state, status: fx.status || '', a: fx.away && fx.away.score != null ? +fx.away.score : null, h: fx.home && fx.home.score != null ? +fx.home.score : null };
    return null;
  }
  function hasRes(h) { var c = (h && h.cats) || {}; return Object.keys(c).some(function (k) { return (c[k] || []).some(function (r) { return r.res === 'hit' || r.res === 'miss' || r.res === 'void'; }); }); }
  /* Which board a match is on, and its badge: pre (Upcoming) | live | final (full time, grading pending) | graded (results recorded). All derived from kickoff time + score/final fields. */
  function statusOf(g, feed, nowMs) {
    var h = g.hist, el = nowMs - new Date(g.time).getTime(), sc = '';
    if (feed && feed.a != null && feed.h != null) sc = feed.a + '-' + feed.h;
    else if (h && h.sc && h.sc.length === 2 && h.sc[0] != null && h.sc[1] != null) sc = h.sc[1] + '-' + h.sc[0];
    var S = sc ? ' ' + sc : '';
    if (h && h.state === 'final') return hasRes(h) ? { k: 'graded', label: 'Graded' + (sc ? ' · FT' + S : ''), sc: sc, board: 'live' } : { k: 'final', label: 'FT' + S + ' · grading', sc: sc, board: 'live' };
    if (feed && feed.state === 'post') return { k: 'final', label: 'FT' + S + ' · grading', sc: sc, board: 'live' };
    if (feed && feed.state === 'in') return el > STALE_MIN * 60000 ? { k: 'final', label: 'FT' + S + ' · grading', sc: sc, board: 'live' } : { k: 'live', label: 'Live ' + (feed.status || '') + S, sc: sc, board: 'live' };
    if (el <= 0) return { k: 'pre', label: 'Not started', sc: '', board: 'up' };
    if (el <= LIVE_MIN * 60000) return { k: 'live', label: 'Live', sc: sc, board: 'live' };
    return { k: 'final', label: 'FT' + S + ' · grading', sc: sc, board: 'live' };
  }

  /* All matches the page knows of: the board's match list (built before kickoff) plus saved history matches (started / finished). One entry per match id. */
  function universe(comps, docs) {
    var m = {};
    Object.keys(comps || {}).forEach(function (lg) { ((comps[lg] || {}).games || []).forEach(function (g) { m[String(g.id)] = { id: String(g.id), lg: lg, away: g.away, home: g.home, time: g.time, hist: null }; }); });
    Object.keys(docs || {}).forEach(function (d) { var ms = (docs[d] && docs[d].matches) || {}; Object.keys(ms).forEach(function (k) { var x = ms[k]; if (x.state === 'nobox') return; m[String(x.id)] = { id: String(x.id), lg: x.lg, away: x.away, home: x.home, time: x.time, hist: x }; }); });
    return Object.keys(m).map(function (k) { return m[k]; });
  }
  function withStatus(list, fxMap, lsMap, nowMs) {
    return list.map(function (g) { var fx = (fxMap[g.lg] || {})[g.id], ls = (lsMap || {})['soccer|' + g.id]; g.st = statusOf(g, feedOf(g.id, fx, ls), nowMs); g.day = etDay(g.time); return g; });
  }

  /* ---- filters ---- */
  function hlSet(logText, tiers) {   // Highlighted plays: published log lines whose tier is highlighted/recommended, keyed aid|market
    var s = {}; String(logText || '').split('\n').forEach(function (l) {
      if (!l) return; var o; try { o = JSON.parse(l); } catch (e) { return; }
      if (!o || o.sport !== 'soccer' || ['highlighted', 'recommended'].indexOf(((tiers || {})[o.id] || {}).tier) < 0) return;
      var m = String((o.ref && o.ref.rec) || o.id || '').match(/(\d+)~([^~]+)~/); if (m && MKT[norm(m[2])]) s[m[1] + '|' + MKT[norm(m[2])]] = 1;
    }); return s;
  }
  function hlList(logText, tiers) {   // same Highlighted plays as hlSet, with kickoff time: [{aid, cat, start}]
    var out = []; String(logText || '').split('\n').forEach(function (l) {
      if (!l) return; var o; try { o = JSON.parse(l); } catch (e) { return; }
      if (!o || o.sport !== 'soccer' || ['highlighted', 'recommended'].indexOf(((tiers || {})[o.id] || {}).tier) < 0) return;
      var m = String((o.ref && o.ref.rec) || o.id || '').match(/(\d+)~([^~]+)~/); if (m && MKT[norm(m[2])]) out.push({ aid: m[1], cat: MKT[norm(m[2])], start: o.start });
    }); return out;
  }
  function rowOk(r, f, ctx) {   // r = a board / frozen row; ctx = {hl, names:{abbr:name}, lg, gst:{gameId: status}}
    if (f.comp !== 'all' && ctx.lg !== f.comp) return false;
    if (f.hl && !(ctx.hl || {})[r.aid + '|' + ctx.cat]) return false;
    if (f.q) { var q = norm(f.q), N = ctx.names || {}; if (norm([r.name, r.team, r.opp, N[r.team], N[r.opp]].join(' ')).indexOf(q) < 0) return false; }
    if (f.status !== 'all' && ctx.gst && ctx.gst[String(r.game || (r._m && r._m.id))] !== f.status) return false;
    return true;
  }
  function gameOk(g, f, ctx) {   // ctx: {names, blob:{gameId:'lower player names'}, hlGames:{gameId:1}}
    if (f.comp !== 'all' && g.lg !== f.comp) return false;
    if (f.status !== 'all' && g.st.k !== f.status) return false;
    if (f.hl && !((ctx.hlGames || {})[g.id])) return false;
    if (f.q) { var q = norm(f.q), N = ctx.names || {}; if (norm([g.away, g.home, N[g.away], N[g.home]].join(' ')).indexOf(q) < 0 && ((ctx.blob || {})[g.id] || '').indexOf(q) < 0) return false; }
    return true;
  }
  function groupByDate(list, board) {   // [{day, games}] ordered by date; Live & Results: Live first, then Final, then Graded, each by kickoff
    var by = {}; list.forEach(function (g) { (by[g.day] = by[g.day] || []).push(g); });
    return Object.keys(by).sort(board === 'live' ? function (a, b) { return a < b ? 1 : -1; } : undefined).map(function (d) {
      by[d].sort(function (a, b) { return board === 'live' ? ((ORDER[a.st.k] - ORDER[b.st.k]) || (new Date(a.time) - new Date(b.time))) : (new Date(a.time) - new Date(b.time)); });
      return { day: d, games: by[d] };
    });
  }
  function dayLabel(d, today) {
    var l = new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });
    return d === today ? 'Today · ' + l : d === addDays(today, 1) ? 'Tomorrow · ' + l : d === addDays(today, -1) ? 'Yesterday · ' + l : l;
  }

  /* ---- changes feed (engine "changes" key): group one player's markets together ---- */
  function chgGroups(ch, keep) {   // keep(item) -> bool. Returns {up, dn, new, drop, gnew, gdrop, at, prev}
    var out = { up: [], dn: [], 'new': [], drop: [], gnew: [], gdrop: [] }, idx = {};
    ((ch && ch.items) || []).forEach(function (it) {
      if (keep && !keep(it)) return;
      if (it.k === 'gnew' || it.k === 'gdrop') { out[it.k].push(it); return; }
      var key = [it.k, it.lg, it.aid, it.g, it.at].join('|'), x = idx[key];
      if (!x) { x = idx[key] = Object.assign({}, it, { cs: [] }); out[it.k].push(x); }
      x.cs.push({ c: it.c, a: it.a, b: it.b, w: it.w });
    });
    return out;
  }
  function chgLine(x) {   // plain-English one-liner for a grouped item
    var c0 = x.cs[0], mk = x.cs.map(function (c) { return CATN[c.c] || c.c; });
    var ranks = x.k === 'up' ? 'up ' + (c0.a - c0.b) + ' to #' + c0.b : x.k === 'dn' ? 'down ' + (c0.b - c0.a) + ' to #' + c0.b : x.k === 'new' ? 'new at #' + c0.b : 'was #' + c0.a;
    var why = []; x.cs.forEach(function (c) { (c.w || []).forEach(function (w) { if (why.indexOf(w) < 0) why.push(w); }); });
    return { ranks: ranks, why: why.slice(0, 3), mk: mk };
  }

  /* ---- HTML builders (strings) ---- */
  function css() {
    return '.pills{display:flex;flex-wrap:wrap;gap:8px;margin:10px 0 8px}.pills button{appearance:none;-webkit-appearance:none;font-family:inherit;background:#1a2130;color:#e6e9ef;border:1px solid #2a3346;border-radius:999px;min-height:44px;min-width:92px;padding:6px 18px;cursor:pointer;display:inline-flex;flex-direction:column;align-items:center;justify-content:center;line-height:1.2;-webkit-tap-highlight-color:transparent}.pills button b{font-size:14px}.pills button small{font-size:11px;color:#9aa4c7}.pills button.on{background:#2f6df6;border-color:#2f6df6}.pills button.on small{color:#dbe6ff}.pills button:focus-visible{outline:2px solid #6c9bff;outline-offset:2px}.tb-lbl-h{color:#9aa4c7;font-size:12px;margin:12px 0 0}@media(max-width:480px){.pills{gap:6px}.pills button{flex:1 1 0;min-width:0;padding:6px 4px}.pills button b{font-size:13px}}' +
      '.tb-seg{display:flex;gap:8px;margin:12px 0 8px;flex-wrap:wrap}.tb-seg button,.tb-p,.tb-bar button,.tb-bar select,.tb-bar input,.tb-dsel{appearance:none;-webkit-appearance:none;font-family:inherit;color:#e6e9ef;background:#1a2130;border:1px solid #2a3346;border-radius:999px;cursor:pointer;-webkit-tap-highlight-color:transparent}' +
      '.tb-seg button{flex:1 1 180px;min-height:48px;padding:6px 16px;font-size:15px;font-weight:700;display:inline-flex;align-items:center;justify-content:center;gap:8px}.tb-seg button small{font-weight:600;font-size:12px;color:#9aa4c7}.tb-seg button.on{background:#2f6df6;border-color:#2f6df6}.tb-seg button.on small{color:#dbe6ff}' +
      '.tb-bar{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:8px 0}.tb-bar select,.tb-dsel{min-height:40px;padding:6px 34px 6px 14px;font-size:13px;max-width:100%;background-image:url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' viewBox=\'0 0 12 8\'%3E%3Cpath d=\'M1 1.5l5 5 5-5\' fill=\'none\' stroke=\'%239aa4c7\' stroke-width=\'1.8\' stroke-linecap=\'round\'/%3E%3C/svg%3E");background-repeat:no-repeat;background-position:right 13px center;background-size:11px}' +
      '.tb-bar input{min-height:40px;padding:6px 14px;font-size:13px;min-width:0;flex:1 1 150px;max-width:260px;cursor:text}.tb-bar input::placeholder{color:#6f7a9c}.tb-bar button,.tb-p{min-height:40px;padding:6px 14px;font-size:13px}.tb-bar button.on,.tb-p.on{background:#2f6df6;border-color:#2f6df6}.tb-bar button.rst{color:#fca5a5;border-color:#5b1a22;background:#1a1218}.tb-bar .tb-lb{font-size:11px;color:#9aa4c7;text-transform:uppercase;letter-spacing:.04em;margin-right:-2px}.tb-grp{display:flex;flex-wrap:wrap;gap:6px;align-items:center}' +
      '.tb-bar button:focus-visible,.tb-seg button:focus-visible,.tb-bar select:focus-visible,.tb-bar input:focus-visible,.tb-gm:focus-visible,.tb-p:focus-visible{outline:2px solid #6c9bff;outline-offset:2px}' +
      '.tb-dh{font-size:13px;font-weight:700;color:#e6e9ef;margin:16px 0 6px;padding-bottom:4px;border-bottom:1px solid #1d2535;display:flex;gap:8px;align-items:baseline}.tb-dh small{color:#9aa4c7;font-weight:600}' +
      '.tb-gms{display:flex;flex-wrap:wrap;gap:6px}.tb-gm{appearance:none;-webkit-appearance:none;font-family:inherit;color:#e6e9ef;background:#111827;border:1px solid #2a3346;border-radius:999px;padding:6px 12px;min-height:40px;display:inline-flex;align-items:center;gap:7px;font-size:12.5px;cursor:pointer;max-width:100%;text-align:left}.tb-gm:hover{border-color:#3d4a68}.tb-gm b{white-space:nowrap}.tb-gm .tb-lg{font-size:10px;color:#9aa4c7;white-space:nowrap}' +
      '.tb-bd{display:inline-block;border-radius:999px;padding:2px 9px;font-size:11px;font-weight:700;line-height:1.5;white-space:nowrap}.tb-bd.pre{background:#1a2130;color:#9aa4c7;border:1px solid #2a3346}.tb-bd.live{background:#1e3a5f;color:#93c5fd}.tb-bd.final{background:#4a3b12;color:#fcd34d}.tb-bd.graded{background:#14532d;color:#86efac}' +
      '.tb-sep{width:1px;height:26px;background:#2a3346;margin:0 4px}.tb-nores{color:#9aa4c7;font-size:13px;margin:12px 0}.tb-pl{cursor:pointer;text-decoration:underline;text-decoration-color:#3d4a68;text-underline-offset:3px;font-weight:700}.tb-pl:hover{text-decoration-color:#6c9bff}' +
      'details.tb-chg{margin:10px 0;background:#111827;border:1px solid #2a3346;border-radius:14px;padding:4px 12px}details.tb-chg>summary{cursor:pointer;list-style:none;padding:10px 0;display:flex;flex-wrap:wrap;gap:8px;align-items:center;font-weight:700;font-size:14px}details.tb-chg>summary::-webkit-details-marker{display:none}details.tb-chg>summary:before{content:"▸";color:#9aa4c7}details.tb-chg[open]>summary:before{content:"▾"}' +
      '.tb-cs{margin:6px 0 10px}.tb-cs h4{margin:8px 0 4px;font-size:12px;color:#9aa4c7;text-transform:uppercase;letter-spacing:.04em}.tb-ci{display:flex;flex-wrap:wrap;gap:4px 10px;align-items:baseline;padding:6px 0;border-bottom:1px solid #1d2535;font-size:13px}.tb-ci .tb-ar{font-weight:700}.tb-ci .tb-ar.u{color:#3ecf8e}.tb-ci .tb-ar.d{color:#ff8a95}.tb-ci .tb-ar.n{color:#93c5fd}.tb-ci .tb-ar.x{color:#fcd34d}.tb-ci .tb-w{color:#9aa4c7;font-size:12px;flex:1 1 220px}.tb-ci .tb-m{color:#9aa4c7;font-size:11px}' +
      'details.tb-rm{margin:8px 0;background:#0f1522;border:1px solid #2a3346;border-radius:12px;padding:2px 12px}details.tb-rm>summary{cursor:pointer;padding:8px 0;font-size:13px;font-weight:700;list-style:none}details.tb-rm>summary::-webkit-details-marker{display:none}details.tb-rm>summary:before{content:"▸ ";color:#9aa4c7}details.tb-rm[open]>summary:before{content:"▾ "}' +
      '.tb-gp-bg{position:fixed;inset:0;background:rgba(5,8,15,.72);z-index:9000;display:none;align-items:flex-end;justify-content:center}.tb-gp-bg.open{display:flex}.tb-gp{background:#111827;border:1px solid #2a3346;border-radius:18px 18px 0 0;width:min(760px,100%);max-height:88vh;overflow:auto;padding:16px 16px 22px;position:relative;color:#e6e9ef}@media(min-width:700px){.tb-gp-bg{align-items:center}.tb-gp{border-radius:18px}}' +
      '.tb-gp h3{margin:0 0 2px;font-size:17px;padding-right:44px}.tb-gp .tb-x{position:absolute;right:10px;top:10px;width:40px;height:40px;border-radius:999px;background:#1a2130;border:1px solid #2a3346;color:#e6e9ef;font-size:20px;cursor:pointer}.tb-gp .tb-kp{display:flex;flex-wrap:wrap;gap:6px;margin:10px 0}.tb-gp .tb-kp span{background:#0f1522;border:1px solid #2a3346;border-radius:999px;padding:4px 10px;font-size:12px}.tb-gp table{border-collapse:collapse;width:100%;min-width:0}.tb-gp td,.tb-gp th{padding:6px 6px;font-size:12.5px;white-space:normal;border-bottom:1px solid #1d2535}.tb-gp .tb-fb{margin-top:12px}.tb-gp .tb-fb button{min-height:44px;padding:8px 18px;border-radius:999px;background:#2f6df6;border:1px solid #2f6df6;color:#fff;font-size:14px;font-weight:700;cursor:pointer}' +
      '.tb-emb{position:fixed;inset:0;z-index:9500;background:#0b1220;display:none}.tb-emb.open{display:block}.tb-emb iframe{width:100%;height:100%;border:0;background:#0b1220}.tb-emb .tb-x{position:absolute;right:10px;top:10px;z-index:2;width:44px;height:44px;border-radius:999px;background:#1a2130;border:1px solid #2a3346;color:#e6e9ef;font-size:22px;cursor:pointer}' +
      '@media(max-width:480px){.tb-seg button{flex:1 1 100%;min-height:46px}.tb-bar input{max-width:none;flex:1 1 100%}.tb-gm{font-size:12px;padding:6px 10px}.tb-bar select{max-width:100%;flex:1 1 140px}}';
  }
  function injectCss() { if (typeof document === 'undefined' || document.getElementById('tb-css')) return; var s = document.createElement('style'); s.id = 'tb-css'; s.textContent = css(); document.head.appendChild(s); }
  function bubble(g, names, showLg, lgName) {
    var N = names || {}, aw = N[g.away] || g.away, hm = N[g.home] || g.home;
    var t = g.st.k === 'pre' ? new Date(g.time).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'America/New_York' }) + ' ET' : g.st.label;
    return '<button type="button" class="tb-gm" data-tb-game="' + esc(g.id) + '" aria-label="Open ' + esc(aw + ' at ' + hm) + '"><b>' + esc(g.away) + ' @ ' + esc(g.home) + '</b><span class="tb-bd ' + g.st.k + '">' + esc(t) + '</span>' + (showLg && lgName ? '<span class="tb-lg">' + esc(lgName) + '</span>' : '') + '</button>';
  }
  function gamesHTML(groups, today, names, showLg, lgNameOf) {
    return groups.map(function (G) { return '<div class="tb-dh">' + esc(dayLabel(G.day, today)) + '<small>' + G.games.length + (G.games.length === 1 ? ' match' : ' matches') + '</small></div><div class="tb-gms">' + G.games.map(function (g) { return bubble(g, names, showLg, lgNameOf && lgNameOf(g.lg)); }).join('') + '</div>'; }).join('');
  }
  function playerLink(r) { return '<span class="tb-pl" role="button" tabindex="0" data-tb-player="' + esc(r.aid) + '" data-tb-name="' + esc(r.name || r.nm) + '" data-tb-team="' + esc(r.team || r.tm) + '">' + esc(r.name || r.nm) + '</span>'; }
  function changesHTML(G, o) {   // o: {prev:'hh:mm ET' | null, first:bool, lgName(lg), when(at)}
    function item(x, cls) {
      var L = chgLine(x), ar = x.k === 'up' ? '▲' : x.k === 'dn' ? '▼' : x.k === 'new' ? 'NEW' : '✕';
      return '<div class="tb-ci"><span class="tb-ar ' + cls + '">' + ar + ' ' + esc(L.ranks) + '</span>' + playerLink({ aid: x.aid, nm: x.nm, tm: x.tm }) + '<span class="tb-m">' + esc(x.tm) + ' vs ' + esc(x.op) + ' · ' + esc(L.mk.join(', ')) + (o.lgName ? ' · ' + esc(o.lgName(x.lg)) : '') + (o.when && x.at ? ' · update ' + esc(o.when(x.at)) : '') + '</span><span class="tb-w">' + esc(L.why.join(' · ')) + '</span></div>';
    }
    function sect(t, arr, cls) { return arr.length ? '<div class="tb-cs"><h4>' + t + ' (' + arr.length + ')</h4>' + arr.slice(0, 60).map(function (x) { return item(x, cls); }).join('') + (arr.length > 60 ? '<div class="tb-nores">+ ' + (arr.length - 60) + ' more</div>' : '') + '</div>' : ''; }
    var up = G.up.concat(G.dn).length, nw = G['new'].length, dr = G.drop.length + G.gdrop.length;
    var sum = (up ? up + ' moved' : '') + (nw ? (up ? ' · ' : '') + nw + ' new' : '') + (dr ? (up || nw ? ' · ' : '') + dr + ' removed' : '');
    var gl = G.gnew.map(function (x) { return '<div class="tb-ci"><span class="tb-ar n">NEW</span><b>' + esc(x.aw) + ' @ ' + esc(x.hm) + '</b><span class="tb-w">' + esc((x.w || [])[0] || '') + '</span></div>'; }).join('');
    var body = o.loading ? '<div class="tb-nores">Loading the change list…</div>' : o.first ? '<div class="tb-nores">There is no earlier update to compare with, so everything on this board is <b>New today</b>. Changes will be listed here after the next update.</div>'
      : (sum ? sect('Moved up', G.up, 'u') + sect('Moved down', G.dn, 'd') + sect('New on the board', G['new'], 'n') + (gl ? '<div class="tb-cs"><h4>New matches</h4>' + gl + '</div>' : '') : '<div class="tb-nores">Nothing moved since the last update.</div>');
    var rm = !o.first && !o.loading ? '<details class="tb-rm" id="tb-removed"><summary>Removed since last update (' + (G.drop.length + G.gdrop.length) + ')</summary><div class="tb-cs">' + G.drop.slice(0, 80).map(function (x) { return item(x, 'x'); }).join('') + G.gdrop.map(function (x) { return '<div class="tb-ci"><span class="tb-ar x">✕ match</span><b>' + esc(x.aw) + ' @ ' + esc(x.hm) + '</b><span class="tb-w">' + esc((x.w || [])[0] || '') + '</span></div>'; }).join('') + ((G.drop.length || G.gdrop.length) ? '' : '<div class="tb-nores">Nothing has been removed since the last update.</div>') + '</div></details>' : '';
    return '<details class="tb-chg" id="tb-chg"' + (o.open ? ' open' : '') + '><summary>What changed since the last update <span class="tb-bd ' + (o.loading || o.first ? 'pre' : sum ? 'live' : 'pre') + '">' + (o.loading ? 'Open to load' : o.first ? 'New today' : sum || 'No changes') + '</span><span class="mut sm" style="font-weight:600;color:#9aa4c7">' + (o.prev ? 'compared with ' + esc(o.prev) : '') + '</span></summary>' + body + rm + '</details>';
  }
  return { KEY: KEY, DEF: DEF, CATN: CATN, esc: esc, etDay: etDay, addDays: addDays, norm: norm, loadF: loadF, saveF: saveF, resetF: resetF, dirty: dirty, feedOf: feedOf, hasRes: hasRes, statusOf: statusOf,
    universe: universe, withStatus: withStatus, hlSet: hlSet, hlList: hlList, rowOk: rowOk, gameOk: gameOk, groupByDate: groupByDate, dayLabel: dayLabel, chgGroups: chgGroups, chgLine: chgLine,
    injectCss: injectCss, css: css, bubble: bubble, gamesHTML: gamesHTML, playerLink: playerLink, changesHTML: changesHTML };
});
