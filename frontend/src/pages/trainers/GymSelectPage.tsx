import { useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { DesignFrame, DesignTopbar } from "../../components/DesignFrame";
import { EliteIntro } from "../../components/EliteIntro";
import { LeaderFlags, type FlagItem, type FlagPerson } from "../../components/LeaderFlags";
import { TrainersGate, type TrainerGroups } from "../../api/trainers";
import { GYM_CITIES } from "../../config/trainerGroups";
import { TYPE_COLOR } from "../../lib/pokemon";
import { playSound, SOUND_CHOOSE } from "../../sound";
import { loadSaveFor } from "../../lib/gameSave";
import { firstGymLeaderFor, starterOf } from "../../config/storyProgress";
import { useProgress } from "../../lib/progress";
import { recordGymPick, useRevealedProgress } from "../../lib/unlock";

/** 1번 시티(갈색)와 8번 시티(남색)는 목업대로 고정 색을 씁니다. 나머지는 관장 타입 색입니다. */
const CITY_COLOR_OVERRIDE: Record<number, string> = { 0: "#8a5a3b", 7: "#2b3a7a" };

/**
 * 관장 선택 화면 (목업 leader_select). 깃발 8개.
 * - 1번 체육관은 콘·덴트·팟 셋이 모두 보이고, 누구를 누르든 세이브 묵데이터의 시작 포켓몬에 맞는 관장(뚜꾸리 → 콘)의
 *   연출과 정보가 나옵니다. 8번은 고른 버전의 관장만 보입니다.
 * - 열린 깃발만 인물이 보이고, 잠긴 깃발은 그림자로 보입니다.
 * - 인물을 누르면 그 관장을 만날 무렵의 세이브(묵데이터)를 불러오고 다음 관장이 열립니다(lib/unlock.ts).
 *   열리는 모습은 상대 파티 화면을 보고 이 화면으로 돌아왔을 때 나옵니다.
 */
export function GymSelectPage() {
  const navigate = useNavigate();
  // 열린 체육관 수는 진행 상태 API에 저장해서 다른 화면에 다녀와도 유지됩니다 (처음에는 1번 체육관만).
  const { progress, mode } = useProgress();
  const { shown: unlocked, from } = useRevealedProgress("gym", Math.min(progress.gym_unlocked, GYM_CITIES.length), mode !== "loading");
  const [intro, setIntro] = useState<{ id: string; key: number } | null>(null);
  const introSeq = useRef(0);

  /** 체육관 번호(badge_order)로 관장을 묶습니다. */
  const flagsOf = (groups: TrainerGroups): FlagItem[] =>
    GYM_CITIES.map((city, index) => {
      const leaders = groups.gymAll(index + 1);
      return {
        key: city.id,
        color: CITY_COLOR_OVERRIDE[index] ?? TYPE_COLOR[leaders[0]?.type ?? "normal"],
        people: leaders.map((t) => ({ id: t.id, name: t.name })),
        locked: index >= unlocked,
        unlocking: from !== null && index >= from && index < unlocked,
        sub: city.name,
      };
    });

  /** 관장을 누르면 그 관장을 만날 무렵의 세이브(묵데이터)를 불러오고 다음 관장을 엽니다 (알림 없이, 돌아왔을 때 보임). */
  const handlePick = (person: FlagPerson, groups: TrainerGroups) => {
    playSound(SOUND_CHOOSE);
    const save = loadSaveFor(person.id);
    const badge = groups.byId[person.id]?.badge_order;
    // 1번 체육관: 세이브 묵데이터의 시작 포켓몬(뚜꾸리)을 읽어 실제로 상대하는 관장(콘)을 보여 줍니다
    const id = badge === 1 ? firstGymLeaderFor(starterOf(save.party.map((p) => p.pid))) : person.id;
    if (badge) recordGymPick(badge, groups.nStory.map((t) => t.id));
    introSeq.current += 1;
    setIntro({ id, key: introSeq.current });
  };

  return (
    <DesignFrame>
      <DesignTopbar backTo="/trainers" backLabel="트레이너 정보" />
      <TrainersGate>
        {(groups) => (
          <>
            <LeaderFlags group="gym" flags={flagsOf(groups)} onPick={(person) => handlePick(person, groups)} />
            <div className="flag-footer">
              <span className="flag-note">
                관장 8명 · 열린 체육관 {unlocked} / {GYM_CITIES.length} · 관장을 고르면 그 시점의 세이브를 불러오고 다음 관장이 열립니다
                {mode === "local" && " · 서버에 저장하지 못해 이 브라우저에만 기억합니다"}
              </span>
            </div>
            {intro !== null && (
              <EliteIntro
                key={intro.key}
                id={intro.id}
                name={groups.byId[intro.id]?.name ?? ""}
                onDone={() => navigate(`/trainers/detail/${intro.id}`, { state: { saveLoaded: true } })}
              />
            )}
          </>
        )}
      </TrainersGate>
    </DesignFrame>
  );
}
