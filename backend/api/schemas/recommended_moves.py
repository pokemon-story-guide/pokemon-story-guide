from pydantic import BaseModel, Field

from api.schemas.pokemon import PokemonType


class RecommendedMove(BaseModel):
    id: int = Field(ge=1, description="기술 ID.")
    name: str = Field(min_length=1, description="기술의 한글 이름.")
    type: PokemonType = Field(description="기술 타입.")
    expected_power: float = Field(gt=1, allow_inf_nan=False, description="데이터에 등록된 기대 위력. 실제 피해량이 아닙니다.")
    learn_level: int = Field(ge=1, le=100, description="이 포켓몬이 해당 기술을 처음 배우는 레벨.")
    stab: bool = Field(description="포켓몬과 기술의 타입이 같아 위력 1.5배 보정을 적용했는지 여부.")
    average_multiplier: float = Field(ge=0, allow_inf_nan=False, description="상대 파티에 대한 평균 타입 배율. 상대를 생략하면 계산 기준값 1입니다.")
    score: float = Field(gt=0, allow_inf_nan=False, description="기대 위력 × 같은 타입 보정 × 평균 타입 배율. 피해량이나 승률이 아닙니다.")
    super_effective_count: int = Field(ge=0, description="2배 이상 효과를 받는 상대 파티원 수. 같은 종도 각각 셉니다.")
    not_very_effective_count: int = Field(ge=0, description="0배를 제외하고 1배 미만 효과를 받는 상대 수.")
    no_effect_count: int = Field(ge=0, description="이 기술이 통하지 않는 상대 수. 상대를 생략하면 모든 상대 수는 0입니다.")
    is_filler: bool = Field(description="1위 기술 점수의 절반 미만이라 빈 칸을 채우려고 고른 기술인지 여부. 화면에서 흐리게 표시할 수 있습니다.")
    reason: str = Field(description="선정에 사용한 같은 타입 보정과 상대 상성 설명.")


class RecommendedMoves(BaseModel):
    pokemon_id: int = Field(ge=0, description="하나도감 포켓몬 ID.")
    name: str = Field(description="포켓몬 이름.")
    types: list[PokemonType] = Field(min_length=1, max_length=2, description="포켓몬 타입.")
    level: int | None = Field(description="요청한 레벨. null이면 전체 레벨업 기술이 대상입니다.")
    trainer_id: str | None = Field(description="선택한 상대 ID. null이면 상대 상성을 반영하지 않습니다.")
    trainer_name: str | None = Field(description="선택한 상대 이름.")
    moves: list[RecommendedMove] = Field(max_length=4, description="추천 기술 최대 4개. 대상 기술이 없으면 빈 목록입니다.")
    empty_reason: str | None = Field(
        description="추천 기술이 없을 때 표시할 안내. 습득 기술 없음·추천 가능한 공격 기술 없음·상대 전원에게 무효를 구분합니다. 추천 기술이 있으면 null입니다.",
        examples=["변화기·조건부 기술을 제외하면 추천할 공격 기술이 없습니다."],
    )
    evaluation_scope: str = Field(description="추천 기준과 반영하지 않은 정보.")
