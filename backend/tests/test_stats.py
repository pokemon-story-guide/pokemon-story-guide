import unittest

from algorithm import recommendation
from algorithm.recommendation import calc_stats, evaluate_against_party, rank_candidates

FRILLISH = [55, 40, 50, 65, 85, 40]
JELLICENT = [100, 60, 70, 85, 105, 60]
ELESA_PARTY = [
    {"pokemon_id": 93, "level": 25, "types": ["electric", "flying"]},
    {"pokemon_id": 93, "level": 25, "types": ["electric", "flying"]},
    {"pokemon_id": 29, "level": 27, "types": ["electric"]},
]


class CalcStatsTest(unittest.TestCase):
    def test_gen5_formula_with_fixed_conditions(self):
        self.assertEqual(calc_stats(FRILLISH, 50), [122, 52, 62, 77, 97, 52])

    def test_invalid_input(self):
        for base, level in (([50] * 5, 50), (FRILLISH, 0), (FRILLISH, 101)):
            with self.subTest(base=base, level=level):
                with self.assertRaises(ValueError):
                    calc_stats(base, level)


class StatReflectionTest(unittest.TestCase):
    def test_same_type_different_stats_get_different_scores(self):
        weak = evaluate_against_party(["water", "ghost"], ELESA_PARTY, FRILLISH)
        strong = evaluate_against_party(["water", "ghost"], ELESA_PARTY, JELLICENT)
        self.assertEqual(weak["summary"]["type_score"], strong["summary"]["type_score"])
        self.assertGreater(strong["score"], weak["score"])

    def test_uses_opponent_max_level_by_default(self):
        result = evaluate_against_party(["water", "ghost"], ELESA_PARTY, JELLICENT)
        self.assertEqual(result["summary"]["stat"]["level"], 27)

    def test_my_level_changes_stat_score(self):
        low = evaluate_against_party(["ground"], ELESA_PARTY, JELLICENT, my_level=10)
        high = evaluate_against_party(["ground"], ELESA_PARTY, JELLICENT, my_level=50)
        self.assertLess(low["summary"]["stat"]["stat_score"], high["summary"]["stat"]["stat_score"])

    def test_score_combines_type_and_stat_with_weight(self):
        result = evaluate_against_party(["water", "ghost"], ELESA_PARTY, JELLICENT)
        summary = result["summary"]
        expected = summary["type_score"] * (1 - recommendation.STAT_WEIGHT) + summary["stat"]["stat_score"] * recommendation.STAT_WEIGHT
        self.assertAlmostEqual(result["score"], round(expected), delta=0.51)

    def test_type_only_without_base_stats(self):
        result = evaluate_against_party(["water", "ghost"], ELESA_PARTY)
        self.assertIsNone(result["summary"]["stat"])
        self.assertEqual(result["score"], round(result["summary"]["type_score"]))

    def test_type_only_when_opponent_level_missing(self):
        party = [{"types": ["electric"], "base_stats": [50] * 6}]
        result = evaluate_against_party(["ground"], party, JELLICENT)
        self.assertIsNone(result["summary"]["stat"])

    def test_rank_candidates_uses_candidate_base_stats(self):
        ranked = rank_candidates([
            {"id": 98, "name": "탱그릴", "types": ["water", "ghost"], "base_stats": FRILLISH},
            {"id": 99, "name": "탱탱겔", "types": ["water", "ghost"], "base_stats": JELLICENT},
        ], ELESA_PARTY)
        self.assertEqual([item["id"] for item in ranked], [99, 98])


if __name__ == "__main__":
    unittest.main()
