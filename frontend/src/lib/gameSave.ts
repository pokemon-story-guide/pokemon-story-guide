/**
 * 게임 버전(블랙·화이트)과 세이브 파일 (묵데이터).
 *
 * 실제 세이브 파일(.sav)을 아직 받을 수 없어서, 관장마다 "그 관장을 만날 무렵의 평균적인 진행"을 담은
 * 세이브 묵데이터(src/data/saves/mock-saves.json)를 둡니다. 관장·사천왕·N을 누르면 그 시점의 세이브를
 * 불러온 것처럼 바꿉니다. (만드는 방법: frontend/scripts/build_mock_saves.py — 서버 출현 데이터로 검증)
 *
 * - 버전: 기본 블랙. 화면 위쪽 바의 PokéNav 로고를 눌렀을 때만 블랙 ↔ 화이트가 바뀝니다 (숨은 버튼, 메인 화면 큰 로고는 아님). 8번 관장(사간/아이리스)과 N의 성에 반영됩니다.
 * - 저장: 불러온 세이브는 브라우저(localStorage)에 둡니다. 버전은 브라우저에 두면서 진행 상태 API(#41)에도 저장합니다(lib/progress.ts).
 *   저장소를 쓸 수 없는 환경(사생활 보호 창 등)에서는 화면을 닫기 전까지만 기억합니다.
 */
import { useSyncExternalStore } from "react";
import saves from "../data/saves/mock-saves.json";

export type GameVersion = "black" | "white";

export interface SavePokemon {
  /** 서버 pokemon_id (이름·타입은 포켓몬 API에서 받습니다) */
  pid: number;
  level: number;
}

export interface SaveSlot {
  id: string;
  /** 스토리 단계 (0 = 1번째 관장 전) */
  stage: number;
  location_id: number;
  location: string;
  badges: number;
  play_minutes: number;
  party: SavePokemon[];
}

export const SAVES: readonly SaveSlot[] = saves as SaveSlot[];

/** 상대 → 그 상대를 누를 때 불러올 세이브. 여기 없는 상대(사천왕·챔피언·N의 성·게치스)는 리그 세이브입니다. */
const TRAINER_SAVE: Record<string, string> = {
  chili: "gym-1",
  cilan: "gym-1",
  cress: "gym-1",
  lenora: "gym-2",
  burgh: "gym-3",
  elesa: "gym-4",
  clay: "gym-5",
  skyla: "gym-6",
  brycen: "gym-7",
  drayden: "gym-8",
  iris: "gym-8",
  "n-accumula-town": "n-1",
  "n-nacrene-city": "gym-2",
  "n-nimbasa-city": "gym-4",
  "n-chargestone-cave": "gym-6",
};

export function saveIdFor(trainerId: string): string {
  return TRAINER_SAVE[trainerId] ?? "league";
}

export function saveById(id: string | null): SaveSlot | null {
  return SAVES.find((s) => s.id === id) ?? null;
}

/* ---------- 저장소 (작은 전역 상태) ---------- */

const KEY_VERSION = "psg.version";
const KEY_SAVE = "psg.save";

function read(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}
function write(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // 저장소를 쓸 수 없어도 화면은 그대로 동작합니다.
  }
}

let version: GameVersion = read(KEY_VERSION) === "white" ? "white" : "black";
let saveId: string | null = saveById(read(KEY_SAVE))?.id ?? null;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export function getVersion(): GameVersion {
  return version;
}

/** 버전이 바뀔 때 알림을 받습니다 (진행 상태 API에 저장할 때 씀, lib/progress.ts). */
const versionListeners = new Set<(v: GameVersion) => void>();
export function subscribeVersion(cb: (v: GameVersion) => void): () => void {
  versionListeners.add(cb);
  return () => versionListeners.delete(cb);
}

/** 버전을 정합니다. silent면 서버에서 불러온 값이라 다시 저장하라는 알림을 보내지 않습니다. */
export function setVersion(v: GameVersion, opts: { silent?: boolean } = {}): void {
  if (v === version) return;
  version = v;
  write(KEY_VERSION, version);
  notify();
  if (!opts.silent) versionListeners.forEach((cb) => cb(v));
}

/** 블랙 ↔ 화이트를 바꾸고 바뀐 버전을 돌려줍니다. */
export function toggleVersion(): GameVersion {
  setVersion(version === "black" ? "white" : "black");
  return version;
}

/** 이 상대를 만날 무렵의 세이브를 불러옵니다 (관장·사천왕·N을 눌렀을 때). */
export function loadSaveFor(trainerId: string): SaveSlot {
  const slot = saveById(saveIdFor(trainerId)) as SaveSlot;
  saveId = slot.id;
  write(KEY_SAVE, slot.id);
  notify();
  return slot;
}

export function useGameVersion(): GameVersion {
  return useSyncExternalStore(subscribe, getVersion, getVersion);
}

export function useCurrentSave(): SaveSlot | null {
  const id = useSyncExternalStore(subscribe, () => saveId, () => saveId);
  return saveById(id);
}

export const VERSION_LABEL: Record<GameVersion, string> = { black: "블랙", white: "화이트" };

/** 플레이 시간 표시 (예: 1:35) */
export function playTime(minutes: number): string {
  return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, "0")}`;
}
