#!/usr/bin/env python3
"""Honest player-chance estimates for Soccer Hub profile cards (PPCA-137). Pure stdlib, additive output (`est`).

Chain, per market (anytime goal, 1+ SOT, 2+ SOT, anytime assist):
  1. real recent games for the player (last 30 appearances, recent ones weigh more, half-life 10)
  2. blended with a position + competition baseline in proportion to how little real data there is
     (gamma-Poisson shrinkage: rate = (events + tau*baseline) / (exposure + tau))
  3. no real games at all -> the baseline alone (position + competition) times expected minutes ("est" tier)
  4. last real game more than 150 days ago -> same maths on that older form, expected minutes x0.8 ("dated" tier)
  5. nothing to go on (no position / goalkeeper / no baseline) -> no estimate (card shows a dash)
Chance = Poisson 1 - exp(-mu) for 1+ markets, negative-binomial (r=2) for 2+ SOT; mu = rate per 90 * expected 90s.
Exposure per appearance: started = 0.89 of a match, came off the bench = 0.28 (no minutes in the feed).
Rows flagged syn (filled from team results, not player data) are never used.
Backtest + tuning: qa_sweeps/ppca137_soccer_profile_gaps (Brier / calibration vs current and old padded defaults)."""
import math, datetime as dt
from collections import defaultdict

E_START, E_SUB, E_UNK = 0.89, 0.28, 0.71   # E_UNK: appearance with no started/bench flag (average mix)
HALF_LIFE, NHIST = 10.0, 30
EN_NO_HISTORY = 0.45               # expected 90s for a player with no real games on record (backtest: 0.646 over-forecast 1+ SOT)
TAU = {"atg": 8.0, "sot1": 6.0, "sot2": 5.0, "ast1": 14.0}
NB_R = 2.0
PRIOR_TAU_LG = 40.0
MKT = ("atg", "sot1", "sot2", "ast1")
FULL_E, SMALL_E = 8.0, 1.0           # tiers: full >= 8 match-exposures, small 1..8, est < 1
DATED_DAYS = 150                      # last real game older than this -> "dated" tier (tau unchanged, expected minutes x0.8)
DATED_MIN = 0.8

def _expo(r):
    st = r.get("st")
    if st is None:
        return E_UNK
    return E_START if st else E_SUB

def _cnt(r):
    return (r.get("g", 0), r.get("sot", 0), r.get("sot", 0), r.get("a", 0))

def lg_key(lg, dom):
    return lg if lg in dom else "cup"

def build_priors(player_rows, dom, today, days=420):
    """player_rows: {aid: [row,...]} real rows only. -> {(pos, lgkey): [rate per 90 for g, sot, sot, a]}, {pos: [...]}"""
    cut = (today - dt.timedelta(days=days)).isoformat()
    S = defaultdict(lambda: [0.0] * 4); X = defaultdict(float)
    S0 = defaultdict(lambda: [0.0] * 4); X0 = defaultdict(float)
    for rows in player_rows.values():
        for r in rows:
            pos = r.get("pos")
            if r.get("syn") or not pos or pos == "GK" or r["d"] < cut:
                continue
            e = _expo(r); c = _cnt(r); k = (pos, lg_key(r.get("lg"), dom))
            for i in range(4):
                S[k][i] += c[i]; S0[pos][i] += c[i]
            X[k] += e; X0[pos] += e
    pos_rate = {p: [S0[p][i] / X0[p] for i in range(4)] for p in X0 if X0[p] >= 20}
    pri = {}
    for k in X:
        if k[0] not in pos_rate:
            continue
        lp = pos_rate[k[0]]
        pri[k] = [(S[k][i] + PRIOR_TAU_LG * lp[i]) / (X[k] + PRIOR_TAU_LG) for i in range(4)]
    return pri, pos_rate

def _pois_ge1(mu):
    return 1.0 - math.exp(-mu)

def _nb_ge2(mu, r=NB_R):
    p0 = (r / (r + mu)) ** r
    p1 = r * (mu / (r + mu)) * p0
    return max(0.0, 1.0 - p0 - p1)

def merge_rows(real, extra):
    """real rows from our own feed + top-up rows (e.g. athlete game log); own-feed rows win on a shared date."""
    have = {r["d"] for r in real}
    return sorted(list(real) + [r for r in (extra or []) if r["d"] not in have], key=lambda r: r["d"])

