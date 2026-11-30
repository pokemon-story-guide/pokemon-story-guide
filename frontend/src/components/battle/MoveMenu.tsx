import { useState } from "react";
import type { MonView } from "../../battle/engine";
import { MOVE_CATEGORY_KO } from "../../battle/events";
import { bwSpriteUrl, TYPE_COLOR, typeLabel } from "../../lib/pokemon";
import { playSound, SOUND_CHOOSE } from "../../sound";

/**
 * 기술 4칸(2×2) + 오른쪽 교체 버튼. 교체를 누르면 위로 파티 목록이 열립니다.
 * forceSwitch(쓰러져서 다음 포켓몬을 골라야 함)일 때는 파티 목록이 바로 열립니다.
 * 모든 선택에 메뉴 선택음(SOUND_CHOOSE)을 바로 냅니다.
 */
export function MoveMenu({
  me,
  team,
  locked,
  forceSwitch,
  onMove,
  onSwitch,
}: {
  me: MonView;
  team: MonView[];
  locked: boolean;
  forceSwitch: boolean;
  onMove: (index: number) => void;
  onSwitch: (index: number) => void;
}) {
  const [open, setOpen] = useState(false);
  const showParty = !locked && (open || forceSwitch);

  return (
    <>
      <div className="bt-moves">
        {[0, 1, 2, 3].map((i) => (
          <MoveButton key={i} move={me.moves[i]} disabled={locked || forceSwitch} onClick={() => onMove(i)} />
        ))}
        <button
          type="button"
          className="bt-move switch"
          disabled={locked || forceSwitch}
          aria-expanded={showParty}
          onClick={() => {
            playSound(SOUND_CHOOSE);
            setOpen((o) => !o);
          }}
        >
          <b>교체</b>
          <span>다른 포켓몬</span>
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

function MoveButton({ move, disabled, onClick }: { move: MonView["moves"][number] | undefined; disabled: boolean; onClick: () => void }) {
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
      disabled={disabled || move.pp === 0 || move.disabled}
      title={move.disabled ? "지금은 쓸 수 없는 기술입니다 (도발 등)" : undefined}
      onClick={() => {
        playSound(SOUND_CHOOSE);
        onClick();
      }}
    >
      <b>{move.name}</b>
      <span>
        {typeLabel(move.type)} · {MOVE_CATEGORY_KO[move.category]}
        {move.category !== "Status" && move.power ? ` · 위력 ${move.power}` : ""} · PP {move.pp}/{move.maxpp}
      </span>
    </button>
  );
}
