#!/usr/bin/env python3
"""Build data/hub_rosters.json for the Soccer Hub Lineups sheet (display only, no scheduled job).

  teams : every club's first-team squad (aid, name, position group, jersey) plus, for clubs on the
          upcoming slate, the starting XI of their most recent finished match (used as the labeled
          "projected XI" when today's lineup is not posted yet).
  games : confirmed starters (with formation and slot labels) and bench for matches kicking off
          within the next ~30 hours or that started in the last few hours. A side is only recorded
          once its starting XI (11) is posted.

The served file carries display fields only. The page also re-checks lineups live when opened.
"""
from __future__ import annotations

import argparse, copy, glob, json, os, sys, time
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timedelta, timezone
from urllib.request import Request, urlopen

UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
SITE = "https://site.api.espn.com/apis/site/v2/sports/soccer/%s"
POS = {"G": "GK", "D": "DF", "M": "MF", "F": "FW"}
SKIP = {"hub_profiles.json", "player_priors.json", "scorers.json", "high_hurdles.json", "meta.json",
        "injuries_manual.json", "hub_rosters.json"}


def get_json(url, timeout=25, retries=3):
    last = None
    for i in range(retries):
        try:
            with urlopen(Request(url, headers={"User-Agent": UA, "Accept": "application/json"}), timeout=timeout) as r:
                return json.loads(r.read().decode("utf-8"))
        except Exception as e:  # noqa: BLE001
            last = e
            time.sleep(0.4 * (2 ** i))
    raise last


def posmap(a):
    a = (a or "").upper()
    if a in POS:
        return POS[a]
    if a.startswith("G"):
        return "GK"
    if "B" in a or a.startswith("CD") or a in ("SW",):
        return "DF"
    if "M" in a:
        return "MF"
    if "F" in a or "W" in a or a in ("ST", "CF"):
        return "FW"
    return ""


def collect(data_dir):
    teams, games = {}, []
    for path in sorted(glob.glob(os.path.join(data_dir, "*.json"))):
        name = os.path.basename(path)
        if name in SKIP:
            continue
        try:
            d = json.load(open(path))
        except Exception:  # noqa: BLE001
            continue
        if not isinstance(d, dict) or ("games" not in d and "standings" not in d):
            continue
        lg = name[:-5]
        for g in d.get("games") or []:
            sides = {}
            for side in ("away", "home"):
                t = g.get(side) or {}
                tid, ab = str(t.get("id") or ""), (t.get("abbr") or "").strip()
                if tid or ab:
                    teams[f"{lg}:{tid or ab}"] = {"lg": lg, "id": tid, "abbr": ab, "name": t.get("name") or ab}
                    sides[side] = {"id": tid, "abbr": ab}
            if g.get("id") and sides:
                games.append({"id": str(g["id"]), "lg": lg, "time": g.get("date") or "", "sides": sides})
        for s in d.get("standings") or []:
            tid, ab = str(s.get("id") or ""), (s.get("team") or "").strip()
            if tid or ab:
                teams.setdefault(f"{lg}:{tid or ab}", {"lg": lg, "id": tid, "abbr": ab, "name": s.get("name") or ab})
    return teams, games


def fetch_squad(meta):
    try:
        p = get_json(SITE % meta["lg"] + "/teams/%s/roster" % meta["id"])
    except Exception as e:  # noqa: BLE001
        return meta, None, str(e)
    out, seen = [], set()
    for a in p.get("athletes") or []:
        aid = str(a.get("id") or "")
        if not aid or aid in seen:
            continue
        seen.add(aid)
        out.append({"aid": aid, "player": a.get("displayName") or a.get("fullName") or "",
                    "pos": posmap((a.get("position") or {}).get("abbreviation")),
                    "jersey": str(a.get("jersey") or "").strip()})
    t = p.get("team") or {}
    return meta, {"lg": meta["lg"], "id": str(t.get("id") or meta["id"]), "abbr": t.get("abbreviation") or meta["abbr"],
                  "name": t.get("displayName") or meta["name"], "players": out}, (None if out else "empty")


