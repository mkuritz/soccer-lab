/* PPCA-184 preview (additive): Soccer Lab closer to NHL Lab.
   1) Collapsed-by-default "Results & Accuracy" section at the bottom of the hub, fed only from saved graded data.
   2) Clear window / source labels where Likely Scorers and the player profile show different goal chances.
   3) Once "Not now" is tapped on the sign-up sheet, later player/club taps open the profile like Lineups does (this page view only).
   4) Track button + Matchup link in the shared player profile modal.
   Nothing here changes data files, published rows, the slip, or the shared account scripts. */
(function () {
  'use strict';
  var E = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var BLU = 'https://betlab.sportslabshq.com/';
  var getJSON = function (u) { return fetch(u + (u.indexOf('?') >= 0 ? '&' : '?') + 't=' + Date.now()).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }); };
  var etT = function (t) { try { return new Date(t).toLocaleString('en-US', { timeZone: 'America/New_York', weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) + ' ET'; } catch (e) { return ''; } };
  var dayT = function (d) { try { return new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' }); } catch (e) { return d; } };
  var pct = function (h, n) { return n ? Math.round(100 * h / n) : null; };
  var am = function (p) { if (p == null || !(p > 0) || !(p < 1)) return '—'; return p >= 0.5 ? '-' + Math.round(p / (1 - p) * 100) : '+' + Math.round((1 - p) / p * 100); };
  var amOdds = function (o) { return o == null ? '—' : (o > 0 ? '+' + o : String(o)); };

  /* ---------------- 3) sign-up sheet: respect "Not now" ---------------- */
  var GK = 'sl_soccer_gate_dismissed', GATE_OFF = false;
  try { GATE_OFF = sessionStorage.getItem(GK) === '1'; } catch (e) {}
  function dismissGate() { GATE_OFF = true; try { sessionStorage.setItem(GK, '1'); } catch (e) {} }
  document.addEventListener('click', function (e) {
    var t = e.target; if (!t || !t.closest) return;
    var bg = t.closest('.sl-sheet-bg');
    if (bg && (t === bg || t.closest('[data-close]'))) { dismissGate(); return; }
    if (GATE_OFF && !bg) {
      // The shared gate listens on capture and stops the event. After "Not now", open the same profile the hub would open, and keep the gate from seeing this tap.
      var pl = t.closest('[data-soc-player]'), tm = !pl && t.closest('[data-soc-team]');
      if (pl && typeof openPlayerModal === 'function') { e.preventDefault(); e.stopImmediatePropagation(); openPlayerModal(pl.getAttribute('data-soc-aid'), pl.getAttribute('data-soc-player'), pl.getAttribute('data-soc-team')); }
      else if (tm && typeof openTeamModal === 'function') { e.preventDefault(); e.stopImmediatePropagation(); openTeamModal(tm.getAttribute('data-soc-team'), tm.getAttribute('data-soc-lg')); }
    }
  }, true);
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && document.querySelector('.sl-sheet-bg')) dismissGate(); }, true);

  /* ---------------- shared data ---------------- */
  var SC = null, HP = null, LGF = {}, MHF = null;
  function scorers() { return SC ? Promise.resolve(SC) : getJSON('data/scorers.json').then(function (d) { SC = d; return d; }); }
  function profiles() { return HP ? Promise.resolve(HP) : getJSON('data/hub_profiles.json').then(function (d) { HP = d; return d; }); }
  function lgFile(lg) { if (!/^[a-z0-9._]+$/.test(lg || '')) return Promise.resolve(null); if (!LGF[lg]) LGF[lg] = getJSON('data/' + lg + '.json'); return LGF[lg]; }

  // Likely Scorers listings for a player, earliest upcoming first
  function listings(aid) {
    if (!SC || !SC.leagues || !aid) return [];
    var out = [];
    Object.keys(SC.leagues).forEach(function (lg) { ((SC.leagues[lg] || {}).matches || []).forEach(function (m) { (m.players || []).forEach(function (p) { if (String(p.aid) === String(aid)) out.push({ lg: lg, m: m, p: p }); }); }); });
    out.sort(function (a, b) { return a.m.start < b.m.start ? -1 : 1; });
    var now = Date.now() - 3 * 3600e3;
    var up = out.filter(function (x) { return new Date(x.m.start).getTime() >= now; });
    return up.length ? up : out;
  }

  /* ---------------- 2) labels on Likely Scorers rows ---------------- */
  function labelRows() {
    var rows = document.querySelectorAll('#scor .sc-row');
    if (!rows.length) return;
    scorers().then(function () {
      rows.forEach(function (row) {
        if (row.querySelector('.sp-src')) return;
        var pill = row.querySelector('.pill'); if (!pill || !/%\s*TO SCORE/i.test(pill.textContent)) return;
        var btn = row.querySelector('[data-slip]'), aid = '';
        if (btn) { try { aid = JSON.parse(btn.getAttribute('data-slip')).aid || ''; } catch (e) {} }
        var blk = row.closest('.tk'), mt = blk ? (blk.textContent || '') : '';
        var L = listings(aid), hit = null;
        if (L.length) { var mb = blk && blk.querySelector('b') ? blk.querySelector('b').textContent.trim() : ''; hit = L.filter(function (x) { return x.m.matchup === mb; })[0] || L[0]; }
        var lab = document.createElement('span'); lab.className = 'sp-src';
        lab.textContent = 'Match model' + (hit && hit.p.price != null ? ' · book price shown' : ' · no book price yet, fair odds shown');
        lab.title = 'Likely Scorers chance for this match: recent scoring and shot form blended with the market, adjusted for this opponent. The player profile shows its own season-based model goal chance, so the two can differ.';
        pill.insertAdjacentElement('afterend', lab);
      });
    });
  }

  /* ---------------- 2 + 4) player profile modal additions ---------------- */
  var FIX = {};   // aid -> next fixture
  function nextFixture(p) {
    var aid = String(p.aid), team = p.team;
    if (FIX[aid]) return Promise.resolve(FIX[aid]);
    return scorers().then(function () {
      var L = listings(aid);
      if (L.length) { var x = L[0]; return { id: String(x.m.game), start: x.m.start, matchup: x.m.matchup, lg: x.lg, listing: x }; }
      var lgs = [p.lg].filter(Boolean);
      return Promise.all(lgs.map(lgFile)).then(function (fs) {
        var best = null;
        fs.forEach(function (f, i) { ((f && f.games) || []).forEach(function (g) {
          if (!g.home || !g.away) return;
          if (g.home.abbr !== team && g.away.abbr !== team) return;
          if (g.state === 'post') return;
          if (new Date(g.date).getTime() < Date.now() - 3 * 3600e3) return;
          if (!best || g.date < best.date) best = { id: String(g.id), start: g.date, matchup: g.away.abbr + ' @ ' + g.home.abbr, lg: lgs[i], date: g.date };
        }); });
        return best;
      });
    }).then(function (f) { if (f) FIX[aid] = f; return f; });
  }

  var TK = 'sl_soccer_tracked_v1';
  function tracked() { try { var a = JSON.parse(localStorage.getItem(TK) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
  function isTracked(aid) { return tracked().some(function (x) { return String(x.aid) === String(aid); }); }
  function toggleTrack(p, fx) {
    var L = tracked(), aid = String(p.aid), on = !isTracked(aid);
    L = on ? L.concat([{ aid: aid, name: p.player, team: p.team, lg: p.lg || null, game: fx ? fx.id : null, matchup: fx ? fx.matchup : null, start: fx ? fx.start : null, at: new Date().toISOString() }]) : L.filter(function (x) { return String(x.aid) !== aid; });
    try { localStorage.setItem(TK, JSON.stringify(L)); } catch (e) {}
    return on;
  }
  function paintTrack(b, aid) { var on = isTracked(aid); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); b.textContent = on ? '✓ Tracked' : '◎ Track'; b.title = on ? 'Tracked on this device. Tap to stop tracking.' : 'Track this player on this device'; }

  function currentPlayer() {
    try { if (typeof MODAL_STATE !== 'undefined' && MODAL_STATE && MODAL_STATE.kind === 'player') return MODAL_STATE.p; } catch (e) {}
    return null;
  }

  function enhanceModal() {
    var root = document.getElementById('sl-modal-root'); if (!root || !root.classList.contains('open')) return;
    var p = currentPlayer(); if (!p || !p.aid) return;
    var modal = root.querySelector('.sl-modal'); if (!modal) return;
    var aid = String(p.aid);

    // actions row: reuse the shared actions slot (Watch) and add Track + Matchup
    var pa = modal.querySelector('.slt-pa');
    if (!pa) { pa = document.createElement('div'); pa.className = 'slt-pa'; var hdr = modal.querySelector('.sl-m-hdr'); if (hdr) hdr.after(pa); }
    var bar = modal.querySelector('.sp-acts');
    var title = modal.querySelector('.sl-m-title');
    if (!modal.querySelector('.sl-kpi-grid') || !title || title.textContent.trim().indexOf(p.player) !== 0) { if (bar) bar.remove(); return; }   // match / club view: no player actions
    if (!bar || bar.getAttribute('data-aid') !== aid) {
      if (bar) bar.remove();
      bar = document.createElement('div'); bar.className = 'sp-acts'; bar.setAttribute('data-aid', aid);
      bar.innerHTML = '<button type="button" class="sp-pill sp-track" aria-pressed="false">◎ Track</button><span class="sp-mu"></span><span class="sp-trk-list"></span>';
      pa.after(bar);
    }
    if (pa.nextSibling !== bar) pa.after(bar);   // keep the row right under the shared Watch actions
    var tb = bar.querySelector('.sp-track'); paintTrack(tb, aid);
    tb.onclick = function (e) { e.stopPropagation(); toggleTrack(p, FIX[aid]); paintTrack(tb, aid); paintTrackedList(bar); };
    paintTrackedList(bar);
    if (!bar.querySelector('.sp-mu a, .sp-mu span')) {
      nextFixture(p).then(function (fx) {
        if (bar.getAttribute('data-aid') !== aid || !bar.isConnected) return;
        var mu = bar.querySelector('.sp-mu');
        if (fx) mu.innerHTML = '<a class="sp-pill sp-match" href="?visualMatch=' + encodeURIComponent(fx.id) + '" data-sp-match="' + E(fx.id) + '" data-sp-lg="' + E(fx.lg || '') + '">⚽ Matchup · ' + E(fx.matchup) + ' · ' + E(etT(fx.start)) + ' →</a>';
        else mu.innerHTML = '<span class="sp-pill sp-off" aria-disabled="true">No upcoming match listed</span>';
        addGoalNote(modal, p, fx);
      });
    } else addGoalNote(modal, p, FIX[aid]);
    labelSeason(modal, p);
  }

  function paintTrackedList(bar) {
    var el = bar.querySelector('.sp-trk-list'); if (!el) return;
    var L = tracked();
    var key = L.map(function (x) { return x.aid; }).join(',');
    if (el.getAttribute('data-k') === key) return;
    el.setAttribute('data-k', key);
    if (!L.length) { el.innerHTML = ''; return; }
    el.innerHTML = '<details class="sp-trk"><summary>Tracked on this device · ' + L.length + '</summary><div class="sp-trk-in">' + L.map(function (x) {
      return '<span class="sp-trk-r"><a href="#" class="sp-trk-p" data-sp-open="' + E(x.aid) + '" data-sp-name="' + E(x.name) + '" data-sp-team="' + E(x.team || '') + '">' + E(x.name) + '</a> <span class="mut sm">' + E(x.team || '') + (x.matchup ? ' · ' + E(x.matchup) : '') + '</span> <button type="button" class="sp-untrk" data-sp-untrack="' + E(x.aid) + '" aria-label="Stop tracking ' + E(x.name) + '">×</button></span>';
    }).join('') + '</div></details>';
  }

  function addGoalNote(modal, p, fx) {
    var k = modal.querySelector('.sl-kpi-grid .sl-kpi:last-child'); if (!k) return;
    var grid = k.parentElement;
    var note = grid.nextSibling && grid.nextSibling.classList && grid.nextSibling.classList.contains('sp-goal-note') ? grid.nextSibling : null;
    var ls = fx && fx.listing ? fx.listing : null;
    var shown = (k.querySelector('.v') || {}).textContent || '';
    var key = String(p.aid) + '|' + (ls ? ls.m.game : '') + '|' + shown;
    if (note && note.getAttribute('data-k') === key) return;
    if (!note) { note = document.createElement('div'); note.className = 'sp-goal-note'; grid.after(note); }
    note.setAttribute('data-k', key);
    var kl = k.querySelector('.k'); if (kl && !kl.getAttribute('data-sp')) { kl.setAttribute('data-sp', '1'); kl.title = 'Season-based anytime-goal model from the player profile'; }
    var h = '<b>Why the goal chances can differ</b> · <span class="sp-k">Profile ' + E(shown.trim()) + '</span> is the season-based model' + (p.p_goal != null ? ' (fair ' + E(am(p.p_goal)) + ')' : '') + ', not tied to one match.';
    if (ls) {
      var lp = Math.round(ls.p.p * 100);
      h += ' · <span class="sp-k">Likely Scorers ' + lp + '%</span> is the match model for <b>' + E(ls.m.matchup) + '</b> (' + E(etT(ls.m.start)) + ')' + (ls.p.price != null ? ', with book price ' + E(amOdds(ls.p.price)) : ', no book price posted yet') + '. It blends recent form with the market and this opponent.';
      var g10 = (ls.p.why || []).filter(function (w) { return /goals? in \d+ match/i.test(w); })[0];
      if (g10) h += ' Likely Scorers form line: "' + E(g10) + '".';
    } else h += ' This player is not on the current Likely Scorers list.';
    note.innerHTML = h;
  }

  function labelSeason(modal, p) {
    var k = modal.querySelector('.sl-kpi-grid .sl-kpi'); if (!k) return;
    var s = k.querySelector('.s'); if (!s || s.querySelector('.sp-szn')) return;
    var sS = p.est && p.est.s, wS = p.windows && p.windows.Season;
    if (sS && wS && sS.gp && wS.gp && sS.gp !== wS.gp) {
      var t = document.createElement('span'); t.className = 'sp-szn';
      t.textContent = ' · all competitions this season (' + wS.gp + ' in ' + String(p.lg || '').toUpperCase() + ')';
      s.appendChild(t);
    }
  }

  // open a match from the Matchup link
  function openMatch(gid, lg) {
    var has = function () { try { return (D.games || []).some(function (g) { return String(g.id) === String(gid); }); } catch (e) { return false; } };
    var go = function () { if (typeof openMatchModal === 'function') { openMatchModal(gid); window.scrollTo({ top: 0, behavior: 'auto' }); var r = document.getElementById('sl-modal-root'); if (r) r.scrollTop = 0; } };
    if (has()) { go(); return; }
    lgFile(lg).then(function (f) {
      var g = ((f && f.games) || []).filter(function (x) { return String(x.id) === String(gid); })[0];
      if (g) { try { D.games = D.games || []; if (!has()) D.games.push(Object.assign({ _lg: lg }, g)); } catch (e) {} go(); }
    });
  }
  document.addEventListener('click', function (e) {
    var t = e.target; if (!t || !t.closest) return;
    var a = t.closest('[data-sp-match]');
    if (a) { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); e.stopPropagation(); openMatch(a.getAttribute('data-sp-match'), a.getAttribute('data-sp-lg')); return; }
    var u = t.closest('[data-sp-untrack]');
    if (u) { e.preventDefault(); e.stopPropagation(); var id = u.getAttribute('data-sp-untrack'); var L = tracked().filter(function (x) { return String(x.aid) !== String(id); }); try { localStorage.setItem(TK, JSON.stringify(L)); } catch (x) {} var bar = u.closest('.sp-acts'); if (bar) { paintTrackedList(bar); var tb = bar.querySelector('.sp-track'); if (tb && bar.getAttribute('data-aid') === id) paintTrack(tb, id); } return; }
    var o = t.closest('[data-sp-open]');
    if (o) { e.preventDefault(); e.stopPropagation(); if (typeof openPlayerModal === 'function') openPlayerModal(o.getAttribute('data-sp-open'), o.getAttribute('data-sp-name'), o.getAttribute('data-sp-team')); return; }
  });
  window.addEventListener('storage', function (e) { if (e.key === TK) { var bar = document.querySelector('#sl-modal-root .sp-acts'); if (bar) { paintTrackedList(bar); var tb = bar.querySelector('.sp-track'); if (tb) paintTrack(tb, bar.getAttribute('data-aid')); } } });

  /* ---------------- 1) Results & Accuracy (bottom, collapsed) ---------------- */
  var GRADES = ['A+', 'A', 'A-', 'B+', 'B', 'B-', 'C+', 'C', 'C-', 'D+', 'D', 'F'];
  var CATS = [['goal', 'Anytime Goal'], ['ga', 'Goal or Assist'], ['ast', 'Assists'], ['sot', 'Shots on Target'], ['shots', 'Shots'], ['saves', 'Saves']];
  var RES_CAT = 'goal';
  function tallyCat(T, cat) {
    var cells = GRADES.map(function (g) { return { grade: g, hit: 0, miss: 0, void: 0, pending: 0 }; }), by = {};
    cells.forEach(function (c) { by[c.grade] = c; });
    Object.keys(T || {}).forEach(function (d) { var L = T[d] || {}; Object.keys(L).forEach(function (lg) { var G = (L[lg] || {})[cat] || {}; Object.keys(G).forEach(function (g) { var c = by[g], v = G[g]; if (!c || !v) return; c.hit += v[0] || 0; c.miss += v[1] || 0; c.void += v[2] || 0; c.pending += v[3] || 0; }); }); });
    var tot = { hit: 0, miss: 0, void: 0, pending: 0 };
    cells.forEach(function (c) { c.total = c.hit + c.miss; c.pct = pct(c.hit, c.total); tot.hit += c.hit; tot.miss += c.miss; tot.void += c.void; tot.pending += c.pending; });
    tot.total = tot.hit + tot.miss; tot.pct = pct(tot.hit, tot.total);
    return { cells: cells, total: tot };
  }
  function marketOf(title) {
    var m = String(title || '').match(/(Anytime Goal|Anytime Assist|Goal or Assist|Shots on Target|Shots|Assists|Saves)\b/);
    return m ? m[1] : 'Other';
  }
  function rec(w, l) { var n = w + l; return w + '-' + l + (n ? ' · ' + pct(w, n) + '%' : ''); }

  function buildResults() {
    if (document.getElementById('sp-results')) return;
    var host = document.querySelector('body > .w') || document.body;
    var foot = host.querySelector(':scope > footer');
    var box = document.createElement('div'); box.id = 'sp-results'; box.setAttribute('data-sl-public', '1');   // graded record stays visible to everyone, like other results sections
    if (foot) host.insertBefore(box, foot); else host.appendChild(box);
    Promise.all([
      getJSON(BLU + 'data/soccer_matchup_history/index.json'),
      getJSON('data/recaps/index.json'),
      scorers()
    ]).then(function (r) {
      var MH = r[0], RI = r[1], S = r[2];
      var days = ((RI && RI.days) || []).slice().sort();
      return Promise.all(days.map(function (d) { return getJSON('data/recaps/' + d + '.json'); })).then(function (recs) { draw(MH, recs.filter(Boolean), S, days); });
    });
    function draw(MH, recs, S, days) {
      var plays = [];
      recs.forEach(function (R) { (R.games || []).forEach(function (g) { (g.highlighted || []).forEach(function (m) { plays.push({ day: R.day, lg: g.lg, m: m }); }); }); });
      var W = plays.filter(function (x) { return x.m.result === 'win'; }).length, Ls = plays.filter(function (x) { return x.m.result === 'loss'; }).length, P = plays.length - W - Ls;
      var byMk = {}; plays.forEach(function (x) { var k = marketOf(x.m.title); var c = byMk[k] || (byMk[k] = { win: 0, loss: 0, pend: 0 }); if (x.m.result === 'win') c.win++; else if (x.m.result === 'loss') c.loss++; else c.pend++; });
      var pDays = plays.map(function (x) { return x.day; }).sort();
      var goal = MH && MH.tally ? tallyCat(MH.tally, 'goal') : null;
      var mhDays = MH && MH.days ? MH.days.slice().sort() : [];
      var sumBits = [];
      if (plays.length) sumBits.push('<span class="sp-bd ' + (W >= Ls ? 'hit' : 'miss') + '">Highlighted ' + rec(W, Ls) + '</span>');
      if (goal && goal.total.total) sumBits.push('<span class="sp-bd">Matchup Board · Anytime Goal ' + rec(goal.total.hit, goal.total.miss) + '</span>');
      if (S && S.bt && S.bt.n) sumBits.push('<span class="sp-bd">Likely Scorers backtest ' + Math.round(S.bt.hit * 100) + '% of ' + S.bt.n + '</span>');
      var h = '<details class="card sp-res" id="sp-resd"><summary><h2>📊 Results &amp; Accuracy</h2>' + (sumBits.join(' ') || '<span class="mut sm">Graded results load here</span>') + '</summary><div class="sp-in">';

      // Highlighted plays graded in the daily recaps
      h += '<div class="sp-sec"><div class="sp-h">🎯 Highlighted plays · graded in daily recaps' + (pDays.length ? ' · ' + E(dayT(pDays[0])) + ' – ' + E(dayT(pDays[pDays.length - 1])) : '') + '</div>';
      if (plays.length) {
        h += '<div class="sp-rg"><div class="sp-rc all"><span class="sp-g">All</span><div class="wl">' + W + '-' + Ls + (W + Ls ? '<small>' + pct(W, W + Ls) + '%</small>' : '') + '</div><div class="mut sm">' + (P ? P + ' pending' : '&nbsp;') + '</div></div>' +
          Object.keys(byMk).sort().map(function (k) { var c = byMk[k]; return '<div class="sp-rc"><span class="sp-g mk">' + E(k) + '</span><div class="wl">' + c.win + '-' + c.loss + (c.win + c.loss ? '<small>' + pct(c.win, c.win + c.loss) + '%</small>' : '') + '</div><div class="mut sm">' + (c.pend ? c.pend + ' pending' : '&nbsp;') + '</div></div>'; }).join('') + '</div>';
        var lastHl = days.length ? days[days.length - 1] : '';
        h += '<div class="mut sm">Wins-losses by market, from the saved daily recaps' + (lastHl ? ' (' + E(dayT(days[0])) + ' – ' + E(dayT(lastHl)) + ')' : '') + '. Each past day tab shows that day\'s Highlighted results.</div>';
      } else h += '<div class="mut sm">No graded Highlighted plays saved in the recaps yet.</div>';
      h += '</div>';

      // Matchup Board frozen grades
      h += '<div class="sp-sec" id="sp-mb"><div class="sp-h">📋 Matchup Board · results by frozen grade' + (mhDays.length ? ' · ' + E(dayT(mhDays[0])) + ' – ' + E(dayT(mhDays[mhDays.length - 1])) : '') + '</div><div id="sp-mb-in"></div></div>';

      // Likely Scorers backtest
      h += '<div class="sp-sec"><div class="sp-h">⚽ Likely Scorers · backtest</div>';
      if (S && S.bt && S.bt.n) h += '<div class="sp-rg"><div class="sp-rc all"><span class="sp-g mk">Listed players who scored</span><div class="wl">' + Math.round(S.bt.hit * 100) + '%<small>' + S.bt.n + ' backtested</small></div></div></div><div class="mut sm">Share of backtested Likely Scorers who scored. One overall figure is saved; there is no per-grade split for this list.</div>';
      else h += '<div class="mut sm">Backtest not available.</div>';
      h += '</div>';
      h += '<div class="mut sm sp-foot">Counts are hits-misses with hit rate. Matchup Board rows are graded against the grade frozen before kickoff; void = the player did not appear. Nothing here is recomputed after the fact.</div>';
      h += '</div></details>';
      box.innerHTML = h;
      drawMB(MH);
      box.querySelector('#sp-resd').addEventListener('toggle', function () { if (this.open) drawMB(MH); });
    }
    function drawMB(MH) {
      var el = document.getElementById('sp-mb-in'); if (!el) return;
      if (!MH || !MH.tally) { el.innerHTML = '<div class="mut sm">Matchup Board results are not available right now.</div>'; return; }
      var R = tallyCat(MH.tally, RES_CAT), T = R.total;
      var tabs = '<div class="sp-tabs" role="group" aria-label="Market">' + CATS.map(function (c) { return '<button type="button" class="sp-pill' + (c[0] === RES_CAT ? ' on' : '') + '" data-sp-cat="' + c[0] + '" aria-pressed="' + (c[0] === RES_CAT) + '">' + c[1] + '</button>'; }).join('') + '</div>';
      var cells = R.cells.map(function (c) { return '<div class="sp-rc' + (c.hit + c.miss + c.void + c.pending ? '' : ' z') + '"><span class="sp-g g' + c.grade[0] + '">' + c.grade + '</span><div class="wl">' + c.hit + '-' + c.miss + (c.pct != null ? '<small>' + c.pct + '%</small>' : '') + '</div><div class="mut sm">' + (c.void ? c.void + ' void' : '&nbsp;') + (c.pending ? ' · ' + c.pending + ' pending' : '') + '</div></div>'; }).join('');
      el.innerHTML = tabs + '<div class="sp-rg"><div class="sp-rc all"><span class="sp-g">All grades</span><div class="wl">' + T.hit + '-' + T.miss + (T.pct != null ? '<small>' + T.pct + '%</small>' : '') + '</div><div class="mut sm">' + (T.void ? T.void + ' void' : '&nbsp;') + '</div></div>' + cells + '</div>' +
        '<div class="mut sm">All competitions, all saved days. <a href="matchup-board.html">Open the Matchup Board →</a></div>';
      el.querySelectorAll('[data-sp-cat]').forEach(function (b) { b.onclick = function () { RES_CAT = b.getAttribute('data-sp-cat'); drawMB(MH); }; });
    }
  }

  /* ---------------- wiring ---------------- */
  var pend = 0;
  function tick() { clearTimeout(pend); pend = setTimeout(function () { labelRows(); enhanceModal(); }, 30); }
  function start() {
    buildResults();
    var root = document.getElementById('sl-modal-root');
    if (root) new MutationObserver(tick).observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
    var sc = document.getElementById('scor');
    if (sc) new MutationObserver(tick).observe(sc, { childList: true, subtree: true });
    tick();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
