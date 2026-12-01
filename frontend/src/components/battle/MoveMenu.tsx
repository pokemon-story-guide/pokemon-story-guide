import { useState } from "react";
import type { MonView, MoveChoice, TurnOptions } from "../../battle/engine";
import { MOVE_CATEGORY_KO } from "../../battle/events";
import { bwSpriteUrl, TYPE_COLOR, typeLabel } from "../../lib/pokemon";
import { playSound, SOUND_CHOOSE } from "../../sound";

/**
 * 기술 4칸(2×2) + 오른쪽 교체 버튼. 교체를 누르면 위로 파티 목록이 열립니다.
 * 기술 칸은 엔진이 이번 턴에 요청한 기술 목록(options.moves)으로 만들고, 누르면 그 목록의 순서를 보냅니다.
 * - PP를 모두 쓰면 [발버둥] 한 칸, 구멍파기 2턴째처럼 이어서 쓰는 턴에는 그 기술 한 칸만 나옵니다.
 * - 교체를 막는 상태(options.trapped)면 교체 버튼을 막습니다.
 * forceSwitch(쓰러져서 다음 포켓몬을 골라야 함)일 때는 파티 목록이 바로 열립니다.
 * 모든 선택에 메뉴 선택음(SOUND_CHOOSE)을 바로 냅니다.
 */
export function MoveMenu({
  me,
  team,
  options,
  locked,
  forceSwitch,
  onMove,
  onSwitch,
}: {
  me: MonView;
  team: MonView[];
  options: TurnOptions;
  locked: boolean;
  forceSwitch: boolean;
  onMove: (index: number) => void;
  onSwitch: (index: number) => void;
}) {
  const [open, setOpen] = useState(false);
  const showParty = !locked && (open || forceSwitch);
  const cantSwitch = locked || forceSwitch || options.trapped;

  return (
    <>
      <div className="bt-moves">
        {[0, 1, 2, 3].map((i) => (
          <MoveButton key={i} move={options.moves[i]} disabled={locked || forceSwitch} onClick={(index) => onMove(index)} />
        ))}
        <button
          type="button"
          className="bt-move switch"
          disabled={cantSwitch}
          title={options.trapped ? "지금은 교체할 수 없습니다" : undefined}
          aria-expanded={showParty}
          onClick={() => {
            playSound(SOUND_CHOOSE);
            setOpen((o) => !o);
          }}
        >
          <b>교체</b>
          <span>{options.trapped && !forceSwitch ? "교체 불가" : "다른 포켓몬"}</span>
        </button>
      </div>
      {showParty && (
        <div className="bt-party-pop" role="dialog" aria-label="교체할 포켓몬">
          {team.map((m, i) => (
            <button
              key={m.name}
              type="button"
              className="bt-pk"
              disabled={m.fainted || m.name === me.name}
              onClick={() => {
                playSound(SOUND_CHOOSE);
                setOpen(false);
                onSwitch(i);
              }}
            >
              <img src={bwSpriteUrl(m.pid)} alt="" />
              <span>
                <b>{m.name}</b>
                <br />
                Lv.{m.level} · {m.hp}/{m.max}
              </span>
            </button>
          ))}
        </div>
      )}
    </>
  );
}

function MoveButton({ move, disabled, onClick }: { move: MoveChoice | undefined; disabled: boolean; onClick: (index: number) => void }) {
  if (!move) {
    return (
      <button type="button" className="bt-move blank" disabled>
        <b>-</b>
      </button>
    );
  }
  return (
    <button
      type="button"
      className="bt-move"
      style={{ background: TYPE_COLOR[move.type] ?? "#666" }}
      disabled={disabled || move.disabled}
      title={move.disabled ? "지금은 쓸 수 없는 기술입니다 (PP 없음, 도발 등)" : undefined}
      onClick={() => {
        playSound(SOUND_CHOOSE);
        onClick(move.index);
      }}
    >
      <b>{move.name}</b>
      <span>
        {typeLabel(move.type)} · {MOVE_CATEGORY_KO[move.category]}
        {move.category !== "Status" && move.power ? ` · 위력 ${move.power}` : ""}
        {move.note ? ` · ${move.note}` : ` · PP ${move.pp}/${move.maxpp}`}
      </span>
    </button>
  );
}
