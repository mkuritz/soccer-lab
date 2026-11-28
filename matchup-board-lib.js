/* Soccer Hub Matchup Board: pure helpers (no DOM, no network) so they can be unit-tested in node (tests/matchup_board_lib.test.cjs).
   Display only. Frozen rows come from the engine's history files (grades frozen at the last pre-kickoff build; never recomputed here). */
(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(); else root.MB = factory(); })(typeof self !== 'undefined' ? self : this, function () {
  var GRADES = ['A+', 'A', 'A-', 'B+', 'B', 'B-', 'C+', 'C', 'C-', 'D+', 'D', 'F'];
  var LIVE_MIN = 130;   // with no fixture feed: a match started less than this long ago is treated as live, otherwise finished
  var STALE_MIN = 180;  // a feed that still says 'live' this long after kickoff is stale (hub data refresh lagging): show FT
  function etDay(t) { return new Date(t).toLocaleDateString('en-CA', { timeZone: 'America/New_York' }); }
  function pct(a, b) { return b ? Math.round(100 * a / b) : null; }

  /* Match status for a started match. fx = fixture entry from the hub's data/<league>.json ({state:'in'|'post'|'pre', status:"43'"|'FT', home:{score}, away:{score}}) or undefined.
     m = history match ({time, state:'started'|'final'|'nobox'}). Returns {k:'live'|'ft'|'pre', label}. */
  function matchStatus(fx, m, nowMs) {
    var sc = fx && fx.home && fx.away && fx.home.score != null && fx.away.score != null ? ' ' + fx.away.score + '-' + fx.home.score : '';
    var el = m && m.time ? nowMs - new Date(m.time).getTime() : null;
    if (m && m.state === 'final') return { k: 'ft', label: 'FT' + sc };            // graded from the box score: the match is over, whatever a lagging feed says
    if (fx && fx.state === 'post') return { k: 'ft', label: 'FT' + sc };
    if (fx && fx.state === 'in' && !(el != null && el > STALE_MIN * 60000)) return { k: 'live', label: 'Live ' + (fx.status || '') + sc };
    if (fx && fx.state === 'in') return { k: 'ft', label: 'FT' + sc };            // feed still says live long after any match could be on: stale feed
    if (fx && fx.state === 'pre' && (el == null || el <= 0)) return { k: 'pre', label: 'Not started' };
    if (m && el != null && el <= LIVE_MIN * 60000) return { k: 'live', label: 'Live' };
    return { k: 'ft', label: 'FT' };
  }

  /* Badge for one frozen row: recorded result wins; otherwise Live while the match is on, 'Grading' once it is over but the box score has not landed yet. */
  function rowBadge(r, status) {
    if (r.res === 'hit') return { k: 'hit', label: 'Hit' };
    if (r.res === 'miss') return { k: 'miss', label: 'Miss' };
    if (r.res === 'void') return { k: 'void', label: 'Void' };
    if (status && status.k === 'live') return { k: 'live', label: 'Live' };
    return { k: 'pend', label: 'Grading' };
  }

  /* Day tabs for one competition: upcoming days from the board plus past/started days that have history for it. Sorted oldest -> newest. */
  function dayList(boardGames, indexTally, lg) {
    var s = {}; (boardGames || []).forEach(function (g) { s[etDay(g.time)] = 1; });
    Object.keys(indexTally || {}).forEach(function (d) { if (indexTally[d] && indexTally[d][lg]) s[d] = 1; });
    return Object.keys(s).sort();
  }

  /* Per-grade counters from the index tally: {hit, miss, void, pending, total, pct} for each grade plus overall. scope 'day' uses only `day`, 'all' every saved day. */
  function counters(indexTally, lg, cat, scope, day) {
    var cells = GRADES.map(function (g) { return { grade: g, hit: 0, miss: 0, void: 0, pending: 0 }; }), by = {};
    cells.forEach(function (c) { by[c.grade] = c; });
    Object.keys(indexTally || {}).forEach(function (d) {
      if (scope === 'day' && d !== day) return;
      var t = (((indexTally[d] || {})[lg] || {})[cat]) || {};
      Object.keys(t).forEach(function (g) { var c = by[g]; if (!c) return; c.hit += t[g][0]; c.miss += t[g][1]; c.void += t[g][2]; c.pending += t[g][3]; });
    });
    var tot = { grade: 'All', hit: 0, miss: 0, void: 0, pending: 0 };
    cells.forEach(function (c) { c.total = c.hit + c.miss; c.pct = pct(c.hit, c.total); tot.hit += c.hit; tot.miss += c.miss; tot.void += c.void; tot.pending += c.pending; });
    tot.total = tot.hit + tot.miss; tot.pct = pct(tot.hit, tot.total);
    return { cells: cells, total: tot };
  }

  /* Frozen rows of one market for a day file + competition, best frozen grade first (frozen order is kept for ties; grades are never recomputed). Each row carries its match. */
  function frozenRows(dayDoc, lg, cat) {
    var out = [], ms = dayDoc && dayDoc.matches ? Object.keys(dayDoc.matches).map(function (k) { return dayDoc.matches[k]; }) : [];
    ms.sort(function (a, b) { return new Date(a.time) - new Date(b.time); });
    ms.forEach(function (m) {
      if (m.lg !== lg || m.state === 'nobox') return;
      ((m.cats || {})[cat] || []).forEach(function (r, i) { out.push(Object.assign({}, r, { _m: m, _i: i })); });
    });
    return out.map(function (r, i) { r._o = i; return r; }).sort(function (a, b) { return (b.g10 - a.g10) || (a._o - b._o); });
  }

  /* Started matches of a day for the status strip, plus still-upcoming matches from the board, oldest kickoff first. */
  function dayMatches(dayDoc, boardGames, lg, day, nowMs) {
    var seen = {}, out = [];
    if (dayDoc && dayDoc.matches) Object.keys(dayDoc.matches).forEach(function (k) { var m = dayDoc.matches[k]; if (m.lg === lg && m.state !== 'nobox') { seen[m.id] = 1; out.push({ id: m.id, away: m.away, home: m.home, time: m.time, hist: m }); } });
    (boardGames || []).forEach(function (g) { if (etDay(g.time) === day && !seen[String(g.id)] && new Date(g.time).getTime() > nowMs) out.push({ id: String(g.id), away: g.away, home: g.home, time: g.time, hist: null }); });
    return out.sort(function (a, b) { return new Date(a.time) - new Date(b.time); });
  }

  return { GRADES: GRADES, etDay: etDay, matchStatus: matchStatus, rowBadge: rowBadge, dayList: dayList, counters: counters, frozenRows: frozenRows, dayMatches: dayMatches };
});
