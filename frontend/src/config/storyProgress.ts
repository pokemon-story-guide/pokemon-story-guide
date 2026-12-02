/**
 * 스토리 진행 순서 (블랙·화이트). 관장별 추천 포켓몬을 "그 상대 전에 잡을 수 있는 포켓몬"부터 보여 줄 때 씁니다.
 *
 * ⚠ 임시 데이터: 서버에 스토리 진행 순서 API가 없어서 프론트에 둡니다.
 *    서버에 진행 순서(장소별 갈 수 있는 시점)가 생기면 이 파일을 지우고 API로 바꿉니다.
 *    장소 ID는 서버 장소 API(GET /api/locations)의 ID입니다.
 *
 * 순서 근거: Bulbapedia 블랙·화이트 공략 순서. 파도타기는 6번째 배지 뒤 7번도로에서 받으므로
 * 파도타기가 필요한 궐수의동굴·17번수로·18번도로·P2랩은 7번째 관장 앞 단계에 둡니다.
 *
 * 서버 출현 데이터에는 잡는 방법·레벨이 없어서, 장소의 단계보다 늦게 잡히는 포켓몬(1번도로의 파도타기 구역 곤율랭,
 * 낚시로만 나오는 포켓몬, 꿈터의 선물 원숭이 등)은 src/data/story/encounter-stages.json에 따로 둡니다
 * (frontend/scripts/build_encounter_stages.py로 PokeAPI 블랙/화이트 출현 데이터에서 생성).
 */
import encounterStages from "../data/story/encounter-stages.json";
import mockSaves from "../data/saves/mock-saves.json";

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

/** 시작 포켓몬 셋 (주리비얀·뚜꾸리·수댕이) */
export const STARTER_IDS: readonly number[] = [1, 4, 7];

/** 파티에서 시작 포켓몬 계열을 찾아 그 시작 포켓몬(1·4·7)을 돌려줍니다 (주리비얀 1~3, 뚜꾸리 4~6, 수댕이 7~9). 없으면 null */
export function starterOf(partyIds: readonly number[]): number | null {
  const pid = partyIds.find((id) => id >= 1 && id <= 9);
  return pid === undefined ? null : 1 + 3 * Math.floor((pid - 1) / 3);
}

/**
 * 플레이어가 고른 시작 포켓몬: 세이브 묵데이터(src/data/saves/mock-saves.json)의 파티에서 읽습니다 (지금은 뚜꾸리).
 * 시작 포켓몬은 셋 중 하나만 고를 수 있어서, 나머지 둘(과 그 진화형)은 스토리에서 구할 수 없습니다.
 */
export const PLAYER_STARTER_ID: number = starterOf(mockSaves[0].party.map((p) => p.pid)) ?? 4;

/**
 * 시작 포켓몬에 따라 정해지는 것 (블랙·화이트): 성신시티 체육관에서 상대하는 관장(내 시작 포켓몬에 유리한 타입)과
 * 꿈터에서 받는 원숭이(그 관장에게 유리한 타입).
 * - 주리비얀 → 팟(불꽃), 앗차프 / 뚜꾸리 → 콘(물), 야나프 / 수댕이 → 덴트(풀), 바오프
 */
const BY_STARTER: Record<number, { firstGym: string; gift: number }> = {
  1: { firstGym: "chili", gift: 21 },
  4: { firstGym: "cress", gift: 17 },
  7: { firstGym: "cilan", gift: 19 },
};

/** 시작 포켓몬 → 1번째 체육관에서 실제로 상대하는 관장 (세이브 파티를 모르면 플레이어 시작 포켓몬 기준) */
export function firstGymLeaderFor(starterId: number | null): string {
  return (BY_STARTER[starterId ?? PLAYER_STARTER_ID] ?? BY_STARTER[PLAYER_STARTER_ID]).firstGym;
}

/** 1번째 체육관에서 실제로 상대하는 관장 (세이브 묵데이터의 뚜꾸리 → 콘) */
export const FIRST_GYM_LEADER = firstGymLeaderFor(PLAYER_STARTER_ID);

/** 꿈터에서 받는 원숭이 (뚜꾸리 → 야나프). 1번째 관장 전 단계에 꿈터에서 받습니다. */
export const STARTER_GIFT_ID = BY_STARTER[PLAYER_STARTER_ID].gift;
/** 선물 원숭이를 받는 장소 (꿈터) */
export const STARTER_GIFT_PLACE = 26;

/** 각 단계 끝에 만나는 대표 상대 (단계별 추천 레벨 = 이 상대의 에이스 +3). 1번째는 실제로 상대하는 관장, 리그는 사천왕 기준 */
export const STAGE_TRAINERS: readonly string[] = [FIRST_GYM_LEADER, "lenora", "burgh", "elesa", "clay", "skyla", "brycen", "drayden", "shauntal"];

/** 파도타기를 받는 단계 (6번째 배지 뒤 7번도로) */
export const SURF_STAGE = 6;

/** 그 장소에서는 잡을 수 없음 (선물·교환으로만 받거나 블랙·화이트에서는 그 장소에 안 나옴) */
export const NOT_HERE = 99;

/**
 * 장소의 단계보다 늦게 잡히는 포켓몬: 장소 ID → 포켓몬 ID → 실제로 잡을 수 있게 되는 단계 (9 = 엔딩 뒤, 99 = 그 장소에서는 못 잡음).
 * 예: 1번도로의 곤율랭(파도타기로 가는 깊은 풀숲 Lv.32~35) → 6, 꿈터의 원숭이 셋(선물) → 99.
 */
export const LATE_ENCOUNTERS: Readonly<Record<string, Readonly<Record<string, number>>>> = encounterStages.late;
/** 위 표의 근거 (예: "곤율랭: 깊은 풀숲 Lv.32~35 (파도타기로 가는 구역)") */
export const LATE_NOTES: Readonly<Record<string, Readonly<Record<string, string>>>> = encounterStages.notes;

/** 이 장소에서 이 포켓몬을 실제로 잡을 수 있게 되는 단계 (보통은 장소 단계 그대로) */
export function encounterStage(placeId: number, pokemonId: number, placeStage: number): number {
  const late = LATE_ENCOUNTERS[String(placeId)]?.[String(pokemonId)];
  return late === undefined ? placeStage : Math.max(placeStage, late);
}

/**
 * 버전 전용 포켓몬 (블랙·화이트). 반대 버전에서는 교환으로만 구할 수 있어서 스토리에서 구할 수 없음으로 봅니다.
 * 소미안·엘풍(블랙)과 치릴리·드레디어(화이트)는 야생만 버전 전용이고 칠보시티 교환으로 받을 수 있어서 넣지 않습니다.
 * 근거: pokemondb·serebii 블랙·화이트 버전 전용 목록. 전설(토네로스·볼트로스·레시라무·제크로무)은 추천에서 이미 빠집니다.
 */
export const VERSION_ONLY: Readonly<Record<"black" | "white", readonly number[]>> = {
  black: [80, 81, 82, 135, 136], // 고디탱·고디보미·고디모아젤, 벌차이·버랜지나
  white: [83, 84, 85, 133, 134], // 유니란·듀란·란쿨루스, 수리둥보·워글
};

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
