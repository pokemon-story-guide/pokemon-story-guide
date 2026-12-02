/**
 * 스토리 진행상 "이 상대를 만나기 전에 잡을 수 있는 포켓몬"인지 계산합니다.
 * - 출현 정보: 장소 API(GET /api/locations/{id}/pokemon)
 * - 진화: 포켓몬 API(GET /api/pokemon/{id})의 evolution_chain
 * - 단계별 레벨: 단계 끝 상대의 파티(GET /api/trainers/{id})에서 에이스 +3
 * - 진행 순서: config/storyProgress.ts (서버에 진행 순서 API가 없어 임시로 프론트에 둠)
 *
 * 서버 출현 데이터에는 잡는 방법(풀숲·파도타기·낚시·선물)과 레벨이 없어서 다음을 보정합니다.
 * - 장소의 단계보다 늦게 잡히는 포켓몬(파도타기·낚시로만, 파도타기로 가는 고레벨 풀숲, 선물)은
 *   src/data/story/encounter-stages.json의 단계를 씁니다 (예: 1번도로의 곤율랭은 파도타기 뒤).
 * - 시작 포켓몬은 고른 하나(뚜꾸리)만, 꿈터 선물 원숭이도 시작 포켓몬에 맞는 하나(야나프)만 받습니다.
 * - 버전 전용 포켓몬은 고른 버전(위쪽 바 로고로 전환)의 것만 구할 수 있습니다.
 * - 진화한 모습이 초반 장소에 나오는 경우(예: 꿈터의 보르그)는 그 단계 레벨로 진화 조건을 맞출 수 있을 때만 인정합니다.
 */
import { useApi, useApiAll, type Location, type LocationPokemon, type PokemonDetail, type TrainerDetail } from "../api/client";
import {
  NOT_HERE,
  PLACE_STAGE,
  PLAYER_STARTER_ID,
  POSTGAME_STAGE,
  STAGE_TRAINERS,
  STARTER_GIFT_ID,
  STARTER_GIFT_PLACE,
  STARTER_IDS,
  VERSION_ONLY,
  encounterStage,
  hasFixedPlaces,
  placesBefore,
  trainerStage,
} from "../config/storyProgress";
import { useGameVersion, type GameVersion } from "./gameSave";

/** 진화 조건을 이 단계·레벨에서 맞출 수 있는지. 통신 교환은 혼자 할 수 없으므로 제외합니다. */
function canEvolve(condition: string, stage: number, level: number): boolean {
  const lv = /레벨\s*(\d+)/.exec(condition);
  if (lv) return Number(lv[1]) <= level;
  if (condition.includes("통신")) return false;
  if (condition.includes("돌")) return stage >= 2; // 진화의 돌은 바람개비숲 무렵부터 구할 수 있다고 봅니다
  return true; // 친밀도 등
}

export interface StoryInfo {
  /** 이 상대 전까지 잡거나 진화시킬 수 있음 */
  available: boolean;
  /** 처음 데려갈 수 있는 단계 (0 = 1번째 관장 전). 엔딩 뒤면 POSTGAME_STAGE, 스토리에서 못 구하면 POSTGAME_STAGE + 1 */
  firstStage: number;
  /** 안내 문구 (툴팁) */
  note: string;
  /** 카드에 붙일 짧은 표시 (예: "배지 1개 후"). 지금 잡을 수 있으면 빈 문자열 */
  tag: string;
}

/** 계산에 필요한 서버 데이터 (API 응답 그대로) */
export interface StoryData {
  /** 장소 ID와 그 장소의 출현 포켓몬 (같은 순서) */
  placeIds: readonly number[];
  places: readonly (readonly LocationPokemon[])[];
  /** 계산할 포켓몬과 그 진화 전 포켓몬의 상세 (evolution_chain) */
  details: readonly PokemonDetail[];
  /** 단계별 대표 상대(STAGE_TRAINERS 순서)의 파티 */
  stageTrainers: readonly TrainerDetail[];
}

const VERSION_NAME: Record<GameVersion, string> = { black: "블랙", white: "화이트" };

