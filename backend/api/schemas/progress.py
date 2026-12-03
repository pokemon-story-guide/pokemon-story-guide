from functools import lru_cache
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from api.services import pokemon_service

# 사용자가 고를 수 있는 게임 버전입니다.
GameVersion = Literal["black", "white"]


@lru_cache(maxsize=1)
def _known_pokemon_ids() -> frozenset[int]:
    """데이터에 있는 포켓몬 ID 목록입니다. 처음 한 번만 읽고 기억해 둡니다."""
    return frozenset(row["id"] for row in pokemon_service.search_pokemon())


class PartyMember(BaseModel):
    """파티에 넣은 포켓몬 한 마리입니다. 이름·타입은 포켓몬 API에서 받습니다."""

    model_config = ConfigDict(extra="forbid")

    pokemon_id: int = Field(description="하나도감 기준 포켓몬 ID.", examples=[4])
    level: int = Field(ge=1, le=100, description="레벨(1~100).", examples=[15])

    @field_validator("pokemon_id")
    @classmethod
    def _known_pokemon(cls, value):
        if value not in _known_pokemon_ids():
            raise ValueError("데이터에 없는 포켓몬 ID입니다.")
        return value


class Progress(BaseModel):
    """트레이너 화면의 진행 상태입니다. 보내지 않은 값은 처음 상태(기본값)로 저장됩니다."""

    # 정해지지 않은 칸(오타 포함)이 들어오면 저장하지 않고 422로 돌려보냅니다.
    model_config = ConfigDict(extra="forbid")

    version: GameVersion | None = Field(
        default=None,
        description="고른 게임 버전. `black` 또는 `white`이며, 아직 고르지 않았으면 `null`입니다.",
        examples=["black"],
    )
    gym_unlocked: int = Field(
        default=1,
        ge=1,
        le=8,
        description="열린 체육관 수(1~8). 처음에는 1번 체육관만 열려 있습니다.",
        examples=[4],
    )
    champion_unlocked: bool = Field(
        default=False,
        description="챔피언이 열렸는지 여부.",
        examples=[False],
    )
    n_story_cleared: int = Field(
        default=0,
        ge=0,
        le=6,
        description="깬 N 스토리 수(0~6). 버전을 고르면 N 스토리는 5개입니다.",
        examples=[2],
    )
    party: list[PartyMember] = Field(
        default_factory=list,
        max_length=6,
        description="내 포켓몬 파티(최대 6마리). 처음에는 비어 있습니다.",
        examples=[[{"pokemon_id": 4, "level": 15}]],
    )


class ProgressUpdate(BaseModel):
    """바꿀 값만 보내는 진행 상태입니다. 보내지 않은 값은 저장된 값을 그대로 둡니다."""

    model_config = ConfigDict(extra="forbid")

    version: GameVersion | None = Field(
        default=None,
        description="고른 게임 버전. `null`을 보내면 고르지 않은 상태로 바뀝니다.",
        examples=["black"],
    )
    gym_unlocked: int | None = Field(default=None, ge=1, le=8, description="열린 체육관 수(1~8).", examples=[5])
    champion_unlocked: bool | None = Field(default=None, description="챔피언이 열렸는지 여부.", examples=[True])
    n_story_cleared: int | None = Field(default=None, ge=0, le=6, description="깬 N 스토리 수(0~6).", examples=[3])
    party: list[PartyMember] | None = Field(
        default=None,
        max_length=6,
        description="내 포켓몬 파티(최대 6마리). 보내면 파티 전체를 이 목록으로 바꿉니다.",
        examples=[[{"pokemon_id": 4, "level": 15}]],
    )

    @field_validator("gym_unlocked", "champion_unlocked", "n_story_cleared", "party")
    @classmethod
    def _reject_null(cls, value):
        # 바꾸지 않을 값은 null 대신 빼고 보내야 합니다.
        if value is None:
            raise ValueError("null은 보낼 수 없습니다. 바꾸지 않을 값은 빼고 보내 주세요.")
        return value
