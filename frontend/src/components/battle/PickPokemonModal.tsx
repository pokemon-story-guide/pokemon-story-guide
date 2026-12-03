import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useApi, type PokemonCard, type TrainerDetail } from "../../api/client";
import { expectBattleScreen, preloadBgm, sceneForCategory, startBgm } from "../../battle/bgm";
import { playTime, useCurrentSave, useGameVersion, VERSION_LABEL } from "../../lib/gameSave";
import { bwSpriteUrl, matchesQuery } from "../../lib/pokemon";
import { useStoryRecommendations } from "../../lib/storyRecommendations";
import { playSound, SOUND_CHOOSE } from "../../sound";

/** 고르기 창 안에서 포켓몬·탭을 누를 때 효과음 크기 (기본 0.3보다 작게, 여러 번 눌러도 거슬리지 않게) */
const PICK_VOLUME = 0.08;
import { StatusView } from "../StatusView";
import "../../styles/battle.css";

/** 전투 화면으로 넘기는 내 포켓몬 (라우터 state) */
export interface PickedPokemon {
  pid: number;
  name: string;
  level: number;
}

export interface BattleRouteState {
  team: PickedPokemon[];
}

/** 최대 파티 수 */
const MAX_TEAM = 6;
/** 처음에 미리 골라 두는 추천 포켓몬 수 */
const DEFAULT_PICK = 3;
/** 추천 탭에 보여 줄 수 */
const REC_LIMIT = 18;

/** 전투 화면 코드를 미리 받아 둡니다 (배틀 시작을 눌렀을 때 바로 넘어가도록). */
export const preloadBattlePage = () => import("../../pages/battle/BattlePage");

/**
 * 대결하기 → 데려갈 포켓몬 고르기.
 * - 추천 탭: 상대 파티 화면의 추천 포켓몬과 같은 순서(스토리 순서 → 추천 점수, lib/storyRecommendations.ts)의 상위 포켓몬.
 *   그 상대 전에는 못 구하는 포켓몬은 뒤로 가고 "배지 6개 후" 같은 표시가 붙습니다. 세이브가 없으면 처음에 3마리를 골라 둡니다.
 * - 검색: 포켓몬 목록 API에서 이름·초성으로 찾아 추가합니다.
 * - 내 포켓몬 탭: 불러온 세이브 파일(묵데이터, lib/gameSave.ts)의 파티. 처음에는 이 파티를 세이브 레벨 그대로 골라 둡니다.
 *   (실제 세이브 파일·보유 포켓몬 API가 생기면 이 자리만 바꿉니다)
 * - 추천·검색으로 더 고른 포켓몬은 상대 파티 화면의 추천 레벨(에이스 + 3)로 맞춥니다.
 * 배틀 시작을 누르면 그 자리에서 효과음과 배틀 BGM을 바로 시작하고 전투 화면으로 갑니다.
 */
