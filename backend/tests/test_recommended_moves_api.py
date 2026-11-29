import copy
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient

from algorithm import moves
from api.main import app


class RecommendedMovesApiTest(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(app)
        self.addCleanup(self.client.close)
        self.pokemon = [{"id": 0, "name": "물 후보", "types": ["water"]}]
        self.trainer = {"id": "chili", "name": "팟", "party": [
            {"name": "불 상대", "types": ["fire"]},
            {"name": "땅 상대", "types": ["ground"]},
        ]}
        self.move_data = {
            1: {"id": 1, "name": "물 기술", "type": "water", "expected_power": 40},
            2: {"id": 2, "name": "노말 기술", "type": "normal", "expected_power": 50},
            3: {"id": 3, "name": "강한 물 기술", "type": "water", "expected_power": 100},
            4: {"id": 4, "name": "변화 기술", "type": "normal", "expected_power": 0},
            5: {"id": 5, "name": "조건부 기술", "type": "normal", "expected_power": 1},
            6: {"id": 6, "name": "풀 기술", "type": "grass", "expected_power": 50},
            7: {"id": 7, "name": "얼음 기술", "type": "ice", "expected_power": 50},
            8: {"id": 8, "name": "또 물 기술", "type": "water", "expected_power": 90},
        }
        self.learnsets = {0: [{"move_id": i, "level": 20 if i == 3 else 1} for i in self.move_data]}
        for target, value in [
            ("api.services.pokemon_service.search_pokemon", self.pokemon),
            ("api.services.trainer_service.get_trainer", self.trainer),
        ]:
            mocked = patch(target, return_value=value)
            mocked.start()
            self.addCleanup(mocked.stop)
        for target, value in [("_MOVES_BY_ID", self.move_data), ("_LEARNSETS", self.learnsets)]:
            mocked = patch.object(moves, target, value)
            mocked.start()
            self.addCleanup(mocked.stop)

    def request(self, pokemon_id=0, **params):
        return self.client.get(f"/api/pokemon/{pokemon_id}/recommended-moves", params=params)

    def test_optional_conditions_and_maximum_four(self):
        response = self.request()
        self.assertEqual(response.status_code, 200, response.text)
        data = response.json()
        self.assertEqual((data["pokemon_id"], data["name"], data["types"]), (0, "물 후보", ["water"]))
        self.assertEqual((data["level"], data["trainer_id"], data["trainer_name"]), (None, None, None))
        self.assertEqual(len(data["moves"]), 4)
        self.assertIsNone(data["empty_reason"])
        # 서로 다른 타입을 먼저 골라 물 기술만으로 상위 목록을 채우지 않습니다.
        self.assertEqual({m["type"] for m in data["moves"]}, {"water", "normal", "grass", "ice"})
        water = next(m for m in data["moves"] if m["id"] == 3)
        self.assertEqual((water["score"], water["stab"], water["average_multiplier"]), (150, True, 1))
        self.assertEqual(water["super_effective_count"], 0)
        self.assertIn("1.5배", water["reason"])
        self.assertIn("레벨 생략", data["evaluation_scope"])

    def test_level_filter_and_duplicate_move_earliest_level(self):
        self.learnsets[0].append({"move_id": 1, "level": 10})
        response = self.request(level=19)
        self.assertEqual(response.status_code, 200, response.text)
        data = response.json()
        self.assertEqual(data["level"], 19)
        self.assertNotIn(3, [m["id"] for m in data["moves"]])
        self.assertTrue(all(m["learn_level"] <= 19 for m in data["moves"]))
        self.assertEqual(moves.get_learnable_moves(0, 19)[0]["learn_level"], 1)
        self.assertIn(3, [m["id"] for m in self.request(level=20).json()["moves"]])

    def test_opponent_party_changes_score(self):
        data = self.request(level=20, trainer_id="chili").json()
        water = next(m for m in data["moves"] if m["id"] == 3)
        self.assertEqual((water["score"], water["average_multiplier"], water["super_effective_count"]), (300, 2, 2))
        self.assertEqual((data["trainer_id"], data["trainer_name"]), ("chili", "팟"))
        self.assertIn("평균 타입 배율은 2배", water["reason"])

    def test_partial_immunity_warning_and_full_immunity_exclusion(self):
        self.trainer["party"] = [{"name": "고스트", "types": ["ghost"]}, {"name": "노말", "types": ["normal"]}]
        normal = next(m for m in self.request(trainer_id="chili").json()["moves"] if m["id"] == 2)
        self.assertEqual(normal["no_effect_count"], 1)
        self.assertIn("1마리에게는 통하지", normal["reason"])
        self.trainer["party"].pop()
        self.assertNotIn(2, [m["id"] for m in self.request(trainer_id="chili").json()["moves"]])

    def test_empty_candidates_is_success(self):
        self.learnsets[0] = [{"move_id": 4, "level": 1}, {"move_id": 5, "level": 1}]
        response = self.request()
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["moves"], [])
        self.assertEqual(response.json()["empty_reason"], "변화기·조건부 기술을 제외하면 추천할 공격 기술이 없습니다.")
        self.learnsets[0] = [{"move_id": 1, "level": 10}]
        self.assertEqual(self.request(level=1).json()["moves"], [])
        self.assertEqual(self.request(level=1).json()["empty_reason"], "해당 레벨까지 배운 레벨업 기술이 없습니다.")
        self.assertEqual(len(self.request(level=10).json()["moves"]), 1)
        self.assertIsNone(self.request(level=10).json()["empty_reason"])

    def test_empty_registered_learnset_has_no_level_up_moves_reason(self):
        self.learnsets[0] = []
        response = self.request()
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.json()["moves"], [])
        self.assertEqual(response.json()["empty_reason"], "등록된 레벨업 기술이 없습니다.")

    def test_all_attacks_ineffective_has_distinct_empty_reason(self):
        self.learnsets[0] = [{"move_id": 2, "level": 1}, {"move_id": 4, "level": 1}]
        self.trainer["party"] = [{"name": "고스트", "types": ["ghost"]}]
        response = self.request(level=20, trainer_id="chili")
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.json()["moves"], [])
        self.assertEqual(response.json()["empty_reason"], "추천 대상 공격 기술이 상대 파티 전체에 통하지 않습니다.")
        # 같은 습득 기술이어도 상대를 생략하면 공격 기술을 추천합니다.
        neutral = self.request(level=20).json()
        self.assertEqual(len(neutral["moves"]), 1)
        self.assertIsNone(neutral["empty_reason"])

    def test_invalid_query(self):
        for params in [{"level": 0}, {"level": 101}, {"level": "abc"}, {"level": 2.5},
                       {"trainer_id": ""}, {"trainer_id": " "}, {"trainer_id": "a b"}]:
            with self.subTest(params=params):
                self.assertEqual(self.request(**params).status_code, 422)
        self.assertEqual(self.request(-1).status_code, 422)
        self.assertEqual(self.request("abc").status_code, 422)
        for level in [1, 100]:
            self.assertEqual(self.request(level=level).status_code, 200)

    def test_unknown_pokemon_and_trainer(self):
        self.assertEqual(self.request(999).status_code, 404)
        with patch("api.services.trainer_service.get_trainer", return_value=None):
            self.assertEqual(self.request(trainer_id="missing").status_code, 404)

    def test_missing_learnset_and_broken_move_reference_are_server_errors(self):
        self.learnsets.clear()
        self.assertEqual(self.request().status_code, 500)
        self.learnsets[0] = [{"move_id": 999, "level": 1}]
        response = self.request()
        self.assertEqual(response.status_code, 500)
        self.assertEqual(response.json()["detail"], "추천 기술 계산에 필요한 데이터가 올바르지 않습니다.")

    def test_invalid_source_fields_are_server_errors(self):
        original = copy.deepcopy(self.move_data[1])
        for key, value in [("type", "fairy"), ("expected_power", -1), ("expected_power", float("nan")),
                           ("expected_power", "40"), ("name", ""), ("id", -1)]:
            with self.subTest(key=key, value=value):
                self.move_data[1] = {**original, key: value}
                self.assertEqual(self.request().status_code, 500)
        self.move_data[1] = original
        self.pokemon[0]["types"] = []
        self.assertEqual(self.request().status_code, 500)

    def test_empty_or_invalid_opponent_is_server_error(self):
        self.trainer["party"] = []
        self.assertEqual(self.request(trainer_id="chili").status_code, 500)
        self.trainer["party"] = [{"name": "상대", "types": ["fairy"]}]
        self.assertEqual(self.request(trainer_id="chili").status_code, 500)

    def test_documented_route(self):
        operation = self.client.get("/openapi.json").json()["paths"]["/api/pokemon/{pokemon_id}/recommended-moves"]["get"]
        self.assertEqual({p["name"] for p in operation["parameters"]}, {"pokemon_id", "level", "trainer_id"})
        self.assertIn("레벨 생략", operation["description"])
        self.assertIn("empty_reason", operation["description"])
        schema = self.client.get("/openapi.json").json()["components"]["schemas"]["RecommendedMoves"]
        self.assertIn("empty_reason", schema["properties"])


class RecommendedMovesRealDataTest(unittest.TestCase):
    def test_all_registered_pokemon_and_selected_trainer(self):
        from api.services import pokemon_service

        with TestClient(app) as client:
            for pokemon in pokemon_service.search_pokemon():
                with self.subTest(pokemon_id=pokemon["id"]):
                    response = client.get(f"/api/pokemon/{pokemon['id']}/recommended-moves", params={"level": 25, "trainer_id": "elesa"})
                    self.assertEqual(response.status_code, 200, response.text)
                    result = response.json()["moves"]
                    self.assertLessEqual(len(result), 4)
                    self.assertTrue(all(m["learn_level"] <= 25 for m in result))
                    self.assertEqual(len({m["id"] for m in result}), len(result))


if __name__ == "__main__":
    unittest.main()
