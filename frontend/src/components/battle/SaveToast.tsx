import { useEffect, useState } from "react";
import { playTime, useGameVersion, VERSION_LABEL, type SaveSlot } from "../../lib/gameSave";
import { bwSpriteUrl } from "../../lib/pokemon";
import "../../styles/battle.css";

/** 알림을 보여 주는 시간(ms) */
const SHOW_MS = 3600;

/**
 * 세이브 파일을 불러온 것처럼 잠깐 알려 주는 알림 (관장·사천왕·N을 눌러 들어왔을 때).
 * 버전, 장소, 배지 수, 플레이 시간, 파티 그림을 보여 줍니다.
 */
export function SaveToast({ save }: { save: SaveSlot }) {
  const version = useGameVersion();
  const [shown, setShown] = useState(true);
  useEffect(() => {
    const t = window.setTimeout(() => setShown(false), SHOW_MS);
    return () => window.clearTimeout(t);
  }, [save.id]);
  if (!shown) return null;
  return (
    <div className="bt-save-toast" role="status">
      <b>세이브 파일을 불러왔습니다</b>
      <span>
        포켓몬스터 {VERSION_LABEL[version]} · {save.location} · 배지 {save.badges}개 · 플레이 {playTime(save.play_minutes)}
      </span>
      <span className="party" aria-label={`파티 ${save.party.length}마리`}>
        {save.party.map((p, i) => (
          <img key={`${p.pid}-${i}`} src={bwSpriteUrl(p.pid)} alt="" />
        ))}
      </span>
    </div>
  );
}
