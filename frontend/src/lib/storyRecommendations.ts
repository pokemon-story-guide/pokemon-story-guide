/**
 * 상대별 추천 포켓몬 (스토리 순서 + 추천 점수). 관장 상세의 "추천 포켓몬"과 대결하기의 "상대 추천" 탭이 같은 순서를 씁니다.
 *
 * 순서
 * 1) 이 상대를 만나기 전에 잡거나 진화시킬 수 있는 포켓몬을 추천 점수 높은 순으로
 * 2) 그다음 나중에 구하는 포켓몬을 먼저 구할 수 있는 단계 순으로, 같은 단계 안에서는 추천 점수 높은 순으로
 *    (예: 2번째 관장 상대에서 9번도로에서 나오는 포켓몬은 점수가 높아도 뒤로)
 *
 * 점수: 추천 API(#25, GET /api/recommendations?pokemon_id=&trainer_id=)에 포켓몬마다 물어봅니다 (약 140번, 같은 주소는 한 번만 요청).
 * 트레이너별 목록 API(#30)는 최대 50마리라 스토리 순서로 다시 줄 세울 수 없어서 쓰지 않습니다.
 */
import { combineStatus, useApi, useApiAll, type PokemonCard, type Recommendation } from "../api/client";
import { useStoryAvailability, type StoryInfo } from "./storyAvailability";

/**
 * 추천에서 빼는 전설·환상 포켓몬 (data/mon.json의 usable: 0).
 * 포켓몬 API 응답에 usable이 없어 임시로 화면에 둡니다. API에 생기면 그 값으로 바꿉니다.
 */
export const LEGENDARY_IDS: ReadonlySet<number> = new Set([0, 144, 145, 146, 147, 148, 149, 150, 151, 152, 153, 154, 155]);

export interface RankedPokemon extends PokemonCard {
  rec: Recommendation;
  story: StoryInfo;
}

/** 스토리 순서 → 추천 점수 순 비교 */
export function compareByStory(a: { id: number; rec: { score: number }; story: StoryInfo }, b: { id: number; rec: { score: number }; story: StoryInfo }): number {
  return (
    Number(b.story.available) - Number(a.story.available) ||
    (a.story.available ? 0 : a.story.firstStage - b.story.firstStage) ||
    b.rec.score - a.rec.score ||
    a.id - b.id
  );
}

/** level은 이 상대의 추천 레벨(에이스 +3) */
export function useStoryRecommendations(trainerId: string, level: number) {
  const list = useApi<PokemonCard[]>("/pokemon");
  const candidates = (list.data ?? []).filter((p) => !LEGENDARY_IDS.has(p.id));
  const recs = useApiAll<Recommendation>(candidates.map((p) => `/recommendations?pokemon_id=${p.id}&trainer_id=${encodeURIComponent(trainerId)}`));
  const story = useStoryAvailability(
    trainerId,
    level,
    candidates.map((p) => p.id),
  );
  const retry = () => {
    list.retry();
    recs.retry();
    story.retry();
  };
  const merged = combineStatus(list, recs, story);
  if (merged.status !== "ok" || list.status !== "ok" || recs.status !== "ok" || !story.info || candidates.length === 0) {
    return { status: merged.status === "ok" ? "loading" : merged.status, error: merged.status === "error" ? merged.error : undefined, retry, ranked: null, info: null } as const;
  }
  const info = story.info;
  const ranked: RankedPokemon[] = candidates.map((p, i) => ({ ...p, rec: recs.data[i], story: info(p.id) })).sort(compareByStory);
  return { status: "ok", error: undefined, retry, ranked, info } as const;
}
