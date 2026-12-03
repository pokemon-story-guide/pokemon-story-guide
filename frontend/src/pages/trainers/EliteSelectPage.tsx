import { useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { DesignFrame, DesignTopbar } from "../../components/DesignFrame";
import { EliteIntro } from "../../components/EliteIntro";
import { LeaderFlags, type FlagItem, type FlagPerson } from "../../components/LeaderFlags";
import { UnlockTrack } from "../../components/UnlockTrack";
import { TrainersGate, type TrainerGroups } from "../../api/trainers";
import { CHAMPION_ID } from "../../config/trainerGroups";
import { TYPE_COLOR, typeLabel } from "../../lib/pokemon";
import { playSound, SOUND_CHOOSE } from "../../sound";
import { loadSaveFor } from "../../lib/gameSave";
import { useProgress } from "../../lib/progress";
import { clearedElites, readSeen, recordElitePick, useRevealedProgress, writeSeen } from "../../lib/unlock";

/** 챔피언 노간주의 깃발 색 (목업의 노란 깃발 색) */
const CHAMPION_COLOR = "#e8b919";
const ELITE_COUNT = 4;

/**
 * 사천왕 및 챔피언 화면 (목업 leader_select 틀). 왼쪽 구역에 사천왕 4명, 오른쪽 구역에 챔피언 혼자 큰 깃발로 둡니다.
 * - 사천왕을 누르면 리그 무렵의 세이브(묵데이터)를 불러오고 연출 후 상대 파티 화면으로 갑니다.
 * - 누른 사천왕만큼 가운데 진행 바가 차고(4명이면 끝), 몬스터볼이 끝에 닿으면 챔피언이 열립니다 (lib/unlock.ts).
 *   진행 바와 챔피언이 열리는 모습은 상대 파티 화면을 보고 이 화면으로 돌아왔을 때 나옵니다.
 */
export function EliteSelectPage() {
  return (
    <DesignFrame>
      <DesignTopbar backTo="/trainers" backLabel="트레이너 정보" />
      <TrainersGate>{(groups) => <EliteBoard groups={groups} />}</TrainersGate>
    </DesignFrame>
  );
}

function EliteBoard({ groups }: { groups: TrainerGroups }) {
  const navigate = useNavigate();
  // 챔피언 해금은 진행 상태 API에 저장해서 다른 화면에 다녀와도 유지됩니다.
  const { progress, mode } = useProgress();
  const championUnlocked = progress.champion_unlocked;
  const eliteIds = groups.eliteFour.map((t) => t.id);
  const done = new Set(clearedElites());
  const cleared = championUnlocked ? ELITE_COUNT : Math.min(ELITE_COUNT, eliteIds.filter((id) => done.has(id)).length);
  // 진행 바: 지난번에 본 칸에서 지금 칸까지 굴러갑니다 (화면에 들어올 때 한 번)
  const { shown: shownCleared } = useRevealedProgress("elites", cleared, mode !== "loading");
  // 챔피언: 진행 바의 공이 끝에 닿은 뒤에 열립니다. 이미 열린 모습을 본 적이 있으면 처음부터 열려 있습니다.
  const [championShown, setChampionShown] = useState(() => readSeen("champion") === 1);
  const [championOpening, setChampionOpening] = useState(false);
  const [intro, setIntro] = useState<{ id: string; key: number } | null>(null);
  const introSeq = useRef(0);
  const storyIds = groups.nStory.map((t) => t.id);
  const championOpen = championUnlocked && championShown;

  /** 왼쪽 구역: 사천왕 4명 (API 순서) */
  const eliteFlags: FlagItem[] = groups.eliteFour.map((t) => ({
    key: t.id,
    color: TYPE_COLOR[t.type ?? "normal"],
    people: [{ id: t.id, name: t.name }],
    sub: t.type ? typeLabel(t.type) : undefined,
  }));

  /** 오른쪽 구역: 챔피언 혼자 */
  const championFlags: FlagItem[] = groups.champion
    ? [
        {
          key: groups.champion.id,
          color: CHAMPION_COLOR,
          people: [{ id: groups.champion.id, name: groups.champion.name }],
          locked: !championOpen,
          unlocking: championOpening,
          sub: championOpen ? "하나지방 챔피언" : "잠김",
        },
      ]
    : [];

  /** 사천왕·챔피언을 누르면 리그 무렵의 세이브(묵데이터)를 불러옵니다. 사천왕은 누른 것으로 기억합니다. */
  const handlePick = (person: FlagPerson) => {
    playSound(SOUND_CHOOSE);
    loadSaveFor(person.id);
    if (eliteIds.includes(person.id)) recordElitePick(person.id, eliteIds, storyIds);
    introSeq.current += 1;
    setIntro({ id: person.id, key: introSeq.current });
  };

  /** 공이 오른쪽 끝에 닿았을 때: 챔피언이 열렸으면 열리는 효과와 함께 보여 줍니다. */
  const handleArrive = () => {
    if (!championUnlocked || championShown) return;
    setChampionShown(true);
    setChampionOpening(true);
    writeSeen("champion", 1);
  };

  return (
    <>
      <LeaderFlags
        group="elite"
        flags={eliteFlags}
        aside={{
          group: "champion",
          flags: championFlags,
          between: <UnlockTrack progress={shownCleared / ELITE_COUNT} onArrive={handleArrive} label="챔피언까지 진행도" />,
        }}
        onPick={handlePick}
      />
      <div className="flag-footer">
        <span className="flag-note">
          사천왕 4명 · 챔피언 1명 · 고른 사천왕 {shownCleared} / {ELITE_COUNT}
          {championOpen ? "" : " (사천왕 4명을 모두 고르면 챔피언이 열립니다)"}
          {mode === "local" && " · 서버에 저장하지 못해 이 브라우저에만 기억합니다"}
        </span>
      </div>
      {intro !== null && (
        <EliteIntro
          key={intro.key}
          id={intro.id}
          name={groups.byId[intro.id]?.name ?? ""}
          layout={intro.id === CHAMPION_ID ? "champion" : "elite"}
          onDone={() => navigate(`/trainers/detail/${intro.id}`, { state: { saveLoaded: true } })}
        />
      )}
    </>
  );
}
