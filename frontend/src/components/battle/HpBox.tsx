import type { MonView } from "../../battle/engine";
import { STATUS_KO, type Side } from "../../battle/events";

/** HP 비율에 따른 막대 색 (초록 → 노랑 → 빨강) */
export function hpColor(ratio: number): string {
  return ratio > 0.5 ? "#3fcf6a" : ratio > 0.2 ? "#f2c230" : "#e8453c";
}

/**
 * 이름·레벨·HP 막대 상자. 상대(e)는 왼쪽 위, 나(p)는 오른쪽 아래에 놓이고 내 쪽만 HP 숫자를 보여 줍니다.
 * hp는 연출 중 보여 줄 값(엔진 값보다 늦게 따라감)입니다.
 */
export function HpBox({ side, mon, hp, team, fainted }: { side: Side; mon: MonView; hp: number; team: number; fainted: Set<number> }) {
  const ratio = Math.max(0, hp) / mon.max;
  return (
    <div className={`bt-box ${side}`}>
      <div className="row">
        <span>
          {mon.name}
          {mon.status && <span className="st">{STATUS_KO[mon.status] ?? mon.status}</span>}
        </span>
        <span>Lv.{mon.level}</span>
      </div>
      <div className="bt-hp">
        <i>HP</i>
        <div className="bt-bar">
          <div style={{ width: `${ratio * 100}%`, backgroundColor: hpColor(ratio) }} />
        </div>
      </div>
      {side === "p" && (
        <div className="bt-hpnum">
          {Math.max(0, hp)} / {mon.max}
        </div>
      )}
      <div className="bt-balls">
        {Array.from({ length: team }, (_, i) => (
          <span key={i} className={fainted.has(i) ? "f" : ""} />
        ))}
      </div>
    </div>
  );
}
