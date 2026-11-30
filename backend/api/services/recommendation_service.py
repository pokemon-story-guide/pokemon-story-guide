"""포켓몬 한 마리와 선택한 상대 파티의 평가·설명을 구성합니다."""

from fastapi import HTTPException

from algorithm.recommendation import evaluate_against_party
from algorithm.type_chart import TYPES
from api.services import pokemon_service, trainer_service
from api.services.recommendation_explanation import EVALUATION_BASIS, build_explanation


def _validate_pokemon(pokemon: dict) -> None:
    types = pokemon["types"]
    if (
        not isinstance(types, list)
        or not 1 <= len(types) <= 2
        or any(not isinstance(value, str) or value not in TYPES for value in types)
        or len(set(types)) != len(types)
    ):
        raise ValueError("포켓몬 타입 데이터가 올바르지 않습니다.")
    if not isinstance(pokemon["name"], str) or not pokemon["name"].strip():
        raise ValueError("포켓몬 이름 데이터가 올바르지 않습니다.")


def get_recommendation(pokemon_id: int, trainer_id: str) -> dict:
    pokemon_by_id = {row["id"]: row for row in pokemon_service.search_pokemon()}
    pokemon = pokemon_by_id.get(pokemon_id)
    if pokemon is None:
        raise HTTPException(status_code=404, detail="존재하지 않는 포켓몬입니다.")
    trainer = trainer_service.get_trainer(trainer_id)
    if trainer is None:
        raise HTTPException(status_code=404, detail="존재하지 않는 인물입니다.")

    return _evaluate(pokemon_id, pokemon, trainer, pokemon_by_id)


def _evaluate(pokemon_id: int, pokemon: dict, trainer: dict, pokemon_by_id: dict) -> dict:
    """이미 읽어 둔 포켓몬·트레이너 데이터로 한 쌍을 평가합니다. 데이터를 다시 읽지 않습니다."""
    _validate_pokemon(pokemon)
    party = []
    for member in trainer["party"]:
        # 이름·타입이 추가된 인물 API와도 호환되도록 포켓몬 ID를 기준으로 조회합니다.
        opponent = pokemon_by_id[member["pokemon_id"]]
        _validate_pokemon(opponent)
        party.append({**member, "name": opponent["name"], "types": opponent["types"]})

    evaluation = evaluate_against_party(pokemon["types"], party, pokemon.get("base_stats"))
    return {
        "pokemon_id": pokemon_id,
        "trainer_id": trainer["id"],
        "score": evaluation["score"],
        "rating": evaluation["rating"],
        "rating_label": evaluation["rating_label"],
        **build_explanation(evaluation),
        "evaluation_basis": EVALUATION_BASIS,
    }


def get_trainer_evaluations(pokemon_id: int, category: str | None = None) -> dict:
    """포켓몬 한 마리를 트레이너마다 평가해 트레이너 목록 순서대로 모읍니다."""
    pokemon_by_id = {row["id"]: row for row in pokemon_service.search_pokemon()}
    pokemon = pokemon_by_id.get(pokemon_id)
    if pokemon is None:
        raise HTTPException(status_code=404, detail="존재하지 않는 포켓몬입니다.")
    _validate_pokemon(pokemon)

    items = []
    # 개별 평가와 같은 계산(_evaluate)을 쓰되, 위에서 한 번 읽은 데이터를 재사용합니다.
    for trainer in trainer_service.get_trainers(category):
        evaluation = _evaluate(pokemon_id, pokemon, trainer, pokemon_by_id)
        items.append({
            "trainer_id": trainer["id"],
            "trainer_name": trainer["name"],
            "category": trainer["category"],
            "badge_order": trainer.get("badge_order"),
            "score": evaluation["score"],
            "rating": evaluation["rating"],
            "rating_label": evaluation["rating_label"],
            "reasons": evaluation["reasons"],
            "warnings": evaluation["warnings"],
        })

    return {
        "pokemon_id": pokemon_id,
        "name": pokemon["name"],
        "types": pokemon["types"],
        "items": items,
        "evaluation_basis": EVALUATION_BASIS,
    }
