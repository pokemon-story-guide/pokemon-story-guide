/**
 * 진행에 따른 자동 잠금 해제 (세이브 묵데이터를 불러오는 시점 기준). 예전의 시연 버튼(뱃지 채우기·챔피언 열기·스토리 클리어)을 대신합니다.
 *
 * - 관장: N번째 관장을 누르면 N번째 세이브를 불러오고 N+1번째 관장이 열립니다.
 * - 챔피언: 사천왕 4명을 모두 누르면 열립니다 (누른 사천왕은 이 브라우저에 기억).
 * - N 스토리: 그 스토리의 세이브 시점에 닿으면 열립니다 (lib/gameSave.ts의 상대 → 세이브).
 *   넝쿨마을은 처음부터, 칠보시티는 2번째 관장이 열렸을 때(=1번째 관장을 지난 뒤), 뇌문시티는 4번째, 전기돌동굴은 6번째,
 *   N의 성은 챔피언이 열렸을 때(사천왕 4명을 지난 뒤, 게임에서도 사천왕 뒤에 N의 성이 나타남).
 * - 열린 것은 진행 상태 API(/api/progress, lib/progress.ts)에 저장합니다.
 * - 열리는 효과는 누른 순간이 아니라 그 화면으로 다시 돌아왔을 때 나옵니다 (화면마다 "본 상태"를 이 브라우저에 기억해 두고 비교).
 */
import { useEffect, useRef, useState } from "react";
import { saveIdFor } from "./gameSave";
import { getProgress, updateProgress } from "./progress";

const KEY_ELITES = "psg.elitesCleared";
const KEY_SEEN = "psg.seen";
const GYM_COUNT = 8;

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}
function writeJson(key: string, value: unknown): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // 저장소를 쓸 수 없어도 화면은 그대로 동작합니다.
  }
}

/** N 스토리(트레이너 id)가 열리는 조건: 필요한 "열린 관장 수" (N의 성은 챔피언이 열려야 함) */
export function nStoryRequirement(trainerId: string): { gym: number } | { champion: true } {
  const save = saveIdFor(trainerId); // n-1, gym-2, gym-4, gym-6, league
  const m = /^gym-(\d+)$/.exec(save);
  if (m) return { gym: Number(m[1]) };
  if (save === "league") return { champion: true };
  return { gym: 1 }; // 넝쿨마을: 처음부터
}

/** 열린 N 스토리 수 (스토리 순서대로) */
export function openNStories(storyIds: readonly string[], gymUnlocked: number, championUnlocked: boolean): number {
  let open = 0;
  for (const id of storyIds) {
    const req = nStoryRequirement(id);
    const ok = "champion" in req ? championUnlocked : gymUnlocked >= req.gym;
    if (!ok) break;
    open += 1;
  }
  return Math.max(1, open);
}

/** 서버의 "깬 N 스토리 수"(n_story_cleared)도 열린 수에 맞춰 둡니다 (열린 수 - 1). */
function nClearedFor(storyIds: readonly string[], gymUnlocked: number, championUnlocked: boolean): number {
  return storyIds.length === 0 ? 0 : openNStories(storyIds, gymUnlocked, championUnlocked) - 1;
}

/** 관장을 눌렀을 때 (badge = 체육관 번호 1~8): 다음 관장을 엽니다. 이미 더 열려 있으면 그대로. */
export function recordGymPick(badge: number, storyIds: readonly string[]): void {
  const { progress } = getProgress();
  const next = Math.min(GYM_COUNT, Math.max(progress.gym_unlocked, badge + 1));
  if (next === progress.gym_unlocked) return;
  void updateProgress({ gym_unlocked: next, n_story_cleared: nClearedFor(storyIds, next, progress.champion_unlocked) });
}

/** 지금까지 누른 사천왕 */
export function clearedElites(): string[] {
  return readJson<string[]>(KEY_ELITES, []);
}

/** 사천왕을 눌렀을 때: 기억해 두고, 4명을 모두 누르면 챔피언을 엽니다. */
export function recordElitePick(id: string, eliteIds: readonly string[], storyIds: readonly string[]): void {
  const done = new Set(clearedElites());
  done.add(id);
  writeJson(KEY_ELITES, [...done]);
  const { progress } = getProgress();
  if (!progress.champion_unlocked && eliteIds.length > 0 && eliteIds.every((e) => done.has(e))) {
    void updateProgress({ champion_unlocked: true, n_story_cleared: nClearedFor(storyIds, progress.gym_unlocked, true) });
  }
}

/* ---------- 돌아왔을 때 열리는 효과 ---------- */

export type SeenKey = "gym" | "elites" | "champion" | "nstory";
const SEEN_DEFAULT: Record<SeenKey, number> = { gym: 1, elites: 0, champion: 0, nstory: 1 };

/** 이 화면에서 지난번에 본 진행 값 */
export function readSeen(key: SeenKey): number {
  const all = readJson<Partial<Record<SeenKey, number>>>(KEY_SEEN, {});
  return all[key] ?? SEEN_DEFAULT[key];
}
/** 본 진행 값을 기억합니다 (열리는 효과를 보여 준 뒤) */
export function writeSeen(key: SeenKey, value: number): void {
  writeJson(KEY_SEEN, { ...readJson<Partial<Record<SeenKey, number>>>(KEY_SEEN, {}), [key]: value });
}

/** 화면에 들어와서 열리는 효과를 시작하기까지 기다리는 시간 (화면이 다 그려진 뒤 보이도록) */
export const REVEAL_DELAY_MS = 550;

/**
 * 화면에 보여 줄 진행 값. 이 화면에 들어올 때 한 번만, 지난번에 본 값에서 지금 값으로 열리는 효과를 냅니다.
 * - 이 화면에 있는 동안 진행이 바뀌어도(예: 관장을 눌러 다음 관장이 열림) 바로 보이지 않고, 다음에 돌아왔을 때 열립니다.
 * - ready: 진행 상태를 서버에서 불러왔는지 (불러오기 전 값으로 효과를 내지 않도록)
 * 돌려주는 값: shown(지금 보여 줄 값), from(이번에 새로 열린 구간의 시작, 효과가 없으면 null)
 */
export function useRevealedProgress(key: SeenKey, actual: number, ready: boolean): { shown: number; from: number | null } {
  const [shown, setShown] = useState(() => Math.min(readSeen(key), actual));
  const [from, setFrom] = useState<number | null>(null);
  const done = useRef(false);
  useEffect(() => {
    if (!ready || done.current) return;
    done.current = true;
    const seen = readSeen(key);
    if (actual <= seen) {
      setShown(actual);
      writeSeen(key, actual);
      return;
    }
    setShown(seen);
    const t = window.setTimeout(() => {
      setFrom(seen);
      setShown(actual);
      writeSeen(key, actual);
    }, REVEAL_DELAY_MS);
    return () => {
      // 개발 모드(StrictMode)에서 한 번 뗐다 붙일 때도 효과가 다시 나도록
      window.clearTimeout(t);
      done.current = false;
    };
    // actual은 들어올 때의 값만 씁니다 (이 화면에 있는 동안 바뀐 값은 다음에 돌아왔을 때 보여 줌)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, key]);
  return { shown, from };
}
