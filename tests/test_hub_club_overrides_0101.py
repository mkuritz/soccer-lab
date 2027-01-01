import copy, sys, unittest
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import build_hub_rosters as B


class HubClubOverrides(unittest.TestCase):
    def test_moves_only_lucca_and_is_idempotent(self):
        lucca = {"aid": "282564", "player": "Lorenzo Lucca", "pos": "FW", "jersey": "20"}
        other = {"aid": "1", "player": "Other", "pos": "FW", "jersey": "9"}
        xi = {"date": "2026-12-20", "formation": "", "starters": [{"aid": "282564", "slot": "F"}]}
        nap = {"lg": "ita.1", "id": "114", "abbr": "NAP", "players": [other, lucca], "last_xi": xi}
        data = {
            "ita.1:114": nap,
            "uefa.champions:114": dict(nap, lg="uefa.champions"),
            "ita.1:3263": {"lg": "ita.1", "id": "3263", "abbr": "GEN", "players": [dict(other, aid="2")]},
            "national:999": {"lg": "national", "id": "999", "abbr": "ITA", "players": [dict(lucca)]},
        }
        before = copy.deepcopy(data)
        now = datetime(2027, 1, 1, 8, tzinfo=timezone.utc)
        B.apply_club_overrides(data, now)
        self.assertEqual(data["ita.1:114"]["players"], [other])
        self.assertEqual(data["uefa.champions:114"]["players"], [other])
        self.assertEqual(data["ita.1:3263"]["players"][-1]["aid"], "282564")
        self.assertEqual(data["ita.1:3263"]["players"][-1]["jersey"], "23")
        self.assertEqual(data["ita.1:114"]["last_xi"], xi)
        self.assertEqual(data["national:999"], before["national:999"])
        self.assertEqual(nap, before["ita.1:114"])
        again = copy.deepcopy(data)
        self.assertEqual(B.apply_club_overrides(data, now), again)
        data["ita.1:3263"]["players"][-1]["jersey"] = ""
        B.apply_club_overrides(data, now)
        self.assertEqual(data, again)

    def test_expired_override_does_nothing(self):
        data = {"ita.1:114": {"id": "114", "players": [{"aid": "282564"}]}}
        before = copy.deepcopy(data)
        self.assertEqual(B.apply_club_overrides(data, datetime(2027, 8, 1, tzinfo=timezone.utc)), before)


if __name__ == "__main__":
    unittest.main()