export function PickPokemonModal({ trainer, level, onClose }: { trainer: TrainerDetail; level: number; onClose: () => void }) {
  const navigate = useNavigate();
  const scene = sceneForCategory(trainer.category);
  const recs = useStoryRecommendations(trainer.id, level);
  const list = useApi<PokemonCard[]>("/pokemon");
  const save = useCurrentSave();
  const version = useGameVersion();
  const [tab, setTab] = useState<"rec" | "mine">(save ? "mine" : "rec");
  const [query, setQuery] = useState("");
  const [team, setTeam] = useState<PickedPokemon[] | null>(null);

  useEffect(() => {
    void preloadBattlePage();
    preloadBgm(scene);
    preloadBgm("victory");
  }, [scene]);

  const nameOf = (pid: number) => (list.status === "ok" ? list.data.find((p) => p.id === pid)?.name ?? "" : "");
  // 처음 골라 둘 포켓몬 (한 번만): 세이브가 있으면 내 파티, 없으면 추천 상위 3마리
  useEffect(() => {
    if (team !== null) return;
    if (save && list.status === "ok") {
      setTeam(save.party.map((p) => ({ pid: p.pid, name: list.data.find((x) => x.id === p.pid)?.name ?? "", level: p.level })));
    } else if (!save && recs.ranked) {
      setTeam(recs.ranked.slice(0, DEFAULT_PICK).map((p) => ({ pid: p.id, name: p.name, level })));
    }
  }, [save, list.status, list.data, recs.ranked, team, level]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const picked = team ?? [];
  const has = (pid: number) => picked.some((p) => p.pid === pid);
  /** lv를 주지 않으면 추천 레벨로 넣습니다 (내 포켓몬은 세이브 레벨). */
  const toggle = (pid: number, name: string, lv: number = level) => {
    playSound(SOUND_CHOOSE, PICK_VOLUME);
    setTeam((cur) => {
      const now = cur ?? [];
      if (now.some((p) => p.pid === pid)) return now.filter((p) => p.pid !== pid);
      if (now.length >= MAX_TEAM) return now;
      return [...now, { pid, name, level: lv }];
    });
  };

  const found = useMemo(() => {
    if (!query.trim() || list.status !== "ok") return [];
    return list.data.filter((p) => matchesQuery(p.name, query.trim())).slice(0, REC_LIMIT);
  }, [query, list.status, list.data]);

  const start = () => {
    if (picked.length === 0) return;
    playSound(SOUND_CHOOSE);
    startBgm(scene); // 대결하기 때 이미 나오고 있으면 그대로 이어짐
    expectBattleScreen(); // 전투 화면이 열리는 동안 BGM을 끄지 않도록
    const state: BattleRouteState = { team: picked };
    navigate(`/trainers/detail/${encodeURIComponent(trainer.id)}/battle`, { state });
  };

  return (
    <div className="bt-modal-bg" onClick={onClose}>
      <section className="panel bt-modal" role="dialog" aria-label={`${trainer.name}에게 데려갈 포켓몬`} onClick={(e) => e.stopPropagation()}>
        <div className="ph">
          {trainer.name}에게 데려갈 포켓몬<span className="sub">최대 {MAX_TEAM}마리 · 내 포켓몬은 세이브 레벨, 추천·검색은 추천 레벨 Lv.{level}</span>
        </div>
        <div className="pb">
          <div className="bt-slots">
            {Array.from({ length: MAX_TEAM }, (_, i) => {
              const p = picked[i];
              if (!p) return <div key={`e${i}`} className="bt-slot empty">+ 비어 있음</div>;
              return (
                <button key={p.pid} type="button" className="bt-slot" onClick={() => toggle(p.pid, p.name, p.level)} title="눌러서 빼기">
                  <span className="x">✕</span>
                  <img src={bwSpriteUrl(p.pid)} alt="" />
                  <span>{p.name}</span>
                  <span className="lvl">Lv.{p.level}</span>
                </button>
              );
            })}
          </div>

          <div className="bt-tabs">
            <button type="button" className={tab === "rec" ? "bt-tab on" : "bt-tab"} onClick={() => { playSound(SOUND_CHOOSE, PICK_VOLUME); setTab("rec"); }}>
              {trainer.name} 상대 추천
            </button>
            <button type="button" className={tab === "mine" ? "bt-tab on" : "bt-tab"} onClick={() => { playSound(SOUND_CHOOSE, PICK_VOLUME); setTab("mine"); }}>
              내 포켓몬
            </button>
            {tab === "rec" && (
              <input className="bt-search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="🔍 이름·초성으로 다른 포켓몬 찾기" aria-label="포켓몬 찾기" />
            )}
          </div>

          {tab === "mine" ? (
            !save ? (
              <div className="bt-wait">불러온 세이브 파일이 없습니다. 관장을 고르면 그 시점의 세이브를 불러옵니다.</div>
            ) : (
              <div className="bt-mine">
                <p className="bt-save-line">
                  세이브: 포켓몬스터 {VERSION_LABEL[version]} · {save.location} · 배지 {save.badges}개 · 플레이 {playTime(save.play_minutes)} · 파티 {save.party.length}마리
                </p>
                <div className="bt-cands">
                  {save.party.map((p) => (
                    <button key={p.pid} type="button" className={has(p.pid) ? "bt-cand on" : "bt-cand"} onClick={() => toggle(p.pid, nameOf(p.pid), p.level)}>
                      {has(p.pid) && <span className="check">✓</span>}
                      <img src={bwSpriteUrl(p.pid)} alt="" />
                      <span>{nameOf(p.pid)}</span>
                      <span className="score mine">Lv.{p.level}</span>
                    </button>
                  ))}
                </div>
              </div>
            )
          ) : query.trim() ? (
            <div className="bt-cands">
              {found.length === 0 && <p className="empty" style={{ gridColumn: "1 / -1" }}>찾는 포켓몬이 없습니다.</p>}
              {found.map((p) => {
                const story = recs.info?.(p.id);
                return (
                  <button
                    key={p.id}
                    type="button"
                    className={`bt-cand ${story && !story.available ? "later" : ""} ${has(p.id) ? "on" : ""}`}
                    onClick={() => toggle(p.id, p.name)}
                    title={story ? `${p.name} · ${story.note}` : p.name}
                  >
                    {has(p.id) && <span className="check">✓</span>}
                    {story?.tag && <span className="when">{story.tag}</span>}
                    <img src={bwSpriteUrl(p.id)} alt="" />
                    <span>{p.name}</span>
                  </button>
                );
              })}
            </div>
          ) : recs.status !== "ok" || !recs.ranked ? (
            <StatusView status={recs.status} what="추천 포켓몬" error={recs.error} onRetry={recs.retry} />
          ) : (
            <div className="bt-cands">
              {recs.ranked.slice(0, REC_LIMIT).map((p, i) => (
                <button
                  key={p.id}
                  type="button"
                  className={`bt-cand ${p.rec.rating} ${p.story.available ? "" : "later"} ${has(p.id) ? "on" : ""}`}
                  onClick={() => toggle(p.id, p.name)}
                  title={[`${p.name} · ${p.story.note}`, ...p.rec.reasons.map((r) => `+ ${r}`), ...p.rec.warnings.map((w) => `! ${w}`)].join("\n")}
                >
                  <span className="rank">{i + 1}</span>
                  {has(p.id) && <span className="check">✓</span>}
                  {p.story.tag && <span className="when">{p.story.tag}</span>}
                  <img src={bwSpriteUrl(p.id)} alt="" />
                  <span>{p.name}</span>
                  <span className="score">
                    {p.rec.rating_label} {p.rec.score}
                  </span>
                </button>
              ))}
            </div>
          )}

          <div className="bt-foot">
            <span className="note">{picked.length}마리 선택 · 기술은 레벨업으로 배우는 기술 중 추천 기술(최대 4개)</span>
            <button type="button" className="bt-cancel" onClick={() => { playSound(SOUND_CHOOSE, PICK_VOLUME); onClose(); }}>
              취소
            </button>
            <button type="button" className="bt-fight" disabled={picked.length === 0} onClick={start}>
              <span className="bt-ball" aria-hidden="true" />
              배틀 시작
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
