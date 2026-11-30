from fastapi import APIRouter, HTTPException, Path, Query

from api.schemas.ai_explanation import AiExplanationRequest, AiExplanationResponse
from api.schemas.recommendation import (
    PokemonTrainerEvaluations,
    Recommendation,
    TrainerRecommendations,
)
from api.schemas.trainer import TrainerCategory
from api.services import (
    ai_explanation_service,
    recommendation_service,
    trainer_recommendation_service,
)

router = APIRouter(prefix="/recommendations", tags=["recommendations"])


@router.get(
    "",
    response_model=Recommendation,
    summary="포켓몬과 상대 트레이너의 상성 평가·이유 조회",
    description=(
        "포켓몬 한 마리가 선택한 트레이너의 파티를 상대할 때의 타입 상성을 평가합니다.\n\n"
        "**사용 방법**\n"
        "- 포켓몬 목록의 `id`와 트레이너 목록의 `id`를 전달합니다.\n"
        "- 예: `pokemon_id=35`, `trainer_id=elesa` → 두더류와 카밀레의 파티 비교\n\n"
        "**반환 정보**\n"
        "- 점수(0~100), 평가(좋음·보통·나쁨), 추천 이유, 주의점\n"
        "- 공격에 유리해도 방어에 약점이 있으면 주의점을 함께 반환합니다.\n"
        "- 동일 포켓몬의 같은 상성은 문장을 묶고 마릿수를 표시합니다.\n\n"
        "**평가 범위**\n"
        "- 점수와 배율은 기존 공통 알고리즘을 사용하고 설명은 규칙에 따라 생성합니다.\n"
        "- 포켓몬 자신의 타입을 공격 타입으로 가정합니다. 능력치는 상대 최고 레벨 기준으로 50% 반영하고, 실제 보유 기술·특성은 반영하지 않습니다.\n"
        "- 점수는 승률이 아니며, 현재 포획 가능 여부나 승리를 보장하지 않습니다.\n"
        "- 후보 목록을 추천하는 API가 아니라, 지정한 포켓몬 한 마리의 상대별 평가 API입니다."
    ),
    response_description="선택한 조합의 상성 점수·평가와 한국어 설명",
    responses={
        404: {"description": "등록되지 않은 포켓몬 또는 트레이너 ID입니다."},
        422: {"description": "필수 ID 누락, 음수·정수가 아닌 포켓몬 ID, 빈 트레이너 ID입니다."},
        500: {"description": "데이터 읽기 실패, 잘못된 포켓몬 참조·타입 또는 빈 상대 파티 등 서버 데이터 오류입니다."},
    },
)
def get_recommendation(
    pokemon_id: int = Query(ge=0, description="하나도감 기준 포켓몬 ID. 0(비크티니)도 유효합니다.", examples=[35]),
    trainer_id: str = Query(min_length=1, pattern=r"^\S+$", description="목록 API에서 받은 트레이너 ID. 공백은 허용하지 않습니다.", examples=["elesa"]),
):
    try:
        return recommendation_service.get_recommendation(pokemon_id, trainer_id)
    except (OSError, ValueError, KeyError, TypeError) as error:
        raise HTTPException(status_code=500, detail="추천 계산에 필요한 데이터가 올바르지 않습니다.") from error


