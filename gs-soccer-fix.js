/* Soccer Hub Game Script display fixes (preview). Display only: reads the published match projections
   (betlab data/games_soccer.json, proj.a = away, proj.h = home) and fills the script text that was written
   with blank placeholders ("Projected Goals —–—", "(— vs — projected xG)"). Adds match dates to game cards
   and to the 5-Pillar rows, and keeps the matchup scripts in kickoff order. No data, pick or price changes. */
(function () {
  "use strict";
  if (window.SLGSSoccerFix) return; window.SLGSSoccerFix = true;
  var BL = "https://betlab.sportslabshq.com/";
  var BYID = {}, BYPAIR = {}, TIMES = [], timer = null, busy = false;
  var PH = "[\\s—–-]*";
  function pair(a, h) { return String(a || "").trim().toUpperCase() + "|" + String(h || "").trim().toUpperCase(); }
  function fmt(v) { return typeof v === "number" && isFinite(v) ? v.toFixed(2) : null; }
  function dt(t, withTime) {
    var d = new Date(t); if (!t || isNaN(d)) return "";
    var o = { weekday: "short", month: "short", day: "numeric", timeZone: "America/New_York" };
    if (withTime) { o.hour = "numeric"; o.minute = "2-digit"; }
    return d.toLocaleString("en-US", o) + (withTime ? " ET" : "");
  }
  function load() {
    return fetch(BL + "data/games_soccer.json?t=" + Math.floor(Date.now() / 3e5)).then(function (r) { return r.ok ? r.json() : []; }).catch(function () { return []; })
      .then(function (gs) {
        (Array.isArray(gs) ? gs : []).forEach(function (g) {
          var p = g && g.proj || {}, a = fmt(typeof p.a === "number" ? p.a : p.ga), h = fmt(typeof p.h === "number" ? p.h : p.gh);
          var rec = { a: a, h: h, time: g.time, away: g.away, home: g.home };
          if (g.id != null) BYID[String(g.id)] = rec;
          BYPAIR[pair(g.away, g.home)] = rec; BYPAIR[pair(g.home, g.away)] = rec;   /* prop rows list the player's team first */
          if (g.time) TIMES.push(rec);
        });
      });
  }
  function fixText(s, rec) {
    var A = rec && rec.a, H = rec && rec.h;
    var goals = A && H ? A + "–" + H : "not available yet";
    var xg = A && H ? "(" + A + " vs " + H + " projected goals)" : "(projected goals not available yet)";
    s = s.replace(new RegExp("Projected Goals" + PH + "·", "g"), "Projected Goals " + goals + " ·");
    s = s.replace(new RegExp("Projected" + PH + "\\.", "g"), "Projected " + goals + ".");
    s = s.replace(new RegExp("\\(" + PH + "vs" + PH + "projected xG\\)", "g"), xg);
    return s;
  }
  function walkText(root, rec) {
    var w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null), n, list = [];
    while ((n = w.nextNode())) if (/Projected|projected xG/.test(n.nodeValue)) list.push(n);
    list.forEach(function (t) { var v = fixText(t.nodeValue, rec); if (v !== t.nodeValue) t.nodeValue = v; });
  }
  function cardRec(card) {
    var h = card.querySelector("h3"); var m = h && /^\s*(\S+)\s*@\s*(\S+)\s*$/.exec(h.textContent || "");
    return m ? BYPAIR[pair(m[1], m[2])] || null : null;
  }
  function fixCards(root) {
    var grid = root.querySelector(".slgs-grid"); if (!grid) return;
    var cards = Array.prototype.slice.call(grid.querySelectorAll(":scope > .slgs-card"));
    cards.forEach(function (card) {
      var rec = cardRec(card);
      walkText(card, rec);
      var meta = card.querySelector(".slgs-meta");
      if (meta && rec && rec.time && !meta.dataset.sld) {
        var full = dt(rec.time, true);
        if (full) { var lg = (meta.textContent.split(" · ").slice(1).join(" · ") || "").trim(); meta.textContent = (new Date(rec.time) < new Date() ? "Started · " : "") + full + (lg ? " · " + lg : ""); meta.dataset.sld = "1"; }
      }
      if (rec && rec.time) card.dataset.slt = rec.time;
    });
    var sorted = cards.slice().sort(function (x, y) { return String(x.dataset.slt || "9").localeCompare(String(y.dataset.slt || "9")); });
    if (sorted.some(function (c, i) { return c !== cards[i]; })) sorted.forEach(function (c) { grid.appendChild(c); });
  }
  function rowTime(row) {
    var spans = row.querySelectorAll("b + span");
    for (var i = 0; i < spans.length; i++) {
      var m = /^\s*(\S+)\s+vs\s+(\S+)\s*$/.exec(spans[i].textContent || "");
      if (m) { var rec = BYPAIR[pair(m[1], m[2])]; if (rec) return rec.time; }
    }
    return null;
  }
  function fixProps(root) {
    root.querySelectorAll(".slgs-prow").forEach(function (row) {
      if (row.querySelector(".slgs-sldate")) return;
      var t = rowTime(row); if (!t) return;
      var host = row.querySelector("div > div"); if (!host) return;
      var chip = document.createElement("span");
      chip.className = "slgs-sldate";
      chip.style.cssText = "display:inline-block;margin-left:6px;padding:2px 8px;border-radius:999px;background:#141a30;border:1px solid #262e4d;color:#cbd5e1;font-size:11px;font-weight:700;white-space:nowrap";
      chip.textContent = dt(t, true);
      host.appendChild(chip);
    });
  }
  function apply() {
    var root = document.getElementById("sl-gs"); if (!root || busy) return;
    busy = true; try { fixCards(root); fixProps(root); } finally { busy = false; }
  }
  function schedule() { clearTimeout(timer); timer = setTimeout(apply, 60); }
  function start() {
    var root = document.getElementById("sl-gs"); if (!root) return;
    load().then(function () { apply(); new MutationObserver(schedule).observe(root, { childList: true, subtree: true }); });
  }
  document.readyState === "loading" ? document.addEventListener("DOMContentLoaded", start) : start();
})();
