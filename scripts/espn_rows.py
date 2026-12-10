#!/usr/bin/env python3
"""Real per-match player rows for leagues the box feed does not cover (PPCA-137).
Same public match-summary feed the engine already reads; same row layout as <league>_box.json:
  {"d": date, "c": league, "t": {"home": abbr, "away": abbr}, "p": {aid: [team, pos, started, name, g, a, sh, sot, sv, fc, yc, rc]}}
Failure-tolerant: any network/parse problem returns what it has (the caller keeps its existing behaviour)."""
import json, time, urllib.request, datetime as dt
from concurrent.futures import ThreadPoolExecutor

SITE = "https://site.api.espn.com/apis/site/v2/sports/soccer/%s"
SMAP = ["totalGoals", "goalAssists", "totalShots", "shotsOnTarget", "saves", "foulsCommitted", "yellowCards", "redCards"]
POS = {"G": "GK", "D": "DF", "M": "MF", "F": "FW"}

def _get(u, tries=3, timeout=15):
    for i in range(tries):
        try:
            req = urllib.request.Request(u, headers={"User-Agent": "Mozilla/5.0"})
            return json.loads(urllib.request.urlopen(req, timeout=timeout).read())
        except Exception:
            time.sleep(0.4 * (i + 1))
    return None

def posmap(a):
    a = (a or "").upper()
    if a in ("SUB", "S", ""): return ""
    if a in POS: return POS[a]
    if a.startswith("G"): return "GK"
    if "B" in a or a.startswith("CD") or a in ("LB", "RB", "SW"): return "DF"
    if "M" in a: return "MF"
    if "F" in a or "W" in a or a in ("ST", "CF"): return "FW"
    return a

def summary_rec(lg, eid):
    d = _get(SITE % lg + "/summary?event=" + str(eid))
    if not d: return None
    comp = (d.get("header") or {}).get("competitions", [{}])[0]
    rec = {"d": (comp.get("date") or "")[:10], "p": {}, "t": {}, "c": lg}
    for r in d.get("rosters", []):
        ab = (r.get("team") or {}).get("abbreviation", "?")
        rec["t"][r.get("homeAway")] = ab
        for p in r.get("roster", []):
            st = {s["name"]: s.get("value", 0) for s in p.get("stats", [])}
            if not st.get("appearances"): continue
            a = p["athlete"]
            rec["p"][a["id"]] = [ab, posmap((p.get("position") or {}).get("abbreviation")), 1 if p.get("starter") else 0,
                                 a.get("displayName", "")] + [st.get(k, 0) or 0 for k in SMAP]
    return rec if rec["p"] and rec["d"] and len(rec["t"]) == 2 else None

def fetch_league_rows(lg, since, years, workers=10, have=None):
    """Completed matches on/after `since` (YYYY-MM-DD) -> {eid: rec}. `have` = eids to skip."""
    have = have or set()
    eids = []
    for y in years:
        sb = _get(SITE % lg + "/scoreboard?dates=%d&limit=1000" % y) or {}
        for e in sb.get("events", []):
            if (e.get("status") or {}).get("type", {}).get("completed") and (e.get("date") or "")[:10] >= since and str(e["id"]) not in have:
                eids.append(str(e["id"]))
    out = {}
    with ThreadPoolExecutor(workers) as ex:
        for eid, rec in zip(eids, ex.map(lambda e: summary_rec(lg, e), eids)):
            if rec: out[eid] = rec
    return out, len(eids)

if __name__ == "__main__":
    import sys
    lg = sys.argv[1]; t = time.time()
    since = (dt.date.today() - dt.timedelta(days=300)).isoformat()
    rows, n = fetch_league_rows(lg, since, (2025, 2026))
    print(lg, "requested", n, "ok", len(rows), "players", sum(len(r["p"]) for r in rows.values()), "%.1fs" % (time.time() - t))

def gamelog_rows(aid, seasons=(2026, 2025)):
    """One player's real per-match stats from the public athlete game log (default club + competition per season).
    Used only to top up players with too little history in our own match feed (transfers from uncovered leagues).
    Rows carry no started/bench flag (st=None). Never raises."""
    out = []
    for yr in seasons:
        try:
            g = _get("https://site.web.api.espn.com/apis/common/v3/sports/soccer/athletes/%s/gamelog?season=%d" % (aid, yr), tries=2)
            if not g: continue
            names = g.get("names") or []
            ix = {n: i for i, n in enumerate(names)}
            evs = g.get("events") or {}
            for st in g.get("seasonTypes") or []:
                for c in st.get("categories") or []:
                    for e in c.get("events") or []:
                        ev = evs.get(e.get("eventId")) or {}
                        d = (ev.get("gameDate") or "")[:10]
                        s = e.get("stats") or []
                        if not d or len(s) < len(names): continue
                        def v(k):
                            try: return int(float(s[ix[k]]))
                            except Exception: return 0
                        out.append({"d": d, "t": (ev.get("team") or {}).get("abbreviation") or "", "lg": "gl", "pos": "", "st": None,
                                    "g": v("totalGoals"), "a": v("goalAssists"), "sh": v("totalShots"), "sot": v("shotsOnTarget"), "gl": 1})
        except Exception:
            continue
    return out