@router.get(
    "/pokemon/{pokemon_id}",
    response_model=PokemonTrainerEvaluations,
    summary="포켓몬 한 마리의 트레이너별 상성 평가·이유 목록 조회",
    description=(
        "선택한 포켓몬 한 마리를 트레이너마다 비교한 평가를 한 번에 반환합니다.\n\n"
        "**사용 방법**\n"
        "- 포켓몬 목록의 `id`를 전달합니다. 예: `/api/recommendations/pokemon/16?category=gym-leader` → 레파르다스의 관장별 평가\n"
        "- `category`를 보내지 않으면 모든 트레이너를 평가합니다.\n\n"
        "**반환 정보**\n"
        "- 트레이너별 점수(0~100), 평가(좋음·보통·나쁨), 추천 이유, 주의점\n"
        "- 순서는 트레이너 목록 API와 같습니다(관장 배지 순 → 사천왕 → 챔피언 → 플라스마단).\n"
        "- 각 항목의 점수와 설명은 포켓몬·트레이너 한 쌍을 평가하는 API와 같습니다.\n\n"
        "**평가 범위**\n"
        "- 포켓몬 자신의 타입을 공격 타입으로 가정합니다. 실제 보유 기술·특성·능력치·레벨은 반영하지 않습니다.\n"
        "- 점수는 승률이 아니며, 현재 포획 가능 여부나 승리를 보장하지 않습니다."
    ),
    response_description="포켓몬 정보와 트레이너별 상성 점수·평가·설명",
    responses={
        404: {"description": "등록되지 않은 포켓몬 ID입니다."},
        422: {"description": "음수·정수가 아닌 포켓몬 ID 또는 지원하지 않는 분류입니다."},
        500: {"description": "데이터 읽기 실패, 잘못된 포켓몬 참조·타입 또는 빈 상대 파티 등 서버 데이터 오류입니다."},
    },
)
def get_trainer_evaluations(
    pokemon_id: int = Path(ge=0, description="하나도감 기준 포켓몬 ID. 0(비크티니)도 유효합니다.", examples=[16]),
    category: TrainerCategory | None = Query(
        default=None,
        description="`gym-leader`, `elite-four`, `champion`, `plasma` 중 하나. 보내지 않으면 전체입니다.",
        examples=["gym-leader"],
    ),
):
    try:
        return recommendation_service.get_trainer_evaluations(pokemon_id, category)
    except (OSError, ValueError, KeyError, TypeError) as error:
        raise HTTPException(status_code=500, detail="추천 계산에 필요한 데이터가 올바르지 않습니다.") from error


@router.get(
    "/trainers/{trainer_id}",
    response_model=TrainerRecommendations,
    summary="선택한 트레이너 상대 추천 포켓몬 목록 조회",
    description=(
        "트레이너 ID만 전달하면 `usable`이 1인 포켓몬을 상대 파티와 비교해 순위로 반환합니다.\n\n"
        "**사용 방법**\n"
        "- 트레이너 목록 API의 `id`를 사용합니다. 관장·사천왕·챔피언·플라스마 인물 모두 조회할 수 있습니다.\n"
        "- 예: `/api/recommendations/trainers/elesa?limit=10` → 카밀레 상대 상위 10마리\n\n"
        "**정렬과 반환 정보**\n"
        "- 점수 내림차순, 동점이면 포켓몬 ID 오름차순입니다.\n"
        "- 후보별 이름·타입·점수·평가·추천 이유·주의점을 반환합니다.\n"
        "- `usable`이 0인 포켓몬(현재 전설·환상)은 추천 후보에서 제외한 뒤 정렬하고 limit을 적용합니다.\n"
        "- `total_count`는 usable 필터 적용 후, limit 적용 전 후보 수입니다. 후보가 적으면 limit보다 적게 반환합니다.\n"
        "- 점수가 낮은 후보도 순위에 포함되므로 주의점을 함께 확인해야 합니다.\n\n"
        "**평가 범위**\n"
        "- 후보 자신의 타입으로 공격한다고 가정하고, 상대의 복합 타입과 파티 전체를 평가합니다.\n"
        "- 상대 파티의 포켓몬은 usable 값과 관계없이 상성 계산에 포함합니다.\n"
        "- 기존 공통 알고리즘(타입 상성 50% + 상대 최고 레벨 기준 능력치 50%)을 사용하며 실제 기술·특성은 반영하지 않습니다.\n"
        "- 현재 위치·스토리 진행도에 따른 포획 가능 여부는 반영하지 않습니다. 점수는 승률이 아닙니다."
    ),
    response_description="상대 정보와 후보 포켓몬의 상성 순위·추천 이유·주의점",
    responses={
        404: {"description": "등록되지 않은 트레이너 ID입니다."},
        422: {"description": "공백이 포함된 트레이너 ID 또는 1~50 범위의 정수가 아닌 limit입니다."},
        500: {"description": "데이터 읽기 실패, 중복 ID, 잘못된 타입·usable·파티 참조 또는 빈 상대 파티입니다."},
    },
)
def get_trainer_recommendations(
    trainer_id: str = Path(min_length=1, pattern=r"^\S+$", description="트레이너 목록에서 받은 상대 ID.", examples=["elesa"]),
    limit: int = Query(default=10, ge=1, le=50, description="반환할 추천 개수. 기본 10개, 최대 50개.", examples=[10]),
):
    try:
        return trainer_recommendation_service.get_trainer_recommendations(trainer_id, limit)
    except (OSError, ValueError, KeyError, TypeError) as error:
        raise HTTPException(status_code=500, detail="추천 계산에 필요한 데이터가 올바르지 않습니다.") from error


