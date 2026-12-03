"""실제 습득 데이터와 공통 기술 추천 알고리즘을 API 응답으로 연결합니다."""

from fastapi import HTTPException

from algorithm.moves import MIN_EXPECTED_POWER, get_learnable_moves, recommend_moves
from api.schemas.recommended_moves import RecommendedMove
from api.services import pokemon_service, trainer_service
from api.services.recommendation_explanation import TYPE_NAMES
from api.services.recommendation_service import _validate_pokemon

EVALUATION_SCOPE = (
    "등록된 레벨업 기술만 대상으로 최대 4개를 추천합니다. "
    "변화기와 기대 위력이 1 이하인 기술, 상대 파티 전체에 효과가 없는 기술은 제외합니다. "
    "기대 위력 × 같은 타입 보정(1.5배) × 상대 파티 평균 타입 배율로 점수를 계산하며, "
    "서로 다른 타입의 기술을 먼저 고른 뒤 남은 자리를 채웁니다. "
    "레벨 생략 시 전체 레벨업 기술을 사용하고, 상대 생략 시 상성 배율은 1로 계산합니다. "
    "기술머신·실제 보유 기술·물리/특수 구분·능력치·특성·명중률·스토리 진행도는 반영하지 않습니다. "
    "점수는 실제 피해량이나 승률이 아닙니다."
)


def _reason(move: dict, trainer_name: str | None) -> str:
    parts = [f"등록된 기대 위력은 {move['expected_power']:g}입니다."]
    if move["stab"]:
        parts.append(f"포켓몬과 같은 {TYPE_NAMES[move['type']]} 타입 기술이라 1.5배 보정을 받습니다.")
    if trainer_name is not None:
        parts.append(f"{trainer_name}의 파티를 상대로 평균 타입 배율은 {move['average_multiplier']:g}배입니다.")
        if move["no_effect_count"]:
            parts.append(f"상대 {move['no_effect_count']}마리에게는 통하지 않습니다.")
    return " ".join(parts)


def _empty_reason(learnable: list[dict], level: int | None) -> str:
    if not learnable:
        return "등록된 레벨업 기술이 없습니다." if level is None else "해당 레벨까지 배운 레벨업 기술이 없습니다."
    if not any(move["expected_power"] > MIN_EXPECTED_POWER for move in learnable):
        return "변화기·조건부 기술을 제외하면 추천할 공격 기술이 없습니다."
    return "추천 대상 공격 기술이 상대 파티 전체에 통하지 않습니다."


def get_recommended_moves(pokemon_id: int, level: int | None = None, trainer_id: str | None = None) -> dict:
    pokemon = next((row for row in pokemon_service.search_pokemon() if row["id"] == pokemon_id), None)
    if pokemon is None:
        raise HTTPException(status_code=404, detail="존재하지 않는 포켓몬입니다.")
    _validate_pokemon(pokemon)

    trainer = None
    if trainer_id is not None:
        trainer = trainer_service.get_trainer(trainer_id)
        if trainer is None:
            raise HTTPException(status_code=404, detail="존재하지 않는 인물입니다.")
        if not isinstance(trainer["name"], str) or not trainer["name"].strip() or not trainer["party"]:
            raise ValueError("상대 이름 또는 파티가 올바르지 않습니다.")
        for member in trainer["party"]:
            _validate_pokemon(member)

    learnable = get_learnable_moves(pokemon_id, level)
    # 계산 전에 원본 필드를 검사해 잘못된 타입·위력·레벨을 응답으로 숨기지 않습니다.
    for move in learnable:
        _validate_pokemon({"name": move["name"], "types": [move["type"]]})
        power = move["expected_power"]
        if type(power) not in (int, float) or not 0 <= power < float("inf"):
            raise ValueError("기술 기대 위력이 올바르지 않습니다.")
        if type(move["id"]) is not int or move["id"] < 1:
            raise ValueError("기술 ID가 올바르지 않습니다.")
        if type(move["learn_level"]) is not int or not 1 <= move["learn_level"] <= 100:
            raise ValueError("기술 습득 레벨이 올바르지 않습니다.")

    selected = recommend_moves(pokemon["types"], learnable, trainer["party"] if trainer else None, limit=4)
    trainer_name = trainer["name"] if trainer else None
    return {
        "pokemon_id": pokemon_id, "name": pokemon["name"], "types": pokemon["types"],
        "level": level, "trainer_id": trainer_id, "trainer_name": trainer_name,
        "moves": [RecommendedMove(**move, reason=_reason(move, trainer_name)).model_dump() for move in selected],
        "empty_reason": _empty_reason(learnable, level) if not selected else None,
        "evaluation_scope": EVALUATION_SCOPE,
    }