/**
 * 스토리 판단 함수를 만듭니다 (API를 부르지 않는 순수 계산, 테스트에서도 씁니다).
 * level은 이 상대의 추천 레벨(에이스 +3)이고, 진화 레벨 판단에 씁니다.
 */
export function makeStoryInfo(trainerId: string, level: number, version: GameVersion, data: StoryData): (id: number) => StoryInfo {
  const otherVersion: GameVersion = version === "black" ? "white" : "black";
  const otherOnly = new Set(VERSION_ONLY[otherVersion]);
  const otherStarters = new Set(STARTER_IDS.filter((id) => id !== PLAYER_STARTER_ID));

  // 포켓몬 → 처음 잡을 수 있는 단계 (스토리 장소가 아니면 엔딩 뒤, 늦게 잡히는 경우는 encounter-stages.json의 단계)
  const wild = new Map<number, number>();
  const note = new Map<number, string>();
  data.places.forEach((list, i) => {
    const placeId = data.placeIds[i];
    const stage = PLACE_STAGE.get(placeId) ?? POSTGAME_STAGE;
    for (const p of list) {
      const s = PLACE_STAGE.has(placeId) ? encounterStage(placeId, p.id, stage) : stage;
      if (s >= NOT_HERE) continue;
      wild.set(p.id, Math.min(wild.get(p.id) ?? Infinity, s));
    }
  });
  // 시작 포켓몬에 맞는 선물 원숭이 (꿈터, 1번째 관장 전)
  const giftStage = PLACE_STAGE.get(STARTER_GIFT_PLACE) ?? 0;
  wild.set(STARTER_GIFT_ID, Math.min(wild.get(STARTER_GIFT_ID) ?? Infinity, giftStage));
  note.set(STARTER_GIFT_ID, "꿈터에서 받는 원숭이 (뚜꾸리를 고르면 야나프)");

  // 넝쿨마을의 N처럼 단계 중간에 만나는 상대용: 이 상대 전까지 갈 수 있는 장소에서 그 장소 단계에 바로 잡히는 포켓몬
  const reachable = placesBefore(trainerId);
  const nearby = new Set<number>();
  data.places.forEach((list, i) => {
    const placeId = data.placeIds[i];
    if (!reachable.has(placeId)) return;
    const stage = PLACE_STAGE.get(placeId) ?? POSTGAME_STAGE;
    list.forEach((p) => encounterStage(placeId, p.id, stage) <= stage && nearby.add(p.id));
  });
  if (reachable.has(STARTER_GIFT_PLACE)) nearby.add(STARTER_GIFT_ID);

  // 포켓몬 → 진화 전 관계
  const preOf = new Map<number, { from: number; condition: string }>();
  for (const d of data.details) for (const r of d.evolution_chain ?? []) preOf.set(r.to.id, { from: r.from.id, condition: r.condition });
  // 단계별 추천 레벨 (단계 끝 상대의 에이스 +3)
  const stageLevel = data.stageTrainers.map((t) => Math.max(...t.party.map((p) => p.level)) + 3);

  /** 이 포켓몬이 속한 진화 계열의 뿌리 (예: 염무왕 → 뚜꾸리) */
  const rootOf = (id: number): number => {
    let cur = id;
    for (let i = 0; i < 4 && preOf.has(cur); i++) cur = preOf.get(cur)!.from;
    return cur;
  };

  const current = trainerStage(trainerId);
  const memo = new Map<string, boolean>();
  const nearbyFn = (id: number) => nearby.has(id);
  /** stage 단계(레벨 lv)까지 데려갈 수 있는지 */
  const can = (id: number, stage: number, lv: number, inPlace: (id: number) => boolean, depth = 0): boolean => {
    const key = `${id}:${stage}:${lv}:${inPlace === nearbyFn ? 1 : 0}`;
    const hit = memo.get(key);
    if (hit !== undefined) return hit;
    if (otherOnly.has(id)) {
      memo.set(key, false);
      return false;
    }
    const pre = preOf.get(id);
    let ok = id === PLAYER_STARTER_ID;
    // 야생: 진화한 모습이면 진화 조건을 맞출 수 있는 단계부터 인정
    if (!ok && inPlace(id)) ok = !pre || canEvolve(pre.condition, stage, lv);
    if (!ok && pre && depth < 4) ok = can(pre.from, stage, lv, inPlace, depth + 1) && canEvolve(pre.condition, stage, lv);
    memo.set(key, ok);
    return ok;
  };
  const byStage = (stage: number) => (id: number) => (wild.get(id) ?? POSTGAME_STAGE + 1) <= stage;

  return (id: number): StoryInfo => {
    const available = can(id, current, level, hasFixedPlaces(trainerId) ? nearbyFn : byStage(current));
    let first = POSTGAME_STAGE + 1;
    for (let s = 0; s < POSTGAME_STAGE; s++) {
      if (can(id, s, stageLevel[s], byStage(s))) {
        first = s;
        break;
      }
    }
    const root = rootOf(id);
    const blockedByVersion = otherOnly.has(id) || otherOnly.has(root);
    const otherStarter = otherStarters.has(root);
    if (first > POSTGAME_STAGE && !blockedByVersion && !otherStarter && [id, preOf.get(id)?.from].some((x) => x !== undefined && wild.has(x)))
      first = POSTGAME_STAGE;
    let text = id === PLAYER_STARTER_ID || root === PLAYER_STARTER_ID ? "시작 포켓몬 (뚜꾸리)" : note.get(root) ?? "이 상대 전에 잡을 수 있음";
    let tag = "";
    if (!available) {
      if (blockedByVersion) [text, tag] = [`${VERSION_NAME[otherVersion]} 버전 전용 (${VERSION_NAME[version]}에서는 교환으로만 구할 수 있음)`, `${VERSION_NAME[otherVersion]} 전용`];
      else if (otherStarter) [text, tag] = ["고르지 않은 시작 포켓몬 (뚜꾸리를 골라서 스토리에서는 구할 수 없음)", "다른 스타팅"];
      else if (first <= current) [text, tag] = ["이 상대 바로 다음 장소에서 잡을 수 있음", "다음 장소"];
      else if (first < POSTGAME_STAGE) [text, tag] = [`배지 ${first}개를 모은 뒤 데려갈 수 있음`, `배지 ${first}개 후`];
      else if (first === POSTGAME_STAGE) [text, tag] = ["엔딩 이후에 잡을 수 있음", "엔딩 후"];
      else [text, tag] = ["스토리에서 야생으로 만날 수 없음", "야생 없음"];
    }
    return { available, firstStage: first, note: text, tag };
  };
}

