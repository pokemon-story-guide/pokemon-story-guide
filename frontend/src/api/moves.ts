/** GET /api/pokemon/{id}/recommended-moves?level=&trainer_id= 응답 (#42·#44, is_filler는 #45) */
export interface SuggestedMove {
  id: number;
  name: string;
  /** 영어 타입 키 (fire, water …) */
  type: string;
  expected_power: number;
  learn_level: number;
  /** 포켓몬과 같은 타입 (1.5배) */
  stab: boolean;
  score: number;
  /** 1위 기술 점수의 절반 미만이라 칸을 채우려고 넣은 기술 */
  is_filler: boolean;
  reason: string;
}

export interface SuggestedMoves {
  pokemon_id: number;
  level: number | null;
  trainer_id: string | null;
  trainer_name: string | null;
  /** 최대 4개, 없으면 빈 목록 */
  moves: SuggestedMove[];
  /** 빈 목록일 때 이유 */
  empty_reason: string | null;
  /** 계산 기준 설명 */
  evaluation_scope: string;
}
