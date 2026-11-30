import { useState } from "react";
import { useApi, useApiAll, type PokemonDetail, type TrainerDetail, type TrainerSummary } from "../api/client";
import type { SuggestedMoves } from "../api/moves";
import { typeLabel } from "../lib/pokemon";
import { StatusView } from "./StatusView";

/**
 * 포켓몬 상세의 "레벨별 추천 기술" 칸. 추천 기술 API(GET /api/pokemon/{id}/recommended-moves)를 씁니다.
 * - 전체 레벨: 레벨 제한 없이 레벨업 기술 중 추천 (상대 없음)
 * - N번째 관장 상대: 그 관장의 추천 레벨(에이스 +3)까지 배우는 기술 중, 그 관장 파티 상대로 추천
 * 흐린 칸은 채우기용 기술(1위 점수의 절반 미만), 같은 타입 기술에는 "자속" 표시를 붙입니다.
 */
export function RecommendedMovesPanel({ pokemon, leaders }: { pokemon: PokemonDetail; leaders: TrainerSummary[] }) {
  const sorted = [...leaders].sort((a, b) => (a.badge_order ?? 99) - (b.badge_order ?? 99));
  // 관장마다 추천 레벨(에이스 +3)을 알려면 파티 레벨이 필요합니다 (같은 주소는 한 번만 요청).
  const details = useApiAll<TrainerDetail>(sorted.map((t) => `/trainers/${encodeURIComponent(t.id)}`));
  const [pick, setPick] = useState("");
  const levelOf = (i: number) => (details.status === "ok" ? Math.max(...details.data[i].party.map((p) => p.level)) + 3 : null);
  const index = sorted.findIndex((t) => t.id === pick);
  const level = index >= 0 ? levelOf(index) : null;
  const path =
    index < 0 ? `/pokemon/${pokemon.id}/recommended-moves` : level !== null ? `/pokemon/${pokemon.id}/recommended-moves?level=${level}&trainer_id=${encodeURIComponent(pick)}` : null;
  const moves = useApi<SuggestedMoves>(path);

  return (
    <section className="panel moves" style={{ flex: 1 }}>
      <div className="ph">
        레벨별 추천 기술
        <select className="mvpick" value={pick} onChange={(e) => setPick(e.target.value)} aria-label="추천 기술 기준">
          <option value="">전체 레벨</option>
          {sorted.map((t, i) => (
            <option key={t.id} value={t.id} disabled={levelOf(i) === null}>
              {t.badge_order}번째 관장 {t.name} 상대{levelOf(i) !== null ? ` · Lv.${levelOf(i)}` : ""}
            </option>
          ))}
        </select>
      </div>
      <div className="pb">
        {moves.status !== "ok" ? (
          <div style={{ gridColumn: "1 / -1" }}>
            <StatusView status={moves.status} what="추천 기술" error={moves.error} onRetry={moves.retry} />
          </div>
        ) : moves.data.moves.length === 0 ? (
          <p className="empty" style={{ gridColumn: "1 / -1" }}>
            {moves.data.empty_reason ?? "추천할 공격 기술이 없습니다."}
          </p>
        ) : (
          <>
            {moves.data.moves.map((m) => (
              <div key={m.id} className={m.is_filler ? "mvcard filler" : "mvcard"} title={m.reason}>
                <div className="mvtop">
                  <b>{m.name}</b>
                  {m.stab && <em>자속</em>}
                  {m.is_filler && <small>채우기용</small>}
                </div>
                <div className="mvmeta">
                  <span className={`type ${m.type}`}>{typeLabel(m.type)}</span>
                  <span>위력 {Math.round(m.expected_power)}</span>
                  <span>Lv.{m.learn_level}</span>
                </div>
              </div>
            ))}
            <p className="mvnote" title={moves.data.evaluation_scope}>
              {moves.data.level === null ? "모든 레벨업 기술 기준" : `Lv.${moves.data.level}까지 배우는 기술 · ${moves.data.trainer_name} 파티 상대`} · 흐린 칸은 채우기용
            </p>
          </>
        )}
      </div>
    </section>
  );
}
