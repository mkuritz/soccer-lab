/* Soccer Hub · Lineups sheet (display only).
   A "Lineups" pill on each Likely Scorers match opens an animated sheet: pitch + list of both squads, rich player cards,
   matchup context, sort/filter. Uses data/hub_rosters.json (squads + posted lineups, loaded on first open) and the
   data the hub already loads (scorers, player profiles, standings). Missing stats are hidden, never filled in. */
(function () {
  "use strict";
  const LU = { R: null, PR: null, load: null, live: {}, S: null, root: null, lastFocus: null };
  const POSG = ["GK", "DF", "MF", "FW"];
  const POSL = { GK: "Goalkeepers", DF: "Defenders", MF: "Midfielders", FW: "Forwards" };
  const g$ = (id) => document.getElementById(id);

  function posGroup(p) {
    p = String(p || "").toUpperCase();
    if (p === "GK" || p === "G" || p.startsWith("G")) return "GK";
    if (p === "DF" || p === "D" || p.startsWith("CD") || /^(LB|RB|SW|LWB|RWB)/.test(p)) return "DF";
    if (p === "MF" || p === "M" || /^(CM|DM|AM|LM|RM)/.test(p)) return "MF";
    if (p === "FW" || p === "F" || /^(CF|ST|LF|RF|SS|LW|RW|W)/.test(p)) return "FW";
    return "";
  }
  function xKey(slot, rowSize) {
    const s = String(slot || "").toUpperCase();
    if (/^(LB|LWB)$/.test(s)) return 0;
    if (/^(RB|RWB)$/.test(s)) return 4;
    if (s === "LM") return rowSize <= 2 ? 1 : 0;
    if (s === "RM") return rowSize <= 2 ? 3 : 4;
    if (/-L$/.test(s)) return 1;
    if (/-R$/.test(s)) return 3;
    return 2;
  }
  const initials = (n) => String(n || "?").trim().split(/\s+/).filter(Boolean).map((w, i, a) => (i === 0 || i === a.length - 1) ? w[0] : "").join("").toUpperCase().slice(0, 2) || "?";
  const surname = (n) => { const p = String(n || "").trim().split(/\s+/); return p.length > 1 ? p[p.length - 1] : p[0] || ""; };
  const pct = (x) => Math.round(x * 100) + "%";
  const am = (o) => (o > 0 ? "+" + o : String(o));
  const hasN = (v) => v != null && v !== "" && isFinite(Number(v));
  const f1 = (v) => Number(v).toFixed(1);

  /* ---------- data ---------- */
  function loadData() {
    if (LU.load) return LU.load;
    LU.load = Promise.all([j("data/hub_rosters.json", null), j("data/player_priors.json", {})]).then(([r, p]) => { LU.R = r; LU.PR = p || {}; });
    return LU.load;
  }
  function findClub(lg, id, abbr) {
    const T = (LU.R && LU.R.teams) || {};
    if (id && T[lg + ":" + id]) return T[lg + ":" + id];
    const all = Object.values(T);
    if (id) { const h = all.find((t) => String(t.id) === String(id)); if (h) return h; }
    const h2 = all.filter((t) => t.abbr === abbr && t.lg === lg);
    if (h2.length) return h2[0];
    const h3 = all.filter((t) => t.abbr === abbr);
    return h3.length === 1 ? h3[0] : null;
  }
  function parseLive(sm) {
    const out = {};
    for (const r of (sm && sm.rosters) || []) {
      const tm = r.team || {}, st = [], bn = [], names = {};
      for (const p of r.roster || []) {
        const a = p.athlete || {}, aid = String(a.id || "");
        if (!aid) continue;
        names[aid] = a.displayName || a.fullName || "";
        if (p.starter) st.push({ aid, slot: (p.position || {}).abbreviation || "", place: +p.formationPlace || 0 });
        else bn.push(aid);
      }
      if (st.length >= 11) out[String(tm.id || "")] = { id: String(tm.id || ""), abbr: tm.abbreviation || "", formation: r.formation || "", starters: st.slice(0, 11), bench: bn, names, live: true };
    }
    return out;
  }
  function lineupFor(gid, side) {
    const live = LU.live[gid] && LU.live[gid][String(side.id)];
    if (live) return live;
    const g = ((LU.R && LU.R.games) || {})[String(gid)];
    const t = g && g.teams && (g.teams[side.abbr] || Object.values(g.teams).find((x) => String(x.id) === String(side.id)));
    return t && (t.starters || []).length >= 11 ? t : null;
  }

  /* ---------- model ---------- */
  function buildSide(S, which) {
    const side = S[which], club = findClub(S.lg, side.id, side.abbr);
    const P = (window.SOC_PROFILES && window.SOC_PROFILES.players) || {};
    const lu = lineupFor(S.gid, side);
    const proj = !lu && club && club.last_xi && (club.last_xi.starters || []).length >= 11 ? club.last_xi : null;
    const xi = lu || proj || null;
    const st = new Map((xi ? xi.starters : []).map((s) => [String(s.aid), s]));
    const bench = new Set(lu ? (lu.bench || []).map(String) : []);
    const players = [];
    const seen = new Set();
    const mk = (base) => {
      const aid = String(base.aid);
      if (seen.has(aid)) return;
      seen.add(aid);
      const hub = P[aid] || null, pr = LU.PR[aid] || null, scI = S.scIdx[aid];
      const slot = st.get(aid);
      let status = "";
      if (lu) status = slot ? "Starting" : bench.has(aid) ? "Bench" : "Not in squad";
      else if (proj) status = slot ? "Projected" : "Squad";
      players.push({ aid, name: base.player, pos: posGroup(base.pos) || posGroup(slot && slot.slot), jersey: base.jersey || "", slot: slot ? slot.slot : "", place: slot ? slot.place : 0, status, hub, pr, sc: scIdx_get(S, aid), rank: scI == null ? 0 : scI + 1, team: which, abbr: side.abbr });
    };
    if (club) club.players.forEach(mk);
    if (xi) xi.starters.forEach((s) => { if (!seen.has(String(s.aid)) && xi.names && xi.names[s.aid]) mk({ aid: s.aid, player: xi.names[s.aid], pos: s.slot, jersey: "" }); });
    players.forEach(deriveStats.bind(null, S, which));
    return { which, side, club, lu, proj, xi, formation: xi && xi.formation || "", players, kind: lu ? (lu.live ? "live" : "posted") : proj ? "projected" : "squad" };
  }
  function scIdx_get(S, aid) { const i = S.scIdx[aid]; return i == null ? null : S.m.players[i]; }

  function deriveStats(S, which, pl) {
    const h = pl.hub, pr = pl.pr, w = h && h.windows || {}, sz = w.Season || null, l10 = w.L10 || null;
    pl.chance = pl.sc ? pl.sc.p : (h && hasN(h.p_goal) ? h.p_goal : null);
    pl.sot = sz && hasN(sz.sotpg) ? sz.sotpg : pr && hasN(pr.sotpg) ? pr.sotpg : null;
    pl.shots = sz && hasN(sz.shpg) ? sz.shpg : pr && hasN(pr.shpg) ? pr.shpg : null;
    pl.goals = sz && sz.gp ? sz.g : null;
    pl.assists = sz && sz.gp ? sz.a : null;
    pl.gp = sz && sz.gp ? sz.gp : null;
    pl.starts = sz && sz.gp ? sz.starts : null;
    pl.startPct = pl.gp ? pl.starts / pl.gp : pr && hasN(pr.st_l5) ? pr.st_l5 / 100 : null;
    pl.form = h && (h.this_szn || []).length ? h.this_szn.slice(-5) : [];
    pl.pk = !!((h && h.pk) || (pr && pr.pk));
    pl.sp = !!((h && h.sp_threat) || (pr && pr.sp_threat));
    pl.props = [];
    const px = (h && h.prices) || {};
    [["atg", "Anytime goal", "g_hit"], ["sot1", "1+ SOT", "sot1_hit"], ["sot2", "2+ SOT", "sot2_hit"], ["ga", "Goal or assist", "ga_hit"]].forEach(([k, lbl, hk]) => {
      const q = px[k];
      if (!q || !hasN(q.odds)) return;
      const rate = l10 && l10.gp ? `${l10[hk]}/${l10.gp} L10` : "";
      pl.props.push({ lbl, odds: q.odds, book: q.book || "", rate });
    });
    const oppAb = which === "away" ? S.home.abbr : S.away.abbr, dm = S.dm && S.dm[oppAb];
    const why = [];
    const hasOwn = !!(l10 && l10.gp) || !!(pr && pr.l5 && pr.l5[1]);
    if (!hasOwn && pl.sc && (pl.sc.why || []).length) pl.sc.why.slice(0, 3).forEach((x) => why.push(x));
    else {
      if (l10 && l10.gp) why.push(`scored in ${l10.g_hit} of last ${l10.gp}`);
      else if (pr && pr.l5 && pr.l5[1]) why.push(`scored in ${pr.l5[0]} of last ${pr.l5[1]}`);
      if (pl.pk) why.push("penalty taker");
      if (pl.sp) why.push("set-piece threat");
      if (pl.sc && hasN(pl.sc.price) && hasN(pl.sc.p) && typeof imp === "function") { const bk = imp(pl.sc.price); if (bk != null) why.push(`our ${pct(pl.sc.p)} vs book ${pct(bk)}`); }
      if (dm && pl.chance != null && pl.pos !== "GK") why.push(`opponent concedes ${f1(dm.ga)} per game (#${dm.rk} of ${dm.n} defense)`);
    }
    pl.why = why;
    let rate = pl.startPct, rl = "";
    if (rate != null) rl = rate >= 0.75 ? "regular starter" : rate >= 0.4 ? "rotation player" : "mostly a sub";
    const startsTxt = pl.gp ? `started ${pl.starts} of ${pl.gp}` : pr && hasN(pr.st_l5) ? `started ${pr.st_l5}% of last 5` : "";
    const j2 = (a, b) => [a, b].filter(Boolean).join(" · ");
    pl.role = pl.status === "Starting" ? j2("In today's XI", j2(rl, startsTxt))
      : pl.status === "Bench" ? j2("On the bench today", j2(rl, startsTxt)) + (pl.chance != null ? ". Chance shown is the pregame number" : "")
      : pl.status === "Not in squad" ? "Not in today's matchday squad, no minutes expected"
      : pl.status === "Projected" ? j2("Projected starter (started the last match)", j2(rl, startsTxt))
      : pl.status === "Squad" ? j2("Not in the last match's XI", j2(rl, startsTxt)) : j2(rl, startsTxt);
  }

  function rowsFor(sd) {
    const xi = sd.players.filter((p) => p.status === "Starting" || p.status === "Projected");
    if (!xi.length) return [];
    const gk = xi.filter((p) => p.pos === "GK"), rest = xi.filter((p) => p.pos !== "GK");
    const lines = /^\d(-\d)+$/.test(sd.formation) ? sd.formation.split("-").map(Number) : null;
    let rows;
    const ord = (p) => POSG.indexOf(p.pos) < 0 ? 2 : POSG.indexOf(p.pos);
    rest.sort((a, b) => ord(a) - ord(b) || a.place - b.place);
    if (lines && lines.reduce((a, b) => a + b, 0) === rest.length) {
      rows = []; let i = 0;
      lines.forEach((n) => { rows.push(rest.slice(i, i + n)); i += n; });
    } else rows = ["DF", "MF", "FW"].map((g) => rest.filter((p) => (p.pos || "MF") === g)).filter((r) => r.length);
    rows.forEach((r) => r.sort((a, b) => xKey(a.slot, r.length) - xKey(b.slot, r.length) || a.place - b.place));
    return [gk].concat(rows).filter((r) => r.length);
  }

  /* ---------- html ---------- */
  const statCls = (s) => ({ Starting: "st-start", Bench: "st-bench", "Not in squad": "st-out", Projected: "st-proj", Squad: "st-sq" }[s] || "");
  const sideColor = (w) => (w === "away" ? "lu-away" : "lu-home");
  function chanceHTML(p, big) {
    if (p.chance == null) return "";
    const muted = p.status === "Bench" || p.status === "Not in squad";
    return `<div class="lu-ch${muted ? " mu" : ""}${big ? " big" : ""}"><b>${pct(p.chance)}</b><small>${muted ? "pregame" : "to score"}</small></div>`;
  }
  function formHTML(p) {
    if (!p.form.length) return "";
    return `<div class="lu-form" aria-label="Last ${p.form.length} matches, goals"><span class="lu-lbl">Last ${p.form.length}</span>${p.form.map((x) => `<span class="lu-fm${x.g > 0 ? " g" : ""}" title="${esc((x.at || "") + (x.opp || ""))} ${esc((x.d || "").slice(5))}: ${x.g}G ${x.a}A">${x.g}</span>`).join("")}</div>`;
  }
  function cardHTML(p, opt) {
    opt = opt || {};
    const stats = [["SOT/g", hasN(p.sot) ? f1(p.sot) : null], ["Shots/g", hasN(p.shots) ? f1(p.shots) : null], ["Goals", p.goals], ["Assists", p.assists], ["Starts", p.gp ? `${p.starts}/${p.gp}` : null]].filter((x) => x[1] != null);
    const props = p.props.map((x) => `<span class="lu-prop"><i>${esc(x.lbl)}</i> <b>${am(x.odds)}</b>${x.book ? ` <em>${esc(x.book)}</em>` : ""}${x.rate ? ` <u>${esc(x.rate)}</u>` : ""}</span>`).join("");
    const top = p.rank ? `<span class="lu-top" title="Top ${p.rank} likely scorer in this match">★ #${p.rank} likely scorer</span>` : "";
    return `<article class="lu-card ${statCls(p.status)} ${sideColor(p.team)}${p.rank ? " is-top" : ""}${opt.sel ? " sel" : ""}" data-lu-card="${esc(p.aid)}" role="button" tabindex="0" aria-label="${esc(p.name)}, open profile">
      <div class="lu-c-hd"><div class="lu-av">${esc(initials(p.name))}${p.jersey ? `<span class="lu-num">${esc(p.jersey)}</span>` : ""}</div>
      <div class="lu-c-id"><div class="lu-c-name">${esc(p.name)}</div><div class="lu-c-sub">${p.pos ? `<span class="lu-pos">${p.pos}</span>` : ""}${p.status ? `<span class="lu-st ${statCls(p.status)}">${esc(p.status)}</span>` : ""}${top}</div></div>${chanceHTML(p)}</div>
      ${props ? `<div class="lu-props">${props}</div>` : ""}
      ${stats.length ? `<div class="lu-stats">${stats.map((x) => `<div><b>${esc(x[1])}</b><small>${x[0]}</small></div>`).join("")}</div>` : ""}
      ${formHTML(p)}
      ${p.role ? `<div class="lu-role"><span class="lu-lbl">Role</span> ${esc(p.role)}</div>` : ""}
      ${p.why.length ? `<div class="lu-why"><span class="lu-lbl">Why</span> ${esc(p.why.join(" · "))}</div>` : ""}
      ${opt.profile ? `<button type="button" class="lu-pill lu-prof" data-lu-open="${esc(p.aid)}">Open full profile ›</button>` : ""}
    </article>`;
  }
  function nodeHTML(p, S, i) {
    const dim = S.pos !== "all" && p.pos !== S.pos;
    return `<button type="button" class="lu-nd ${sideColor(p.team)}${p.rank ? " is-top" : ""}${S.sel === p.aid ? " sel" : ""}${dim ? " dim" : ""}" data-lu-node="${esc(p.aid)}" style="--i:${i}" aria-label="${esc(p.name)}${p.chance != null ? ", " + pct(p.chance) + " to score" : ""}">
      <span class="lu-nd-c">${p.jersey ? esc(p.jersey) : esc(initials(p.name))}${p.rank ? `<span class="lu-nd-star">★</span>` : ""}</span>
      <span class="lu-nd-n">${esc(surname(p.name))}</span>${p.chance != null ? `<span class="lu-nd-p">${pct(p.chance)}</span>` : ""}</button>`;
  }
  const passes = (p, S) => (S.pos === "all" || p.pos === S.pos) && (!S.starters || p.status === "Starting" || p.status === "Projected");
  function sorted(list, S) {
    const a = list.filter((p) => passes(p, S)).slice();
    const by = S.sort;
    a.sort((x, y) => {
      if (by === "num") return (parseInt(x.jersey, 10) || 999) - (parseInt(y.jersey, 10) || 999);
      if (by === "shots") return (x.shots == null) - (y.shots == null) || (y.shots || 0) - (x.shots || 0) || (y.chance || 0) - (x.chance || 0);
      if (by === "pos") return POSG.indexOf(x.pos) - POSG.indexOf(y.pos) || (y.chance || 0) - (x.chance || 0);
      return (x.chance == null) - (y.chance == null) || (y.chance || 0) - (x.chance || 0) || (parseInt(x.jersey, 10) || 999) - (parseInt(y.jersey, 10) || 999);
    });
    return a;
  }

  function ctxHTML(S) {
    const mp = S.mp, mk = (w, sd) => {
      const opp = w === "away" ? S.home : S.away, lam = mp ? (w === "away" ? mp.lamA : mp.lamH) : null, dm = S.dm && S.dm[opp.abbr];
      const ln = [];
      if (lam != null) ln.push(`<div><b>${lam}</b><small>expected goals</small></div>`);
      if (mp) ln.push(`<div><b>${Math.round((w === "away" ? mp.pA : mp.pH) * 100)}%</b><small>win chance</small></div>`);
      if (dm) ln.push(`<div class="${dm.sieve ? "warn" : ""}"><b>${f1(dm.ga)}</b><small>${esc(opp.abbr)} concede/g · #${dm.rk} of ${dm.n}</small></div>`);
      const kind = S.sides[w].kind, tag = kind === "live" || kind === "posted" ? "Confirmed XI" : kind === "projected" ? "Projected XI" : "Squad only";
      return `<div class="lu-ctx ${sideColor(w)}"><div class="lu-ctx-h">${sd.logo ? `<img src="${esc(LOGO64(sd.logo))}" alt="" width="22" height="22">` : ""}<b>${esc(sd.name || sd.abbr)}</b><span class="lu-st ${kind === "projected" ? "st-proj" : kind === "squad" ? "st-sq" : "st-start"}">${tag}${S.sides[w].formation ? " · " + esc(S.sides[w].formation) : ""}</span></div>${ln.length ? `<div class="lu-ctx-s">${ln.join("")}</div>` : ""}</div>`;
    };
    const tops = (S.m.players || []).slice(0, 3).map((p, i) => `<button type="button" class="lu-pill lu-toppl" data-lu-pick="${esc(p.aid)}">★ ${esc(p.player)} <b>${pct(p.p)}</b></button>`).join("");
    return `<div class="lu-ctx-row">${mk("away", S.away)}${mk("home", S.home)}</div>${tops ? `<div class="lu-tops"><span class="lu-lbl">Likely scorers</span>${tops}</div>` : ""}`;
  }
  function controlsHTML(S) {
    const sorts = [["chance", "Goal chance"], ["shots", "Shots"], ["num", "Number"], ["pos", "Position"]];
    const poss = [["all", "All"], ["GK", "GK"], ["DF", "DF"], ["MF", "MF"], ["FW", "FW"]];
    return `<div class="lu-ctl">
      <div class="lu-seg" role="group" aria-label="View"><button type="button" class="lu-pill${S.view === "pitch" ? " on" : ""}" data-lu-view="pitch">Pitch</button><button type="button" class="lu-pill${S.view === "list" ? " on" : ""}" data-lu-view="list">Player cards</button></div>
      <div class="lu-seg" role="group" aria-label="Sort"><span class="lu-lbl">Sort</span>${sorts.map(([v, l]) => `<button type="button" class="lu-pill${S.sort === v ? " on" : ""}" data-lu-sort="${v}">${l}</button>`).join("")}</div>
      <div class="lu-seg" role="group" aria-label="Position"><span class="lu-lbl">Position</span>${poss.map(([v, l]) => `<button type="button" class="lu-pill${S.pos === v ? " on" : ""}" data-lu-pos="${v}">${l}</button>`).join("")}</div>
      <div class="lu-seg"><button type="button" class="lu-pill${S.starters ? " on" : ""}" data-lu-starters="1" aria-pressed="${S.starters}">Starters only</button></div></div>`;
  }
  function allPlayers(S) { return S.sides.away.players.concat(S.sides.home.players); }
  function findP(S, aid) { return allPlayers(S).find((p) => p.aid === aid); }

  function pitchHTML(S) {
    const half = (w) => {
      const sd = S.sides[w], rows = rowsFor(sd);
      if (!rows.length) return `<div class="lu-half ${sideColor(w)} empty"><div class="lu-nolu">No ${w === "away" ? "away" : "home"} XI available yet. Full squad is below.</div></div>`;
      const ordered = w === "away" ? rows : rows.slice().reverse();
      let i = 0;
      return `<div class="lu-half ${sideColor(w)}">${ordered.map((r) => `<div class="lu-row">${(w === "away" ? r : r).map((p) => nodeHTML(p, S, i++)).join("")}</div>`).join("")}</div>`;
    };
    const note = [S.sides.away, S.sides.home].some((s) => s.kind === "projected") ? `<div class="lu-note">Projected XI is each club's starting lineup from its last match. It updates to the confirmed XI as soon as lineups are posted.</div>` : "";
    const strips = ["away", "home"].map((w) => {
      const sd = S.sides[w], rest = sorted(sd.players.filter((p) => p.status !== "Starting" && p.status !== "Projected"), S);
      if (!rest.length) return "";
      const grp = (st, ttl) => { const a = rest.filter((p) => st.includes(p.status)); return a.length ? `<div class="lu-strip-h">${ttl} <span>${a.length}</span></div><div class="lu-strip">${a.map((p) => `<button type="button" class="lu-chipp ${statCls(p.status)}${S.sel === p.aid ? " sel" : ""}${p.rank ? " is-top" : ""}" data-lu-node="${esc(p.aid)}"><span class="lu-chipp-av">${esc(initials(p.name))}</span><span class="lu-chipp-n">${esc(p.name)}</span><span class="lu-pos">${p.pos || ""}</span>${p.chance != null ? `<b>${pct(p.chance)}</b>` : ""}</button>`).join("")}</div>` : ""; };
      return `<section class="lu-bn ${sideColor(w)}"><h4>${esc(S[w].name || S[w].abbr)}</h4>${grp(["Bench"], "Bench")}${grp(["Not in squad"], "Not in squad")}${grp(["Squad"], "Squad")}</section>`;
    }).join("");
    const sel = findP(S, S.sel) || sorted(allPlayers(S), { ...S, pos: "all", starters: false, sort: "chance" })[0];
    return `<div class="lu-main"><div class="lu-pitchwrap"><div class="lu-pitch"><div class="lu-pl-tag a">${esc(S.away.abbr)}</div>${half("away")}<div class="lu-mid"></div>${half("home")}<div class="lu-pl-tag h">${esc(S.home.abbr)}</div></div>${note}</div>
      <aside class="lu-side"><div class="lu-side-h">Player card</div>${sel ? cardHTML(sel, { profile: true }) : `<div class="lu-empty">Tap a player on the pitch.</div>`}</aside></div>
      <div class="lu-bench">${strips}</div>`;
  }
  function listHTML(S) {
    const tabs = `<div class="lu-seg lu-tabs" role="group" aria-label="Team">${["away", "home"].map((w) => `<button type="button" class="lu-pill ${sideColor(w)}${S.tm === w ? " on" : ""}" data-lu-tm="${w}">${esc(S[w].name || S[w].abbr)} <span>${S.sides[w].players.length}</span></button>`).join("")}</div>`;
    const sd = S.sides[S.tm], list = sorted(sd.players, S);
    let body;
    if (S.sort === "pos") body = POSG.concat([""]).map((g) => { const a = list.filter((p) => (p.pos || "") === g); return a.length ? `<h4 class="lu-grp">${POSL[g] || "Other"} <span>${a.length}</span></h4><div class="lu-grid">${a.map((p) => cardHTML(p)).join("")}</div>` : ""; }).join("");
    else body = `<div class="lu-grid">${list.map((p) => cardHTML(p)).join("")}</div>`;
    const hidden = sd.players.length - list.length;
    return `${tabs}${hidden > 0 ? `<div class="lu-note">Filters are on: ${hidden} of ${sd.players.length} players hidden. Tap All and clear Starters only to see everyone.</div>` : ""}${list.length ? body : `<div class="lu-empty">No players match these filters.</div>`}`;
  }
  function sheetHTML(S) {
    const a = S.away, h = S.home;
    const lbl = [S.sides.away, S.sides.home].every((s) => s.kind === "posted" || s.kind === "live") ? "Confirmed lineups" : [S.sides.away, S.sides.home].some((s) => s.kind === "projected") ? "Lineups not posted yet" : "Squad lists";
    return `<div class="lu-sheet" role="dialog" aria-modal="true" aria-label="Lineups ${esc(S.m.matchup)}">
      <header class="lu-hd"><div class="lu-hd-t"><div class="lu-hd-m">${a.logo ? `<img src="${esc(LOGO64(a.logo))}" alt="" width="30" height="30">` : ""}<h3>${esc(a.name || a.abbr)} <i>at</i> ${esc(h.name || h.abbr)}</h3>${h.logo ? `<img src="${esc(LOGO64(h.logo))}" alt="" width="30" height="30">` : ""}</div>
        <div class="lu-hd-s">${esc(et(S.m.start))}${S.comp ? " · " + esc(S.comp) : ""} · <span class="lu-flag">${lbl}</span>${S.liveAt ? ` <span class="mut">checked ${esc(S.liveAt)}</span>` : ""}</div></div>
        <button type="button" class="lu-x" data-lu-close="1" aria-label="Close lineups">×</button></header>
      <div class="lu-body">${ctxHTML(S)}${controlsHTML(S)}<div class="lu-view lu-v-${S.view}" id="lu-view">${S.view === "pitch" ? pitchHTML(S) : listHTML(S)}</div></div></div>`;
  }

  /* ---------- state + render ---------- */
  function render(keepScroll) {
    const S = LU.S; if (!S || !LU.root) return;
    S.sides = { away: buildSide(S, "away"), home: buildSide(S, "home") };
    const body = LU.root.querySelector(".lu-body"), top = body ? body.scrollTop : 0;
    LU.root.innerHTML = `<div class="lu-scrim" data-lu-close="1"></div>${sheetHTML(S)}`;
    const nb = LU.root.querySelector(".lu-body"); if (nb && keepScroll) nb.scrollTop = top;
  }
  function openSheet(gid, lg) {
    const sc = (window.SC || SC), M = sc && sc.leagues && (sc.leagues[lg] || {}).matches || [], m = M.find((x) => String(x.game) === String(gid));
    if (!m) return;
    const [aab, hab] = String(m.matchup).split("@").map((x) => x.trim());
    const gm = ((typeof D !== "undefined" && D.games) || []).find((x) => String(x.id) === String(gid));
    const side = (ab, g) => g ? { id: g.id, abbr: g.abbr, name: g.name, logo: g.logo } : { id: "", abbr: ab, name: ab, logo: "" };
    const S = { gid: String(gid), lg, m, away: side(aab, gm && gm.away), home: side(hab, gm && gm.home), view: "pitch", tm: "away", sort: "chance", pos: "all", starters: false, sel: "", scIdx: {}, comp: "", liveAt: "" };
    (m.players || []).forEach((p, i) => { S.scIdx[String(p.aid)] = i; });
    try { S.dm = defMap(lg); } catch (e) { S.dm = null; }
    try { if (gm) S.mp = calcMatchPoisson(Object.assign({ _lg: lg }, gm)); } catch (e) { S.mp = null; }
    const cm = ((window.SOC_PROFILES || {}).comp_meta || {})[lg]; S.comp = cm && cm.name || "";
    const root = LU.root = LU.root || (function () { const r = document.createElement("div"); r.id = "lu-root"; r.className = "lu-root"; document.body.appendChild(r); return r; })();
    LU.S = S; LU.lastFocus = document.activeElement;
    root.innerHTML = `<div class="lu-scrim" data-lu-close="1"></div><div class="lu-sheet loading"><div class="lu-ld">Loading lineups…</div></div>`;
    root.classList.add("open"); document.body.classList.add("lu-lock");
    loadData().then(() => {
      if (LU.S !== S) return;
      if (!LU.R) { root.querySelector(".lu-ld").textContent = "Lineups are not available right now."; return; }
      const sd0 = ["away", "home"].map((w) => { const c = findClub(lg, S[w].id, S[w].abbr); if (c) { S[w].id = S[w].id || c.id; S[w].name = S[w].name || c.name; } return c; });
      render(false);
      const top1 = (m.players || [])[0]; if (top1) { S.sel = String(top1.aid); render(true); }
      const bt = root.querySelector(".lu-close,.lu-x"); if (bt) bt.focus({ preventScroll: true });
      liveCheck(S);
    });
  }
  function liveCheck(S) {
    if (typeof LV_API !== "function") return;
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 7000);
    fetch(LV_API(S.lg, "summary?event=" + S.gid), { signal: ctl.signal }).then((r) => (r.ok ? r.json() : null)).then((sm) => {
      clearTimeout(t);
      const L = parseLive(sm); if (!Object.keys(L).length || LU.S !== S) return;
      LU.live[S.gid] = L;
      S.liveAt = new Date().toLocaleTimeString("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" }) + " ET";
      render(true);
    }).catch(() => {});
  }
  function closeSheet() {
    if (!LU.root) return;
    LU.root.classList.remove("open"); document.body.classList.remove("lu-lock");
    const r = LU.root; LU.S = null;
    setTimeout(() => { if (!LU.S) r.innerHTML = ""; }, 320);
    if (LU.lastFocus && LU.lastFocus.focus) try { LU.lastFocus.focus({ preventScroll: true }); } catch (e) {}
  }
  function openProfile(aid) {
    const S = LU.S, p = S && findP(S, aid); if (!p) return;
    if (typeof openPlayerModal === "function") openPlayerModal(p.aid, p.name, p.abbr);
  }

  document.addEventListener("click", (e) => {
    const t = e.target;
    const b = t.closest && t.closest("[data-lu-game]");
    if (b) { e.preventDefault(); e.stopPropagation(); openSheet(b.getAttribute("data-lu-game"), b.getAttribute("data-lu-lg")); return; }
    if (!LU.S || !LU.root || !LU.root.contains(t)) return;
    const S = LU.S, c = (s) => t.closest(s);
    let el;
    if (c("[data-lu-close]")) { closeSheet(); return; }
    if ((el = c("[data-lu-open]"))) { e.stopPropagation(); openProfile(el.getAttribute("data-lu-open")); return; }
    if ((el = c("[data-lu-view]"))) S.view = el.getAttribute("data-lu-view");
    else if ((el = c("[data-lu-sort]"))) S.sort = el.getAttribute("data-lu-sort");
    else if ((el = c("[data-lu-pos]"))) S.pos = el.getAttribute("data-lu-pos");
    else if (c("[data-lu-starters]")) S.starters = !S.starters;
    else if ((el = c("[data-lu-tm]"))) S.tm = el.getAttribute("data-lu-tm");
    else if ((el = c("[data-lu-pick]"))) { S.sel = el.getAttribute("data-lu-pick"); const p = findP(S, S.sel); if (S.view === "list") { S.view = "pitch"; } if (p) S.tm = p.team; }
    else if ((el = c("[data-lu-node]"))) { S.sel = el.getAttribute("data-lu-node"); const p = findP(S, S.sel); if (p) S.tm = p.team; }
    else if ((el = c("[data-lu-card]"))) { e.stopPropagation(); openProfile(el.getAttribute("data-lu-card")); return; }
    else return;
    render(true);
    if (el && el.hasAttribute("data-lu-node") && window.matchMedia("(max-width:900px)").matches) { const sd = LU.root.querySelector(".lu-side"); if (sd) sd.scrollIntoView({ behavior: "smooth", block: "nearest" }); }
  }, true);
  document.addEventListener("keydown", (e) => {
    if (!LU.S) return;
    if (e.key === "Escape") { if (!(g$("sl-modal-root") && g$("sl-modal-root").classList.contains("open"))) closeSheet(); return; }
    if ((e.key === "Enter" || e.key === " ") && e.target.matches && e.target.matches("[data-lu-card]")) { e.preventDefault(); openProfile(e.target.getAttribute("data-lu-card")); }
  }, true);
  window.__LU = LU;
  window.__LU_OPEN = openSheet;
})();
