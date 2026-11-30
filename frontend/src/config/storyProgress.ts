/**
 * 스토리 진행 순서 (블랙·화이트). 관장별 추천 포켓몬을 "그 상대 전에 잡을 수 있는 포켓몬"부터 보여 줄 때 씁니다.
 *
 * ⚠ 임시 데이터: 서버에 스토리 진행 순서 API가 없어서 프론트에 둡니다.
 *    서버에 진행 순서(장소별 갈 수 있는 시점)가 생기면 이 파일을 지우고 API로 바꿉니다.
 *    장소 ID는 서버 장소 API(GET /api/locations)의 ID입니다.
 *
 * 순서 근거: Bulbapedia 블랙·화이트 공략 순서. 파도타기는 6번째 배지 뒤 7번도로에서 받으므로
 * 파도타기가 필요한 궐수의동굴·17번수로·18번도로·P2랩은 7번째 관장 앞 단계에 둡니다.
 */

export interface StoryStage {
  /** 이 단계 끝에 만나는 상대 (화면 안내 문구용) */
  until: string;
  /** 이 단계에서 새로 갈 수 있는 장소 ID */
  places: number[];
}

export const STORY_STAGES: StoryStage[] = [
  // 0: 마름꽃마을 → 1번도로 → 넝쿨마을(N 첫 배틀) → 2번도로 → 성신시티 → 꿈터
  { until: "1번째 관장", places: [54, 1, 55, 2, 46, 26] },
  // 1: 3번도로 → 지하수맥굴 → 칠보시티
  { until: "2번째 관장", places: [3, 27, 47] },
  // 2: 바람개비숲 → 구름시티
  { until: "3번째 관장", places: [28, 48] },
  // 3: 4번도로 → 리조트데저트 → 고대의 성 → 뇌문시티
  { until: "4번째 관장", places: [4, 29, 30, 49] },
  // 4: 5번도로 → 물풍경도개교 → 물풍경시티 → 냉동컨테이너
  { until: "5번째 관장", places: [5, 24, 50, 32] },
  // 5: 6번도로 → 전기돌동굴 → 궐수시티
  { until: "6번째 관장", places: [6, 33, 51] },
  // 6: 7번도로(파도타기) → 타워오브해븐 → 태엽산 → 설화시티, 파도타기로 가는 궐수의동굴·17번수로·18번도로·P2랩
  { until: "7번째 관장", places: [7, 35, 36, 52, 34, 17, 18, 43] },
  // 7: 용나선탑 → 8번도로 → 설화의 습지초원 → 9번도로 → 쌍용시티
  { until: "8번째 관장", places: [37, 8, 38, 9, 53] },
  // 8: 10번도로 → 챔피언로드 → 포켓몬리그
  { until: "사천왕·챔피언", places: [10, 39, 59] },
];

/** 위 단계에 없는 장소(11~16번도로, 보배마을, 물결만, 자이언트홀 등)는 엔딩 뒤로 봅니다. */
export const POSTGAME_STAGE = STORY_STAGES.length;

/** 각 단계 끝에 만나는 대표 상대 (단계별 추천 레벨 = 이 상대의 에이스 +3). 리그는 사천왕 기준 */
export const STAGE_TRAINERS: readonly string[] = ["chili", "lenora", "burgh", "elesa", "clay", "skyla", "brycen", "drayden", "shauntal"];

/** 파도타기를 받는 단계 (6번째 배지 뒤 7번도로) */
export const SURF_STAGE = 6;

/** 물에서만 나오는 포켓몬 (배쓰나이, 탱그릴, 탱탱겔, 맘복치). 서버 출현 데이터에 잡는 방법이 없어 따로 적습니다. */
export const WATER_ONLY_IDS: readonly number[] = [56, 98, 99, 100];

/** 시작 포켓몬(주리비얀·뚜꾸리·수댕이)은 처음부터 데리고 있습니다. */
export const STARTER_IDS: readonly number[] = [1, 4, 7];

/** 트레이너를 만나는 단계. 그 단계까지의 장소에서 잡은 포켓몬을 데려갈 수 있습니다. */
const TRAINER_STAGE: Record<string, number> = {
  chili: 0,
  cilan: 0,
  cress: 0,
  lenora: 1,
  burgh: 2,
  elesa: 3,
  clay: 4,
  skyla: 5,
  brycen: 6,
  drayden: 7,
  iris: 7,
  "n-nacrene-city": 1,
  "n-nimbasa-city": 3,
  "n-chargestone-cave": 5,
};

/** 단계 중간에 만나는 상대는 갈 수 있는 장소를 직접 적습니다 (넝쿨마을의 N: 마름꽃마을·1번도로·넝쿨마을까지). */
const TRAINER_PLACES: Record<string, number[]> = {
  "n-accumula-town": [54, 1, 55],
};

/** 갈 수 있는 장소를 직접 적은 상대인지 (단계 중간에 만나는 상대) */
export function hasFixedPlaces(trainerId: string): boolean {
  return trainerId in TRAINER_PLACES;
}

/** 사천왕·챔피언·N의 성·게치스처럼 위에 없는 상대는 리그 단계로 봅니다. */
export function trainerStage(trainerId: string): number {
  if (trainerId in TRAINER_PLACES) return 0;
  return TRAINER_STAGE[trainerId] ?? POSTGAME_STAGE - 1;
}

/** 이 상대를 만나기 전까지 갈 수 있는 장소 ID */
export function placesBefore(trainerId: string): ReadonlySet<number> {
  const fixed = TRAINER_PLACES[trainerId];
  if (fixed) return new Set(fixed);
  return new Set(STORY_STAGES.slice(0, trainerStage(trainerId) + 1).flatMap((s) => s.places));
}

/** 장소 ID → 처음 갈 수 있는 단계 */
export const PLACE_STAGE: ReadonlyMap<number, number> = new Map(
  STORY_STAGES.flatMap((s, i) => s.places.map((id) => [id, i] as const)),
);
