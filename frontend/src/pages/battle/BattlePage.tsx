import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Navigate, useLocation, useNavigate, useParams } from "react-router-dom";
import { useApi, useApiAll, type RecommendedMoves, type TrainerDetail } from "../../api/client";
import { startBgm, stopBgm, sceneForCategory } from "../../battle/bgm";
import { flashHit, playMoveEffect } from "../../battle/effects";
import { recall, sendOut, trainerExit } from "../../battle/sendout";
import { playHit, preloadSfx } from "../../battle/sfx";
import { BattleEngine, type BattleUnit, type Choice, type MonView, type SideView } from "../../battle/engine";
import { josa, type BattleEvent, type Side } from "../../battle/events";
import { HpBox, hpColor } from "../../components/battle/HpBox";
import { MoveMenu } from "../../components/battle/MoveMenu";
import type { BattleRouteState } from "../../components/battle/PickPokemonModal";
import { DesignFrame, DesignTopbar } from "../../components/DesignFrame";
import { detailPortraitSrc } from "../../config/trainerGroups";
import { StatusView } from "../../components/StatusView";
import { bwAnimatedUrl, bwSpriteUrl, NATIONAL_OFFSET } from "../../lib/pokemon";
import { playSound, SOUND_CHOOSE } from "../../sound";
import "../../styles/battle.css";

/** 내 포켓몬 뒷모습 (블랙·화이트 움직이는 그림) */
const backAnimatedUrl = (id: number) =>
  `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/versions/generation-v/black-white/animated/back/${id + NATIONAL_OFFSET}.gif`;

/** 대사 한 줄을 보여 주는 시간(ms) */
const TEXT_MS = 820;

const sleep = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));

/**
 * 연출이 끝나기를 기다리되 ms가 지나면 그냥 넘어갑니다.
 * 애니메이션이 끝났다는 신호가 오지 않는 드문 경우에도 전투가 멈추지 않게 합니다 (서버 점검 22판 중 1번 멈춤 대비).
 */
const within = <T,>(promise: Promise<T>, ms: number): Promise<T | undefined> => Promise.race([promise, sleep(ms).then(() => undefined)]);

/** 지금 붙어 있는 전투 화면 수 (화면을 떠날 때 BGM을 멈추는 데 씀) */
let mountedBattles = 0;

/**
 * 모의 전투 화면 (/trainers/detail/:trainerId/battle).
 * - 상대 파티: 트레이너 상세 API. 내 포켓몬: 고르기 창에서 넘겨받음.
 * - 기술: 추천 기술 API(#44). 나는 이 상대 기준 추천, 상대는 자기 레벨 기준 추천(위력·자속)을 씁니다.
 * - 계산은 battle/engine.ts(Showdown 엔진), 기술 연출은 battle/effects.ts, 내보내기·돌려보내기는 battle/sendout.ts, 음악은 battle/bgm.ts.
 */
export function BattlePage() {
  const { trainerId } = useParams();
  const location = useLocation();
  const picked = (location.state as BattleRouteState | null)?.team;
  const trainer = useApi<TrainerDetail>(trainerId ? `/trainers/${encodeURIComponent(trainerId)}` : null);

  const movePaths = useMemo(() => {
    if (!picked || trainer.status !== "ok") return [];
    const tid = encodeURIComponent(trainer.data.id);
    return [
      ...picked.map((p) => `/pokemon/${p.pid}/recommended-moves?level=${p.level}&trainer_id=${tid}`),
      ...trainer.data.party.map((p) => `/pokemon/${p.pokemon_id}/recommended-moves?level=${p.level}`),
    ];
  }, [picked, trainer.status, trainer.data]);
  const moves = useApiAll<RecommendedMoves>(movePaths);

  // 전투에 넣을 포켓몬 (같은 응답이면 같은 배열 → 전투가 다시 시작되지 않음)
  const units = useMemo(() => {
    if (!picked || trainer.status !== "ok" || moves.status !== "ok" || moves.data.length !== movePaths.length || movePaths.length === 0) return null;
    const mine: BattleUnit[] = picked.map((p, i) => ({ pid: p.pid, name: p.name, level: p.level, moves: moves.data[i].moves }));
    const foes: BattleUnit[] = trainer.data.party.map((p, i) => ({ pid: p.pokemon_id, name: p.name, level: p.level, moves: moves.data[picked.length + i].moves }));
    return { mine, foes };
  }, [picked, trainer.status, trainer.data, moves.status, moves.data, movePaths.length]);

  // 화면을 떠나면 음악을 멈춥니다.
  // (개발 모드 StrictMode는 화면을 한 번 뗐다 다시 붙이므로, 다음 틱에도 전투 화면이 없을 때만 멈춥니다)
  useEffect(() => {
    mountedBattles += 1;
    preloadSfx();
    return () => {
      mountedBattles -= 1;
      window.setTimeout(() => {
        if (mountedBattles === 0) stopBgm();
      }, 0);
    };
  }, []);

  if (!trainerId) return <Navigate to="/trainers" replace />;
  if (!picked || picked.length === 0) return <Navigate to={`/trainers/detail/${encodeURIComponent(trainerId)}`} replace />;

  const backTo = `/trainers/detail/${encodeURIComponent(trainerId)}`;
  if (trainer.status !== "ok" || !units) {
    const status = trainer.status === "error" || moves.status === "error" ? "error" : "loading";
    return (
      <DesignFrame>
        <DesignTopbar backTo={backTo} backLabel="상대 파티" />
        <div className="status-page">
          <section className="panel">
            <StatusView
              status={status}
              what={trainer.status === "error" ? "트레이너" : "전투 기술(추천 기술 API)"}
              error={trainer.error ?? moves.error}
              onRetry={() => {
                trainer.retry();
                moves.retry();
              }}
            />
          </section>
        </div>
      </DesignFrame>
    );
  }

  return <BattleView trainer={trainer.data} mine={units.mine} foes={units.foes} backTo={backTo} />;
}

