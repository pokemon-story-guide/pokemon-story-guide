import type { MoveCategory } from "./effects";

/** 화면 쪽: p = 나, e = 상대 */
export type Side = "p" | "e";

/** 엔진 기록을 화면이 차례로 보여 주는 단위 */
export type BattleEvent =
  | { type: "text"; text: string }
  | { type: "switch"; side: Side; idx: number }
  /** 나와 있던 포켓몬을 볼로 돌려보냄 (교체·날려버리기 전) */
  | { type: "recall"; side: Side }
  | { type: "move"; side: Side; moveType: string; category: MoveCategory; selfTarget: boolean }
  /** hit: 기술에 맞아 줄었을 때만 효과(보통·굉장함·별로). 독·반동 같은 데미지는 없음 */
  | { type: "hp"; side: Side; idx: number; hp: number; max: number; damage: boolean; hit?: "normal" | "super" | "weak" }
  | { type: "faint"; side: Side; idx: number }
  | { type: "status"; side: Side; idx: number; status: string }
  | { type: "turn"; n: number }
  | { type: "end"; won: boolean };

export const STATUS_KO: Record<string, string> = { par: "마비", brn: "화상", psn: "독", tox: "맹독", slp: "잠듦", frz: "얼음" };

export const STAT_KO: Record<string, string> = {
  atk: "공격",
  def: "방어",
  spa: "특수공격",
  spd: "특수방어",
  spe: "스피드",
  accuracy: "명중률",
  evasion: "회피율",
};

export const CATEGORY_ROLE: Record<string, string> = {
  "gym-leader": "체육관 관장",
  "elite-four": "사천왕",
  champion: "챔피언",
  plasma: "플라스마단",
};

export const MOVE_CATEGORY_KO: Record<MoveCategory, string> = { Physical: "물리", Special: "특수", Status: "변화" };

/** 받침에 맞춘 조사: josa("담죽", "이", "가") → "담죽이" */
export function josa(word: string, withFinal: string, withoutFinal: string): string {
  const code = word.charCodeAt(word.length - 1);
  const hasFinal = code >= 0xac00 && code <= 0xd7a3 && (code - 0xac00) % 28 !== 0;
  return word + (hasFinal ? withFinal : withoutFinal);
}
