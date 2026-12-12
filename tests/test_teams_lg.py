"""League-keyed club index (PPCA scan 12/12). Run: python3 tests/test_teams_lg.py  (from the repo root)"""
import json, os, sys, tempfile
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "scripts"))
os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import build_profiles as BP

def test_synthetic():
    d = tempfile.mkdtemp()
    json.dump({"standings": [{"team": "BUR", "id": 379, "name": "Burnley", "st": {"rank": "18", "points": 9}}]}, open(os.path.join(d, "eng.1.json"), "w"))
    json.dump({"standings": [{"team": "BUR", "id": 9999, "name": "Buriram United", "st": {"rank": "1", "points": 30}}],
               "games": [{"home": {"abbr": "UNI", "id": 1, "name": "Unique FC"}, "away": {"abbr": "BUR", "id": 9999}}]}, open(os.path.join(d, "tha.1.json"), "w"))
    out = BP.build_teams_lg(["eng.1", "tha.1"], {"BUR": {"id": "9999", "name": "Buriram United"}}, data_dir=d)
    assert out["eng.1|BUR"]["name"] == "Burnley" and out["eng.1|BUR"]["lite"] and not out["eng.1|BUR"]["owner"]
    assert out["tha.1|BUR"]["owner"] and not out["tha.1|BUR"]["lite"]
    assert not any(k.endswith("|UNI") for k in out), "unique abbreviations are not duplicated"

def test_real_data():
    P = json.load(open("data/hub_profiles.json"))
    out = BP.build_teams_lg(BP.LGS, P["teams"])
    by = {}
    for k, e in out.items():
        by.setdefault(e["abbr"], {})[e["id"]] = e["name"]
    for ab in sorted(by):
        print(ab, " / ".join(sorted(set(by[ab].values()))))
    print("abbreviations:", len(by), "clubs:", sum(len(v) for v in by.values()))
    names = {(e["abbr"], e["name"]) for e in out.values()}
    for ab, nm in (("SCP", "Sporting CP"), ("MON", "AS Monaco"), ("BRE", "Brest"), ("PAR", "Paris FC")):
        assert any(a == ab and nm.split()[-1] in n for a, n in names), (ab, nm)
    for k, e in out.items():   # every key's league really lists that club
        assert k == "%s|%s" % (e["dom_lg"], e["abbr"])

if __name__ == "__main__":
    test_synthetic(); print("ok - synthetic collision"); test_real_data(); print("ok - real data")