interface Shown {
  view: Record<Side, SideView>;
  /** 화면에 나와 있는 포켓몬 (교체 연출 중에는 엔진보다 늦게 바뀜) */
  active: Record<Side, number>;
  /** 연출 중 보여 줄 HP (key: side+idx) */
  hp: Record<string, number>;
  fainted: Record<Side, Set<number>>;
  hidden: Record<Side, boolean>;
  /** 시작 때 상대 단상에 서 있는 트레이너 그림 (첫 내보내기 때 퇴장) */
  trainer: boolean;
  /** 시작 때 보여 주는 파티 볼 줄 (각자 첫 내보내기 때 사라짐) */
  lineup: Record<Side, boolean>;
  message: string;
  log: { text: string; turn?: boolean }[];
  busy: boolean;
}

function BattleView({ trainer, mine, foes, backTo }: { trainer: TrainerDetail; mine: BattleUnit[]; foes: BattleUnit[]; backTo: string }) {
  const navigate = useNavigate();
  const scene = sceneForCategory(trainer.category);
  const [round, setRound] = useState(0);
  const engine = useMemo(() => new BattleEngine(mine, foes, trainer), [mine, foes, trainer, round]);
  const [shown, setShown] = useState<Shown>(() => initial(engine));
  const [intro, setIntro] = useState(true);
  const gen = useRef(0);
  const stage = useRef<HTMLDivElement>(null);
  const sprite = { p: useRef<HTMLImageElement>(null), e: useRef<HTMLImageElement>(null) };
  const pad = { p: useRef<HTMLSpanElement>(null), e: useRef<HTMLSpanElement>(null) };
  const trainerImg = useRef<HTMLImageElement>(null);
  const [trainerFailed, setTrainerFailed] = useState(false);
  const logEnd = useRef<HTMLDivElement>(null);

  /** 이벤트를 차례로 보여 줍니다. 새 전투가 시작되면(gen이 바뀌면) 멈춥니다. */
  const play = useCallback(
    async (events: BattleEvent[]) => {
      const my = ++gen.current;
      const alive = () => my === gen.current;
      setShown((s) => ({ ...s, busy: true }));
      for (const ev of events) {
        if (!alive()) return;
        if (ev.type === "text") {
          setShown((s) => ({ ...s, message: ev.text, log: [...s.log, { text: ev.text }] }));
          await sleep(TEXT_MS);
        } else if (ev.type === "turn") {
          setShown((s) => ({ ...s, log: [...s.log, { text: `— ${ev.n}턴 —`, turn: true }] }));
        } else if (ev.type === "recall") {
          const img = sprite[ev.side].current;
          const done = stage.current && img ? await within(recall(stage.current, img, ev.side), 3000) : undefined;
          setShown((s) => ({ ...s, hidden: { ...s.hidden, [ev.side]: true } }));
          await sleep(40);
          done?.();
          await sleep(150);
        } else if (ev.type === "switch") {
          // 상대의 첫 내보내기: 서 있던 트레이너가 먼저 옆으로 빠집니다.
          if (ev.side === "e" && trainerImg.current) {
            setShown((s) => ({ ...s, lineup: { ...s.lineup, e: false } }));
            await within(trainerExit(trainerImg.current), 1500);
            setShown((s) => ({ ...s, trainer: false }));
          }
          setShown((s) => ({
            ...s,
            lineup: { ...s.lineup, [ev.side]: false },
            active: { ...s.active, [ev.side]: ev.idx },
            hidden: { ...s.hidden, [ev.side]: true },
          }));
          await sleep(40); // 새 포켓몬 그림이 붙을 때까지
          const img = sprite[ev.side].current;
          const padEl = pad[ev.side].current;
          const done = alive() && stage.current && img && padEl ? await within(sendOut(stage.current, img, padEl, ev.side), 3500) : undefined;
          setShown((s) => ({ ...s, hidden: { ...s.hidden, [ev.side]: false } }));
          await sleep(40);
          done?.();
          await sleep(200);
        } else if (ev.type === "move") {
          const atk = sprite[ev.side].current;
          const def = sprite[ev.side === "p" ? "e" : "p"].current;
          if (stage.current && atk && def) await within(playMoveEffect(stage.current, atk, def, ev.moveType, ev.category, ev.selfTarget), 4000);
        } else if (ev.type === "hp") {
          const target = sprite[ev.side].current;
          if (ev.damage && target) void flashHit(target);
          if (ev.hit) playHit(ev.hit);
          setShown((s) => ({ ...s, hp: { ...s.hp, [ev.side + ev.idx]: ev.hp } }));
          await sleep(620);
        } else if (ev.type === "faint") {
          setShown((s) => {
            const fainted = { ...s.fainted, [ev.side]: new Set(s.fainted[ev.side]).add(ev.idx) };
            return { ...s, fainted };
          });
          await sleep(500);
        } else if (ev.type === "status") {
          setShown((s) => ({ ...s, view: engine.view() }));
        } else if (ev.type === "end") {
          if (ev.won) startBgm("victory");
          else stopBgm(1.2);
        }
      }
      if (!alive()) return;
      const view = engine.view();
      const me = view.p.team[view.p.active];
      setShown((s) => ({
        ...s,
        view,
        hp: {},
        busy: false,
        message: engine.over ? s.message : engine.needSwitch ? "다음 포켓몬을 골라 주세요." : `${josa(me?.name ?? "", "은", "는")} 무엇을 할까?`,
      }));
    },
    // sprite 객체는 렌더마다 새로 만들지만 안의 ref는 같아서 engine만 기준으로 둡니다.
    [engine],
  );

  // 시작 연출(검은 띠) 후 첫 내보내기
  useEffect(() => {
    setShown(initial(engine));
    setIntro(true);
    const timer = window.setTimeout(() => {
      setIntro(false);
      void play(engine.start());
    }, 1000);
    return () => {
      window.clearTimeout(timer);
      gen.current += 1;
    };
  }, [engine, play]);

  useEffect(() => {
    logEnd.current?.scrollIntoView({ block: "end" });
  }, [shown.log.length]);

  const choose = (choice: Choice) => {
    if (shown.busy || engine.over) return;
    try {
      void play(engine.act(choice));
    } catch (e) {
      setShown((s) => ({ ...s, message: `오류: ${(e as Error).message}` }));
    }
  };

  const again = () => {
    playSound(SOUND_CHOOSE);
    startBgm(scene);
    setRound((r) => r + 1);
  };

  const { view } = shown;
  const monOf = (side: Side): MonView | undefined => view[side].team[shown.active[side]];
  const me = monOf("p");
  const foe = monOf("e");
  const hpOf = (side: Side) => shown.hp[side + shown.active[side]] ?? monOf(side)?.hp ?? 0;
  const turn = shown.log.filter((l) => l.turn).length;

  return (
    <DesignFrame>
      <DesignTopbar backTo={backTo} backLabel={trainer.name} />
      <div className="bt-wrap">
        <div className="bt-left">
          <div className="bt-stage" ref={stage}>
            <span className="bt-pad e" ref={pad.e} />
            <span className="bt-pad p" ref={pad.p} />
            {shown.trainer && !trainerFailed && (
              <img ref={trainerImg} className="bt-trainer" src={detailPortraitSrc(trainer.id)} alt={trainer.name} onError={() => setTrainerFailed(true)} />
            )}
            {(["e", "p"] as const).map(
              (side) =>
                shown.lineup[side] && (
                  <div key={side} className={`bt-lineup ${side}`} aria-hidden="true">
                    {Array.from({ length: 6 }, (_, i) => (
                      <span key={i} className={i < view[side].team.length ? "" : "x"} />
                    ))}
                  </div>
                ),
            )}
            {foe && shown.active.e >= 0 && (
              <img
                ref={sprite.e}
                className={`bt-mon e ${shown.hidden.e ? "out" : ""} ${shown.fainted.e.has(shown.active.e) ? "faint" : ""}`}
                src={bwAnimatedUrl(foe.pid)}
                alt={foe.name}
              />
            )}
            {me && shown.active.p >= 0 && (
              <img
                ref={sprite.p}
                className={`bt-mon p ${shown.hidden.p ? "out" : ""} ${shown.fainted.p.has(shown.active.p) ? "faint" : ""}`}
                src={backAnimatedUrl(me.pid)}
                alt={me.name}
              />
            )}
            {foe && shown.active.e >= 0 && !shown.hidden.e && <HpBox side="e" mon={foe} hp={hpOf("e")} team={view.e.team.length} fainted={shown.fainted.e} />}
            {me && shown.active.p >= 0 && !shown.hidden.p && <HpBox side="p" mon={me} hp={hpOf("p")} team={view.p.team.length} fainted={shown.fainted.p} />}
            {intro && (
              <div className="bt-intro" aria-hidden="true">
                <i />
              </div>
            )}
          </div>

          <div className="bt-cmd">
            <div className="bt-msg" aria-live="polite">
              {shown.message}
            </div>
            {engine.over && !shown.busy ? (
              <div className="bt-end">
                <button type="button" className="again" onClick={again}>
                  다시 대결
                </button>
                <button
                  type="button"
                  className="leave"
                  onClick={() => {
                    playSound(SOUND_CHOOSE);
                    navigate(backTo);
                  }}
                >
                  상대 파티로 돌아가기
                </button>
              </div>
            ) : (
              me && (
                <MoveMenu
                  me={view.p.team[view.p.active] ?? me}
                  team={view.p.team}
                  options={engine.options()}
                  locked={shown.busy || intro}
                  forceSwitch={!shown.busy && engine.needSwitch}
                  onMove={(index) => choose({ kind: "move", index })}
                  onSwitch={(index) => choose({ kind: "switch", index })}
                />
              )
            )}
          </div>
        </div>

        <div className="bt-right">
          <section className="panel bt-party">
            <div className="ph">
              파티
              <span className="sub">
                {trainer.name} {view.e.team.length} · 나 {view.p.team.length}
              </span>
            </div>
            <div className="pb">
              {view.e.team.map((m, i) => (
                <PartyRow key={`e${i}`} mon={m} hp={shown.hp[`e${i}`] ?? m.hp} fainted={shown.fainted.e.has(i)} />
              ))}
              <div className="bt-prow sep">나</div>
              {view.p.team.map((m, i) => (
                <PartyRow key={`p${i}`} mon={m} hp={shown.hp[`p${i}`] ?? m.hp} fainted={shown.fainted.p.has(i)} />
              ))}
            </div>
          </section>
          <section className="panel bt-log" style={{ flex: 1 }}>
            <div className="ph">
              배틀 기록<span className="sub">{turn > 0 ? `${turn}턴` : "시작"}</span>
            </div>
            <div className="pb">
              {shown.log.map((l, i) => (
                <div key={i} className={l.turn ? "t" : undefined}>
                  {l.text}
                </div>
              ))}
              <div ref={logEnd} />
            </div>
          </section>
        </div>
      </div>
    </DesignFrame>
  );
}

function PartyRow({ mon, hp, fainted }: { mon: MonView; hp: number; fainted: boolean }) {
  const ratio = Math.max(0, hp) / mon.max;
  return (
    <div className={fainted ? "bt-prow f" : "bt-prow"}>
      <img src={bwSpriteUrl(mon.pid)} alt="" />
      <span>
        {mon.name} <small>Lv.{mon.level}</small>
      </span>
      <div className="bt-mini">
        <div style={{ width: `${ratio * 100}%`, backgroundColor: hpColor(ratio) }} />
      </div>
    </div>
  );
}

function initial(engine: BattleEngine): Shown {
  return {
    view: engine.view(),
    active: { p: -1, e: -1 },
    hp: {},
    fainted: { p: new Set(), e: new Set() },
    hidden: { p: true, e: true },
    trainer: true,
    lineup: { p: true, e: true },
    message: "",
    log: [],
    busy: true,
  };
}
