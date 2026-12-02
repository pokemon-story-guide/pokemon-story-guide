/**
 * 스토리 진행 상태 (열린 체육관 수, 챔피언 해금, 깬 N 스토리 수, 게임 버전).
 * 진행 상태 API(#41, GET·PATCH /api/progress, Redis)에 저장해서 화면을 옮기거나 새로고침해도 유지됩니다.
 * 사용자는 서버가 주는 쿠키로 구분됩니다 (로그인 없음).
 *
 * 서버에 저장하지 못하면(저장소 장애 등) 이 브라우저(localStorage)에만 기억하고 화면은 그대로 동작합니다.
 * 게임 버전은 lib/gameSave.ts의 버전과 맞춥니다: 서버에 저장된 버전을 불러오고, 로고로 바꾸면 서버에도 저장합니다.
 */
import { useSyncExternalStore } from "react";
import { getVersion, setVersion, subscribeVersion, type GameVersion } from "./gameSave";

export interface Progress {
  version: GameVersion | null;
  /** 열린 체육관 수 (1~8) */
  gym_unlocked: number;
  champion_unlocked: boolean;
  /** 깬 N 스토리 수 (0~6) */
  n_story_cleared: number;
}

const DEFAULT: Progress = { version: null, gym_unlocked: 1, champion_unlocked: false, n_story_cleared: 0 };
const KEY = "psg.progress";

/** loading: 불러오는 중, server: 서버와 맞춰짐, local: 서버에 저장하지 못해 이 브라우저에만 기억 */
export type ProgressMode = "loading" | "server" | "local";

function readLocal(): Progress {
  try {
    const raw = window.localStorage.getItem(KEY);
    return raw ? { ...DEFAULT, ...(JSON.parse(raw) as Partial<Progress>) } : DEFAULT;
  } catch {
    return DEFAULT;
  }
}
function writeLocal(p: Progress): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    // 저장소를 쓸 수 없어도 화면은 그대로 동작합니다.
  }
}

let state: { progress: Progress; mode: ProgressMode } = { progress: readLocal(), mode: "loading" };
const listeners = new Set<() => void>();
const set = (next: typeof state) => {
  state = next;
  writeLocal(next.progress);
  listeners.forEach((l) => l());
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  load();
  return () => listeners.delete(l);
};

async function request(method: "GET" | "PATCH", body?: Partial<Progress>): Promise<Progress> {
  const res = await fetch("/api/progress", {
    method,
    credentials: "same-origin",
    headers: body ? { "Content-Type": "application/json", Accept: "application/json" } : { Accept: "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw new Error(`${res.status}`);
  return (await res.json()) as Progress;
}

let loading: Promise<void> | null = null;
/**
 * 불러오기를 마치기 전에 로고로 버전을 바꿨는지.
 * 진행 상태를 아직 안 불러온 화면(트레이너 첫 화면·맵 등)에서 로고를 누르면 그때 불러오기가 시작되는데,
 * 서버 응답에 담긴 "누르기 전 버전"으로 방금 바꾼 버전을 되돌리지 않기 위해 씁니다.
 */
let versionChangedLocally = false;
/** 처음 쓸 때 한 번 서버에서 불러옵니다. */
function load(): Promise<void> {
  if (loading) return loading;
  loading = request("GET").then(
    (server) => {
      // 서버에 버전이 없거나 불러오는 사이에 로고로 바꿨으면 지금 버전을 쓰고 서버에도 저장합니다.
      const keepLocal = versionChangedLocally || !server.version;
      const version = keepLocal || !server.version ? getVersion() : server.version;
      if (!keepLocal) setVersion(version, { silent: true });
      if (version !== server.version) void save({ version });
      set({ progress: { ...server, version }, mode: "server" });
    },
    () => set({ progress: { ...state.progress, version: getVersion() }, mode: "local" }),
  );
  return loading;
}

/** 바꾼 값을 바로 화면에 반영하고 서버에 저장합니다 (실패하면 이 브라우저에만 기억). */
async function save(patch: Partial<Progress>): Promise<void> {
  set({ ...state, progress: { ...state.progress, ...patch } });
  try {
    const server = await request("PATCH", patch);
    set({ progress: { ...state.progress, ...server }, mode: "server" });
  } catch {
    set({ ...state, mode: "local" });
  }
}

export function updateProgress(patch: Partial<Progress>): Promise<void> {
  return save(patch);
}

// 로고로 버전을 바꾸면 서버에도 저장합니다 (아직 불러오기 전이면 불러온 뒤에).
subscribeVersion((v) => {
  versionChangedLocally = true;
  void load().then(() => {
    if (state.progress.version !== v) void save({ version: v });
  });
});

/** 지금 진행 상태 (테스트·화면 밖에서 읽을 때) */
export function getProgress(): { progress: Progress; mode: ProgressMode } {
  return state;
}

/** 처음 불러오기를 기다립니다 (테스트용). */
export function loadProgress(): Promise<void> {
  return load();
}

export function useProgress(): { progress: Progress; mode: ProgressMode } {
  return useSyncExternalStore(subscribe, () => state, () => state);
}
