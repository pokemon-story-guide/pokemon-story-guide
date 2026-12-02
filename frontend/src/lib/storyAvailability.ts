/**
 * 스토리 진행상 "이 상대를 만나기 전에 잡을 수 있는 포켓몬"인지 계산합니다.
 * - 출현 정보: 장소 API(GET /api/locations/{id}/pokemon)
 * - 진화: 포켓몬 API(GET /api/pokemon/{id})의 evolution_chain
 * - 단계별 레벨: 단계 끝 상대의 파티(GET /api/trainers/{id})에서 에이스 +3
 * - 진행 순서: config/storyProgress.ts (서버에 진행 순서 API가 없어 임시로 프론트에 둠)
 *
 * 서버 출현 데이터에는 잡는 방법(풀숲·파도타기·낚시)과 레벨이 없어서 두 가지를 보정합니다.
 * - 물에서만 나오는 포켓몬(WATER_ONLY_IDS)은 파도타기를 받는 단계부터 잡을 수 있다고 봅니다.
 * - 진화한 모습이 초반 장소에 나오는 경우(예: 꿈터의 보르그)는 파도타기 뒤 높은 레벨 구역인 경우가 많아서,
 *   그 단계 레벨로 진화 조건을 맞출 수 있을 때만 잡을 수 있다고 봅니다.
 */
import { useApi, useApiAll, type Location, type LocationPokemon, type PokemonDetail, type TrainerDetail } from "../api/client";
import {
  PLACE_STAGE,
  POSTGAME_STAGE,
  STAGE_TRAINERS,
  STARTER_IDS,
  SURF_STAGE,
  WATER_ONLY_IDS,
  hasFixedPlaces,
  placesBefore,
  trainerStage,
} from "../config/storyProgress";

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
  /** 처음 데려갈 수 있는 단계 (0 = 1번째 관장 전). 엔딩 뒤면 POSTGAME_STAGE, 야생에서 못 만나면 POSTGAME_STAGE + 1 */
  firstStage: number;
  /** 안내 문구 (툴팁) */
  note: string;
  /** 카드에 붙일 짧은 표시 (예: "배지 1개 후"). 지금 잡을 수 있으면 빈 문자열 */
  tag: string;
}

/** level은 이 상대의 추천 레벨(에이스 +3)이고, 진화 레벨 판단에 씁니다. */
export function useStoryAvailability(trainerId: string, level: number, pokemonIds: readonly number[]) {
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

  // 포켓몬 → 처음 나오는 단계 (스토리 장소가 아니면 엔딩 뒤, 물에서만 나오면 파도타기 단계부터)
  const wild = new Map<number, number>();
  places.data.forEach((list, i) => {
    const stage = PLACE_STAGE.get(placeIds[i]) ?? POSTGAME_STAGE;
    for (const p of list) {
      const s = WATER_ONLY_IDS.includes(p.id) ? Math.max(stage, SURF_STAGE) : stage;
      wild.set(p.id, Math.min(wild.get(p.id) ?? Infinity, s));
    }
  });
  // 넝쿨마을의 N처럼 단계 중간에 만나는 상대용: 이 상대 전까지 갈 수 있는 장소에 나오는 포켓몬
  const reachable = placesBefore(trainerId);
  const nearby = new Set<number>();
  places.data.forEach((list, i) => {
    if (reachable.has(placeIds[i])) list.forEach((p) => !WATER_ONLY_IDS.includes(p.id) && nearby.add(p.id));
  });
  // 포켓몬 → 진화 전 관계
  const preOf = new Map<number, { from: number; condition: string }>();
  for (const d of details.data) for (const r of d.evolution_chain ?? []) preOf.set(r.to.id, { from: r.from.id, condition: r.condition });
  // 단계별 추천 레벨 (단계 끝 상대의 에이스 +3)
  const stageLevel = stageTrainers.data.map((t) => Math.max(...t.party.map((p) => p.level)) + 3);

  const current = trainerStage(trainerId);
  const memo = new Map<string, boolean>();
  /** stage 단계(레벨 lv)까지 데려갈 수 있는지 */
  const can = (id: number, stage: number, lv: number, inPlace: (id: number) => boolean, depth = 0): boolean => {
    const key = `${id}:${stage}:${lv}:${inPlace === nearbyFn ? 1 : 0}`;
    const hit = memo.get(key);
    if (hit !== undefined) return hit;
    const pre = preOf.get(id);
    let ok = STARTER_IDS.includes(id);
    // 야생: 진화한 모습이면 진화 조건을 맞출 수 있는 단계부터 인정
    if (!ok && inPlace(id)) ok = !pre || canEvolve(pre.condition, stage, lv);
    if (!ok && pre && depth < 4) ok = can(pre.from, stage, lv, inPlace, depth + 1) && canEvolve(pre.condition, stage, lv);
    memo.set(key, ok);
    return ok;
  };
  const nearbyFn = (id: number) => nearby.has(id);
  const byStage = (stage: number) => (id: number) => (wild.get(id) ?? POSTGAME_STAGE + 1) <= stage;

  const info = (id: number): StoryInfo => {
    const available = can(id, current, level, hasFixedPlaces(trainerId) ? nearbyFn : byStage(current));
    let first = POSTGAME_STAGE + 1;
    for (let s = 0; s < POSTGAME_STAGE; s++) {
      if (can(id, s, stageLevel[s], byStage(s))) {
        first = s;
        break;
      }
    }
    if (first > POSTGAME_STAGE && [id, preOf.get(id)?.from].some((x) => x !== undefined && wild.has(x))) first = POSTGAME_STAGE;
    let note = STARTER_IDS.includes(id) ? "시작 포켓몬" : "이 상대 전에 잡을 수 있음";
    let tag = "";
    if (!available) {
      if (first <= current) [note, tag] = ["이 상대 바로 다음 장소에서 잡을 수 있음", "다음 장소"];
      else if (first < POSTGAME_STAGE) [note, tag] = [`배지 ${first}개를 모은 뒤 데려갈 수 있음`, `배지 ${first}개 후`];
      else if (first === POSTGAME_STAGE) [note, tag] = ["엔딩 이후에 잡을 수 있음", "엔딩 후"];
      else [note, tag] = ["야생에서 만날 수 없음", "야생 없음"];
    }
    return { available, firstStage: first, note, tag };
  };
  return { status, error: undefined, retry, info } as const;
}
