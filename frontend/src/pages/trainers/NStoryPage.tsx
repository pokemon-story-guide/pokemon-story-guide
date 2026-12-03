import { Fragment } from "react";
import { useNavigate } from "react-router-dom";
import type { TrainerSummary } from "../../api/client";
import { TrainersGate } from "../../api/trainers";
import { DesignFrame, DesignTopbar } from "../../components/DesignFrame";
import { playSound, SOUND_CHOOSE } from "../../sound";
import { loadSaveFor } from "../../lib/gameSave";
import { useProgress } from "../../lib/progress";
import { openNStories, useRevealedProgress } from "../../lib/unlock";
import nUrl from "../../data/plasma/plasma-n.png";


/** "N (칠보시티)" → "칠보시티" */
function placeOf(name: string): string {
  const m = name.match(/\((.+)\)/);
  return m ? m[1] : name;
}

/**
 * N 스토리 목록 (스토리 순서, 진행에 맞춰 차례로 풀림).
 * - N 목록·순서·이름은 트레이너 API(플라스마단 중 게치스를 뺀 순서)를 따릅니다.
 * - 열린 스토리만 N이 보이고, 잠긴 스토리는 그림자로 보입니다.
 * - 세이브 묵데이터의 진행(관장을 고를 때 열리는 관장, 사천왕 4명을 고를 때 열리는 챔피언)에 맞춰 열립니다 (lib/unlock.ts).
 *   넝쿨마을은 처음부터, 칠보시티는 2번째 관장이 열렸을 때, 뇌문시티는 4번째, 전기돌동굴은 6번째, N의 성은 챔피언이 열렸을 때.
 * - 새로 열린 스토리는 이 화면에 들어왔을 때 노란 화살표가 켜지며 그림자가 N으로 바뀝니다.
 * - 열린 N을 누르면 그 스토리의 상대 파티 화면으로 갑니다. (N 연출은 플라스마단 화면에서 N을 고를 때 나옵니다)
 * 블랙·화이트 전용 N의 성은 고른 버전(CURRENT_VERSION)의 것만 보입니다. 지금은 버전 선택 전이라 둘 다 보입니다.
 */
export function NStoryPage() {
  return (
    <DesignFrame>
      <DesignTopbar backTo="/trainers/plasma" backLabel="플라스마단" />
      <TrainersGate>{(groups) => <NStoryBoard stories={groups.nStory} />}</TrainersGate>
    </DesignFrame>
  );
}

function NStoryBoard({ stories }: { stories: TrainerSummary[] }) {
  const navigate = useNavigate();
  // 열린 스토리 수는 진행 상태 API의 관장·챔피언 진행에서 정합니다 (처음에는 1번째만 열림).
  const { progress, mode } = useProgress();
  const total = stories.length;
  const open = Math.min(openNStories(stories.map((t) => t.id), progress.gym_unlocked, progress.champion_unlocked), total);
  const { shown: unlocked, from } = useRevealedProgress("nstory", open, mode !== "loading");
  /** 지난 스토리 수 (열린 것 중 마지막 칸 앞까지) */
  const cleared = Math.max(0, unlocked - 1);

  const handlePick = (id: string, index: number) => {
    if (index >= unlocked) return;
    playSound(SOUND_CHOOSE);
    loadSaveFor(id); // 그 N 스토리 무렵의 세이브(묵데이터)
    navigate(`/trainers/detail/${id}`, { state: { saveLoaded: true } });
  };



  return (
    <>
      <div className="nstory-page">
        <section className="panel nstory-panel">
          <div className="ph">
            N 스토리<span className="sub">관장을 고르며 스토리가 진행되면 다음 만남이 열립니다</span>
          </div>
          <div className="nstory-row">
            {stories.map((t, index) => {
              const locked = index >= unlocked;
              const done = index < cleared;
              const classes = ["nstep"];
              if (locked) classes.push("locked");
              else if (done) classes.push("done");
              else classes.push("now");
              if (!locked && from !== null && index >= from) classes.push("unlocking");
              return (
                <Fragment key={t.id}>
                  {index > 0 && (
                    <span className={index <= cleared ? "narrow on" : "narrow"} aria-hidden="true">
                      <i />
                    </span>
                  )}
                  <button
                    type="button"
                    className={classes.join(" ")}
                    onClick={() => handlePick(t.id, index)}
                    aria-disabled={locked}
                    aria-label={locked ? `스토리 ${index + 1} (잠김)` : `스토리 ${index + 1}: ${t.name}`}
                  >
                    <span className="no">STORY {index + 1}</span>
                    <span className="face">
                      <img src={nUrl} alt="" />
                    </span>
                    <span className="place">{placeOf(t.name)}</span>
                  </button>
                </Fragment>
              );
            })}
          </div>
        </section>
      </div>
      <div className="flag-footer">
        <span className="flag-note">
          N 스토리 {total}개 · 열린 스토리 {unlocked} / {total}
          {mode === "local" && " · 서버에 저장하지 못해 이 브라우저에만 기억합니다"}
        </span>
      </div>
    </>
  );
}