/** level은 이 상대의 추천 레벨(에이스 +3)이고, 진화 레벨 판단에 씁니다. */
export function useStoryAvailability(trainerId: string, level: number, pokemonIds: readonly number[]) {
  const version = useGameVersion();
  const locations = useApi<Location[]>("/locations");
  const placeIds = (locations.data ?? []).map((l) => l.id);
  const places = useApiAll<LocationPokemon[]>(placeIds.map((id) => `/locations/${id}/pokemon`));
  const details = useApiAll<PokemonDetail>(pokemonIds.map((id) => `/pokemon/${id}`));
  const stageTrainers = useApiAll<TrainerDetail>(STAGE_TRAINERS.map((id) => `/trainers/${id}`));
  const states = [locations, places, details, stageTrainers];
  const status = states.some((s) => s.status === "error") ? "error" : states.every((s) => s.status === "ok") ? "ok" : "loading";
  const retry = () => states.forEach((s) => s.retry());
  const error = locations.error ?? places.error ?? details.error ?? stageTrainers.error;
  if (status !== "ok" || placeIds.length === 0 || !places.data || !details.data || !stageTrainers.data) return { status, error, retry, info: null } as const;
  const info = makeStoryInfo(trainerId, level, version, { placeIds, places: places.data, details: details.data, stageTrainers: stageTrainers.data });
  return { status, error: undefined, retry, info } as const;
}