def parse_rosters(summary, need_xi=True):
    """-> {abbr: {id, abbr, formation, starters:[{aid,slot}], bench:[aid]}} only for sides with >= 11 starters."""
    res = {}
    for r in summary.get("rosters") or []:
        team = r.get("team") or {}
        st, bn = [], []
        for p in r.get("roster") or []:
            aid = str((p.get("athlete") or {}).get("id") or "")
            if not aid:
                continue
            if p.get("starter"):
                st.append({"aid": aid, "slot": (p.get("position") or {}).get("abbreviation") or "",
                           "place": int(p.get("formationPlace") or 0)})
            else:
                bn.append(aid)
        if len(st) >= 11 or not need_xi:
            ab = team.get("abbreviation") or str(team.get("id") or "")
            res[ab] = {"id": str(team.get("id") or ""), "abbr": ab, "formation": r.get("formation") or "",
                       "starters": st[:11], "bench": bn}
    return res


def fetch_game(g):
    try:
        s = get_json(SITE % g["lg"] + "/summary?event=" + g["id"])
        return g, parse_rosters(s)
    except Exception:  # noqa: BLE001
        return g, {}


def fetch_last_xi(meta):
    """Starting XI from the club's most recent finished match (any competition)."""
    try:
        sc = get_json(SITE % "all" + "/teams/%s/schedule" % meta["id"])
        done = []
        for e in sc.get("events") or []:
            c = (e.get("competitions") or [{}])[0]
            if ((c.get("status") or {}).get("type") or {}).get("state") == "post":
                done.append((e.get("date") or "", str(e.get("id")), ((e.get("league") or {}).get("slug") or "")))
        if not done:
            return meta, None
        d, eid, slug = sorted(done)[-1]
        s = get_json(SITE % (slug or meta["lg"]) + "/summary?event=" + eid)
        for ab, t in parse_rosters(s).items():
            if t["id"] == str(meta["id"]):
                return meta, {"date": d[:10], "formation": t["formation"], "starters": t["starters"]}
    except Exception:  # noqa: BLE001
        pass
    return meta, None


# Verified club moves; applied to both fresh and cached squads. Historical lineups are left as recorded.
CLUB_OVERRIDES = [
    {"aid": "282564", "player": "Lorenzo Lucca", "pos": "FW", "jersey": "23",
     "from_id": "114", "to_id": "3263", "since": "2026-12-30", "until": "2027-06-30"},
]