@router.post(
    "/explanation",
    response_model=AiExplanationResponse,
    summary="선택한 포켓몬·트레이너 조합의 추천 설명 구성",
    description=(
        "포켓몬 ID와 트레이너 ID를 JSON 본문으로 보내면 실제 데이터로 추천 설명을 구성합니다.\n\n"
        "**사용 방법**\n"
        "- 예: `{\"pokemon_id\": 35, \"trainer_id\": \"elesa\"}` → 두더류·카밀레\n"
        "- ID는 목록 API에서 조회합니다. 포켓몬 ID는 하나도감 기준이며 전국도감 번호와 다릅니다.\n"
        "- 타입·점수·모델 이름·프롬프트는 클라이언트가 전달하지 않습니다.\n\n"
        "**설명 구성**\n"
        "- 백엔드가 기존 알고리즘으로 점수와 타입 상성 원인을 계산합니다.\n"
        "- AI는 근거 순서만 선택합니다. 선택 결과를 검증하고 최종 문장은 백엔드가 구성합니다.\n"
        "- 근거 점수에는 상대 최고 레벨 기준 능력치가 50% 반영됩니다. 실제 기술·특성·현재 포획 가능 여부는 반영하지 않으며 점수는 승률이 아닙니다.\n\n"
        "**프론트 표시 방법**\n"
        "- `used_neutral_explanation=true`이면 `neutral_explanation`을 표시합니다.\n"
        "- 나머지는 `reasons`·`warnings` 목록을 항목별로 표시할 수 있습니다.\n"
        "- 기존 연결을 위해 `recommendation_reason`·`warning` 문자열도 유지합니다. 목록이 비면 안내 문자열을 사용할 수 있습니다.\n"
        "- 공통으로 `evaluation_scope`를 평가 기준 안내에 사용합니다.\n\n"
        "**AI 실패와 등배 처리**\n"
        "- 웹 API는 서버 환경변수 `OLLAMA_ENABLED`(기본 true), `OLLAMA_TIMEOUT_SECONDS`(기본 10)를 사용합니다.\n"
        "- `OLLAMA_ENABLED=false`이면 모델 연결 시도 없이 기본 설명으로 200을 반환합니다. 전체 등배는 대체 처리와 구분합니다.\n"
        "- timeout은 0보다 큰 유한한 초 단위 숫자이며, 모델 통신 대기 설정입니다. 전체 요청 시간의 절대 상한은 아닙니다.\n"
        "- 이 설정은 요청 본문에서 변경할 수 없습니다. 로컬 실험 도구는 기존 CLI 옵션을 사용합니다.\n"
        "- 연결 실패·시간 초과·잘못된 AI 선택은 기본 설명으로 대체하고 `200 OK`를 반환합니다.\n"
        "- 비활성화·오류로 기본 설명을 사용할 때 `ai_used=false`, `used_fallback=true`입니다.\n"
        "- 전체 등배는 모델을 호출하지 않으며 세 플래그는 각각 false·false·true입니다.\n"
        "- 원본 데이터 오류나 잘못된 서버 설정은 500으로 구분합니다."
    ),
    response_description="기존 점수·평가, 추천 이유·주의점 또는 등배 안내와 처리 방식",
    responses={
        404: {"description": "등록되지 않은 포켓몬 또는 트레이너 ID입니다."},
        422: {"description": "필수 ID 누락, 음수·정수가 아닌 포켓몬 ID, 공백이 있는 트레이너 ID 또는 허용되지 않은 추가 필드입니다."},
        500: {"description": "원본 데이터 읽기·타입·파티 참조 오류 또는 잘못된 서버 AI 설정입니다."},
    },
)
def create_recommendation_explanation(request: AiExplanationRequest):
    try:
        return ai_explanation_service.get_explanation(request.pokemon_id, request.trainer_id)
    except (OSError, ValueError, KeyError, TypeError) as error:
        raise HTTPException(status_code=500, detail="추천 설명에 필요한 데이터 또는 서버 설정이 올바르지 않습니다.") from error