def is_thin(rows, today):
    """True when our own feed leaves too little real history (little exposure, or nothing for ~5 months)."""
    h = [r for r in rows if not r.get("syn")][-NHIST:]
    if not h:
        return True
    return sum(_expo(r) for r in h) < FULL_E or (today - dt.date.fromisoformat(h[-1]["d"])).days > DATED_DAYS

POS_NORM = {"GK": "GK", "G": "GK", "DF": "DF", "D": "DF", "MF": "MF", "M": "MF", "AM": "MF", "DM": "MF", "FW": "FW", "F": "FW", "CF": "FW", "ST": "FW"}

def mode_pos(rows, fallback=""):
    c = defaultdict(int)
    for r in rows[-40:]:
        if r.get("pos"):
            c[r["pos"]] += 1
    if c:
        return max(c, key=c.get)
    return POS_NORM.get((fallback or "").upper(), "")

def estimate(rows, pos_hint, lg, team, pri, pos_rate, dom, today, cut=None):
    """rows: this player's real rows (any competition), sorted by date. Returns the `est` dict or None."""
    rows = [r for r in rows if not r.get("syn")]
    rows.sort(key=lambda r: r["d"])
    pos = mode_pos(rows, pos_hint)
    if not pos or pos == "GK":
        return None
    hist = rows[-NHIST:]
    last = hist[-1] if hist else None
    age = (today - dt.date.fromisoformat(last["d"])).days if last else None
    dated = age is not None and age > DATED_DAYS    # no game for ~5 months (long injury, loan, new signing): last real form, fewer minutes
    lam0 = pri.get((pos, lg_key(lg, dom))) or pos_rate.get(pos)
    if not lam0:
        return None
    S = [0.0] * 4; X = 0.0; Eraw = 0.0; ex = 0.0; wsum = 0.0
    for j, r in enumerate(reversed(hist)):
        w = 0.5 ** (j / HALF_LIFE); e = _expo(r); c = _cnt(r)
        for i in range(4):
            S[i] += w * c[i]
        X += w * e; Eraw += e; ex += w * e; wsum += w
    en = (ex / wsum) if wsum > 0 else EN_NO_HISTORY
    if dated:
        en *= DATED_MIN
    out = {"v": 1, "n": len(rows), "e": round(Eraw, 1), "mn": int(round(en * 90))}
    out["t"] = "o" if dated else ("f" if Eraw >= FULL_E else ("s" if Eraw >= SMALL_E else "e"))
    for i, m in enumerate(MKT):
        lam = (S[i] + TAU[m] * lam0[i]) / (X + TAU[m])
        mu = lam * en
        out[m] = round(_nb_ge2(mu) if m == "sot2" else _pois_ge1(mu), 4)
    L10 = rows[-10:]
    h = {"gp": len(L10), "atg": sum(1 for r in L10 if r.get("g", 0) >= 1), "sot1": sum(1 for r in L10 if r.get("sot", 0) >= 1),
         "sot2": sum(1 for r in L10 if r.get("sot", 0) >= 2), "ast1": sum(1 for r in L10 if r.get("a", 0) >= 1)}
    out["h"] = h
    if cut:   # this season, real games only (cards show these instead of totals that include filled-in games)
        S_ = [r for r in rows if r["d"] >= cut]
        if S_:
            known = [r for r in S_ if r.get("st") is not None]
            out["s"] = {"gp": len(S_), "gs": sum(1 for r in known if r.get("st")) if len(known) == len(S_) else None,
                        "g": sum(r.get("g", 0) for r in S_), "a": sum(r.get("a", 0) for r in S_),
                        "sot": sum(r.get("sot", 0) for r in S_), "sh": sum(r.get("sh", 0) for r in S_)}
    # a true zero is only called a zero when there is a real sample behind it (20+ real games, none hit)
    if len(rows) >= 20:
        last20 = rows[-20:]
        z = [m for m, fn in (("atg", lambda r: r.get("g", 0) >= 1), ("sot1", lambda r: r.get("sot", 0) >= 1),
                             ("sot2", lambda r: r.get("sot", 0) >= 2), ("ast1", lambda r: r.get("a", 0) >= 1))
             if not any(fn(r) for r in last20)]
        if z:
            out["z"] = z
    return out
