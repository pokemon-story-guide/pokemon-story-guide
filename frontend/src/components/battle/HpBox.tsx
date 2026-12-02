import type { CSSProperties } from "react";
import type { MonView } from "../../battle/engine";
import { STATUS_KO, type Side } from "../../battle/events";

/** HP 비율에 따른 막대 색 (초록 → 노랑 → 빨강) */
export function hpColor(ratio: number): string {
  return ratio > 0.5 ? "#3fcf6a" : ratio > 0.2 ? "#f2c230" : "#e8453c";
}

/** HP 상자 막대 색: 윗줄 밝은 색 + 본색 (4세대 HP 막대처럼 두 줄) */
function barColors(ratio: number): { hl: string; hp: string } {
  if (ratio > 0.5) return { hl: "#70f8a8", hp: "#18c020" };
  if (ratio > 0.2) return { hl: "#f8e038", hp: "#c8a808" };
  return { hl: "#f85838", hp: "#a84048" };
}

/**
 * 이름·레벨·HP 막대 상자. 상대(e)는 왼쪽 위, 나(p)는 오른쪽 아래에 놓이고 내 쪽만 HP 숫자를 보여 줍니다.
 * 상자 틀은 배틀 필드 그림(src/data/battle/field/hp-box-*.png)이고, 글자와 막대 채움만 그립니다.
 * hp는 연출 중 보여 줄 값(엔진 값보다 늦게 따라감)입니다.
 */
export function HpBox({ side, mon, hp }: { side: Side; mon: MonView; hp: number }) {
  const ratio = Math.max(0, hp) / mon.max;
  const { hl, hp: main } = barColors(ratio);
  return (
    <div className={`bt-box ${side}`}>
      <div className="nm">
        {mon.name}
        {mon.status && <span className="st">{STATUS_KO[mon.status] ?? mon.status}</span>}
      </div>
      <div className="blv">
        <small>Lv</small>
        {mon.level}
      </div>
      <div className="bt-bar" aria-label={`HP ${Math.max(0, hp)} / ${mon.max}`}>
        <div style={{ width: `${ratio * 100}%`, "--hl": hl, "--hp": main } as CSSProperties} />
      </div>
      {side === "p" && (
        <div className="bt-hpnum">
          {Math.max(0, hp)}/ {mon.max}
        </div>
      )}
    </div>
  );
}