def apply_club_overrides(rosters, now=None):
    day = ((now or datetime.now(timezone.utc)).astimezone(timezone.utc) - timedelta(hours=5)).date().isoformat()
    try:
        from zoneinfo import ZoneInfo
        day = (now or datetime.now(timezone.utc)).astimezone(ZoneInfo("America/New_York")).date().isoformat()
    except Exception:  # noqa: BLE001
        pass
    for o in CLUB_OVERRIDES:
        if not (o["since"] <= day <= o["until"]):
            continue
        for key, r in list(rosters.items()):
            tid = str(r.get("id") or "")
            if tid not in (o["from_id"], o["to_id"]):
                continue
            players = r.get("players") or []
            if tid == o["from_id"]:
                if any(str(p.get("aid")) == o["aid"] for p in players):
                    # Gap fallbacks can share a squad object between competitions: don't edit it in place.
                    rosters[key] = dict(r, players=[p for p in players if str(p.get("aid")) != o["aid"]])
            else:
                entry = {k: o[k] for k in ("aid", "player", "pos", "jersey")}
                found = [p for p in players if str(p.get("aid")) == o["aid"]]
                if not found:
                    rosters[key] = dict(r, players=list(players) + [entry])
                elif not str(found[0].get("jersey") or "").strip():
                    rosters[key] = dict(r, players=[dict(p, jersey=o["jersey"]) if str(p.get("aid")) == o["aid"] else p
                                                    for p in players])
    return rosters


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--data-dir", default=os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "data"))
    ap.add_argument("--out", default="")
    ap.add_argument("--workers", type=int, default=10)
    ap.add_argument("--full", action="store_true", help="refetch every squad even if the saved ones are fresh")
    a = ap.parse_args()
    dd = os.path.abspath(a.data_dir)
    out = os.path.abspath(a.out or os.path.join(dd, "hub_rosters.json"))
    teams_meta, games = collect(dd)
    now = datetime.now(timezone.utc)

    def ko(g):
        try:
            return datetime.fromisoformat(g["time"].replace("Z", "+00:00"))
        except Exception:  # noqa: BLE001
            return None

    near = [g for g in games if ko(g) and now - timedelta(hours=6) <= ko(g) <= now + timedelta(hours=30)]
    week = [g for g in games if ko(g) and now - timedelta(hours=6) <= ko(g) <= now + timedelta(days=7)]
    metas = [m for m in teams_meta.values() if m["id"]]
    print("clubs", len(metas), "games", len(games), "near", len(near), flush=True)

    prev = {}
    try:
        prev = json.load(open(out))
    except Exception:  # noqa: BLE001
        pass
    rosters, gaps = {}, []
    fresh = False
    try:
        sa = datetime.strptime(prev.get("squads_at", ""), "%Y-%m-%dT%H:%MZ").replace(tzinfo=timezone.utc)
        fresh = prev.get("teams") and not a.full and now - sa < timedelta(hours=20)
    except Exception:  # noqa: BLE001
        fresh = False
    squads_at = prev.get("squads_at") if fresh else now.strftime("%Y-%m-%dT%H:%MZ")
    if fresh:
        rosters = copy.deepcopy(prev["teams"])                    # squads change rarely: reuse for up to 20h, refresh XIs below
        print("reusing squads from", prev.get("squads_at"), len(rosters), flush=True)
    else:
        with ThreadPoolExecutor(max_workers=a.workers) as ex:
            for f in as_completed([ex.submit(fetch_squad, m) for m in metas]):
                m, p, err = f.result()
                if p and p["players"]:
                    rosters[f"{m['lg']}:{p['id']}"] = p
                else:
                    gaps.append((m, err))
    by_id = {}
    for r in rosters.values():
        by_id.setdefault(r["id"], r)
    for m, err in gaps[:]:
        if m["id"] in by_id:                      # a competition whose club list errors: reuse the same club's list
            r = dict(by_id[m["id"]]); r["lg"] = m["lg"]
            rosters[f"{m['lg']}:{m['id']}"] = r
            gaps.remove((m, err))
    print("squads", len(rosters), "unresolved", [(m["lg"], m["abbr"], e) for m, e in gaps], flush=True)

    gmap = {}
    with ThreadPoolExecutor(max_workers=a.workers) as ex:
        for f in as_completed([ex.submit(fetch_game, g) for g in near]):
            g, sides = f.result()
            if sides:
                gmap[g["id"]] = {"lg": g["lg"], "time": g["time"], "teams": sides}
    print("games with posted lineups", len(gmap), flush=True)

    want = {}
    for g in week:
        for s in g["sides"].values():
            if s["id"]:
                want[s["id"]] = {"lg": g["lg"], "id": s["id"], "abbr": s["abbr"]}
    n = 0
    with ThreadPoolExecutor(max_workers=a.workers) as ex:
        for f in as_completed([ex.submit(fetch_last_xi, m) for m in want.values()]):
            m, x = f.result()
            if not x:
                continue
            for r in rosters.values():
                if r["id"] == m["id"]:
                    r["last_xi"] = x
            n += 1
    print("clubs with last-match XI", n, "of", len(want), flush=True)

    apply_club_overrides(rosters, now)

    # Safety: never replace a good file with a clearly broken build (the workflow step keeps the previous file on failure).
    if len(rosters) < 100 or (prev.get("teams") and len(rosters) < 0.7 * len(prev["teams"])):
        print("ERROR: only", len(rosters), "squads built; keeping the previous file", file=sys.stderr)
        return 1
    body = {"teams": rosters, "games": gmap}
    if prev and {"teams": prev.get("teams"), "games": prev.get("games")} == body:
        print("no change; previous file kept (no needless commit)")
        return 0
    os.makedirs(os.path.dirname(out), exist_ok=True)
    tmp = out + ".tmp"
    json.dump({"updated": now.strftime("%Y-%m-%dT%H:%MZ"), "squads_at": squads_at, **body}, open(tmp, "w"),
              separators=(",", ":"), ensure_ascii=False)
    os.replace(tmp, out)
    print("wrote", out, os.path.getsize(out), "bytes")
    return 0


if __name__ == "__main__":
    sys.exit(main())
