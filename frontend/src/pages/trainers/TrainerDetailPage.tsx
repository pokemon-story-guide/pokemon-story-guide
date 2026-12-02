import { useEffect, useState } from "react";
import { Link, Navigate, useLocation, useParams } from "react-router-dom";
import { DesignFrame, DesignTopbar } from "../../components/DesignFrame";
import { useApi, useApiAll, type PokemonCard, type Recommendation, type TrainerCategory, type TrainerDetail } from "../../api/client";
import { StatusView } from "../../components/StatusView";
import { PickPokemonModal } from "../../components/battle/PickPokemonModal";
import { SaveToast } from "../../components/battle/SaveToast";
import { EliteIntro } from "../../components/EliteIntro";
import { playEncounter } from "../../battle/sfx";
import { loadSaveFor, useCurrentSave } from "../../lib/gameSave";
import { detailPortraitSrc, GYM_CITIES, trainerBustSrc } from "../../config/trainerGroups";
import { playSound, SOUND_CHOOSE } from "../../sound";
import { bwSpriteUrl, defenseMatchup, multLabel, typeLabel } from "../../lib/pokemon";
import { useStoryAvailability } from "../../lib/storyAvailability";

const ROLE_LABEL: Record<TrainerCategory, string> = {
  "gym-leader": "관장",
  "elite-four": "사천왕",
  champion: "챔피언",
  plasma: "플라스마단",
};

/** 목록 화면 경로 (뒤로 가기 대상) */
function parentPath(trainer: TrainerDetail): string {
  if (trainer.category === "gym-leader") return "/trainers/gym";
  if (trainer.category === "elite-four" || trainer.category === "champion") return "/trainers/elite";
  if (trainer.id.startsWith("n-")) return "/trainers/plasma/n";
  return "/trainers/plasma";
}

/**
 * 상대 파티 화면 (목업 leader_party 구성). 관장·사천왕·챔피언·플라스마단 공통입니다.
 * - 왼쪽: 인물 정보 / 가운데: 파티 6칸 (상성 버튼으로 기준 포켓몬을 고릅니다) / 오른쪽: 상성 정보, 추천 레벨·추천 포켓몬
 * - 인물 정보와 파티(포켓몬 이름·타입·레벨)는 트레이너 상세 API(GET /api/trainers/{id})에서 받습니다.
 * - 상성은 받은 타입으로 화면에서 계산합니다. 추천 포켓몬은 API 연결 전이라 자리표시자입니다.
 */
export function TrainerDetailPage() {
  const { trainerId } = useParams();
  const api = useApi<TrainerDetail>(trainerId ? `/trainers/${encodeURIComponent(trainerId)}` : null);

  if (!trainerId) {
    return <Navigate to="/trainers" replace />;
  }
  if (api.status !== "ok") {
    return (
      <DesignFrame>
        <DesignTopbar backTo="/trainers" backLabel="트레이너 정보" />
        <div className="status-page">
          <section className="panel">
            <StatusView status={api.status} what="트레이너" error={api.error} onRetry={api.retry} />
          </section>
        </div>
      </DesignFrame>
    );
  }
  return <TrainerDetailView trainer={api.data} />;
}

/**
 * 추천에서 빼는 전설·환상 포켓몬 (data/mon.json의 usable: 0).
 * 포켓몬 API 응답에 usable이 없어 임시로 화면에 둡니다. API에 생기면 그 값으로 바꿉니다.
 */
const LEGENDARY_IDS: ReadonlySet<number> = new Set([0, 144, 145, 146, 147, 148, 149, 150, 151, 152, 153, 154, 155]);

/** 처음 보여 줄 추천 포켓몬 수 (더보기를 누르면 전부) */
const REC_SHOWN = 6;

/**
 * 이 상대에게 추천하는 포켓몬.
 * 임시 방식: 추천 API(#25)에 포켓몬마다 "포켓몬 vs 이 상대" 점수를 물어보고 줄 세웁니다
 * (약 140번 요청, 처음 한 번 1~2초). 목록 API(예: /api/recommendations/top)가 생기면 요청 부분만 교체합니다.
 *
 * 순서 (스토리 진행 기준, lib/storyAvailability.ts):
 * 1) 이 상대를 만나기 전에 잡거나 진화시킬 수 있는 포켓몬을 점수 높은 순으로
 * 2) 그다음 이 상대 뒤에 잡을 수 있는 포켓몬을 먼저 갈 수 있는 장소 순으로, 같은 단계 안에서는 점수 높은 순으로
 */
function RecommendedPokemon({ trainerId, level }: { trainerId: string; level: number }) {
  const [more, setMore] = useState(false);
  const list = useApi<PokemonCard[]>("/pokemon");
  const candidates = (list.data ?? []).filter((p) => !LEGENDARY_IDS.has(p.id));
  const recs = useApiAll<Recommendation>(
    candidates.map((p) => `/recommendations?pokemon_id=${p.id}&trainer_id=${encodeURIComponent(trainerId)}`),
  );
  const story = useStoryAvailability(
    trainerId,
    level,
    candidates.map((p) => p.id),
  );

  if (list.status !== "ok" || recs.status !== "ok" || story.status !== "ok" || !story.info || candidates.length === 0) {
    const status = list.status === "error" || recs.status === "error" || story.status === "error" ? "error" : "loading";
    return (
      <StatusView
        status={status}
        what="추천 포켓몬"
        error={list.error ?? recs.error ?? story.error}
        onRetry={() => {
          list.retry();
          recs.retry();
          story.retry();
        }}
      />
    );
  }

  const info = story.info;
  const ranked = candidates
    .map((p, i) => ({ ...p, rec: recs.data[i], story: info(p.id) }))
    .sort(
      (a, b) =>
        Number(b.story.available) - Number(a.story.available) ||
        (a.story.available ? 0 : a.story.firstStage - b.story.firstStage) ||
        b.rec.score - a.rec.score ||
        a.id - b.id,
    );
  const shown = more ? ranked : ranked.slice(0, REC_SHOWN);
  return (
    <>
      <div className={more ? "recgrid more" : "recgrid"}>
        {shown.map((p, i) => (
          <Link
            key={p.id}
            to={`/pokemon/${p.id}`}
            className={`recmon ${p.rec.rating} ${p.story.available ? "" : "later"}`}
            title={[
              `${p.name} · ${p.rec.rating_label} ${p.rec.score}점 · ${p.story.note}`,
              ...p.rec.reasons.map((r) => `+ ${r}`),
              ...p.rec.warnings.map((w) => `! ${w}`),
            ].join("\n")}
          >
            <span className="rank">{i + 1}</span>
            {p.story.tag && <span className="when">{p.story.tag}</span>}
            <img src={bwSpriteUrl(p.id)} alt="" />
            <span className="rn">{p.name}</span>
            <span className="rs">
              {p.rec.rating_label} {p.rec.score}
            </span>
          </Link>
        ))}
      </div>
      <RecMoreButton more={more} onToggle={() => setMore((m) => !m)} total={ranked.length} />
    </>
  );
}

/** 더보기 버튼: 추천 레벨 줄 오른쪽(예전 "에이스 Lv + 3" 글씨 자리)에 CSS로 위치시킵니다. */
function RecMoreButton({ more, onToggle, total }: { more: boolean; onToggle: () => void; total: number }) {
  return (
    <button type="button" className="recmore" onClick={onToggle} aria-expanded={more}>
      {more ? "접기" : `더보기 (${total})`}
    </button>
  );
}

/** 인물 그림. 파일이 없으면(저장소에서 제외됨) 이름 첫 글자 타일을 보여 줍니다. */
function Portrait({ id, name }: { id: string; name: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return (
      <span className="portrait-fallback" role="img" aria-label={name}>
        {name.charAt(0)}
      </span>
    );
  }
  return <img src={detailPortraitSrc(id)} alt={name} onError={() => setFailed(true)} />;
}

function TrainerDetailView({ trainer }: { trainer: TrainerDetail }) {
  const [selected, setSelected] = useState(0);
  const [picking, setPicking] = useState(false);
  /** 대결하기를 누른 뒤 띠 연출 중 (끝나면 포켓몬 고르기 창) */
  const [band, setBand] = useState(false);
  // 띠 사진을 화면을 그리는 순간 가장 먼저 받아 둡니다. 추천 API 요청(약 140번)보다 늦게 받으면
  // 띠가 사라질 때까지 사진이 안 나오기 때문입니다 (브라우저는 같은 서버에 동시에 6개씩만 요청).
  useState(() => {
    const img = new Image();
    img.src = trainerBustSrc(trainer.id);
    return img;
  });
  const roleLabel = ROLE_LABEL[trainer.category];
  // 세이브(묵데이터): 관장 등을 눌러 들어오면 이미 불러와 있습니다. 주소로 바로 들어와 아직 없으면 이 상대 시점으로 불러옵니다.
  const save = useCurrentSave();
  const fromPick = (useLocation().state as { saveLoaded?: boolean } | null)?.saveLoaded === true;
  useEffect(() => {
    if (!save) loadSaveFor(trainer.id);
  }, [save, trainer.id]);
  // 관장은 체육관 번호(badge_order)로 시티를 찾습니다.
  const cityIndex = trainer.badge_order !== null ? trainer.badge_order - 1 : -1;
  const cityName = cityIndex >= 0 ? GYM_CITIES[cityIndex].name : roleLabel;
  const subLabel = cityIndex >= 0 ? `${cityIndex + 1}번째 체육관` : roleLabel;
  const levels = trainer.party.map((m) => m.level);
  const topLevel = levels.length > 0 ? Math.max(...levels) : 0;
  const ace = topLevel;

  const member = trainer.party[selected];
  const memberRecord = member;
  const matchup = memberRecord ? defenseMatchup(memberRecord.types) : null;

  return (
    <DesignFrame>
      <DesignTopbar backTo={parentPath(trainer)} backLabel={roleLabel} />
      <div className="wrap3">
        {/* 왼쪽: 인물 정보 */}
        <section className="panel leader bt-has-battle">
          <div className="ph">
            {roleLabel} 정보<span className="sub">{subLabel}</span>
          </div>
          <div className="pb">
            <div className="portrait">
              {cityIndex >= 0 && <span className="no">No.{cityIndex + 1}</span>}
              <Portrait id={trainer.id} name={trainer.name} />
            </div>
            <div className="lname">{trainer.name}</div>
            {trainer.type && <span className={`type ${trainer.type}`}>{typeLabel(trainer.type)}</span>}
            <div className="city">{cityName}</div>
            <div className="lmeta">
              <span>포켓몬 {trainer.party.length}마리</span>
              <span>최고 Lv.{topLevel}</span>
            </div>
            {/* 모의 전투: 데려갈 포켓몬을 고른 뒤 전투 화면으로 갑니다 */}
            <button
              type="button"
              className="bt-fight"
              disabled={band}
              onClick={() => {
                playSound(SOUND_CHOOSE);
                playEncounter();
                setBand(true);
              }}
            >
              <span className="bt-ball" aria-hidden="true" />
              대결하기
            </button>
          </div>
        </section>

        {/* 가운데: 포켓몬 파티 6칸 */}
        <section className="panel party">
          <div className="ph">포켓몬 파티</div>
          <div className="pb">
            {Array.from({ length: 6 }, (_, i) => {
              const m = trainer.party[i];
              if (!m) {
                return (
                  <div key={`empty-${i}`} className="prow empty">
                    <div className="mon empty-slot" />
                    <div className="slot">빈 슬롯</div>
                  </div>
                );
              }
              return (
                <div key={`${m.pokemon_id}-${i}`} className={i === selected ? "prow on" : "prow"}>
                  <div className="mon">
                    <img src={m.image ?? bwSpriteUrl(m.pokemon_id)} alt="" />
                  </div>
                  <div className="info">
                    <span className="namebox">{m.name}</span>
                    <span className="types">
                      {m.types.map((t) => (
                        <span key={t} className={`type ${t}`}>
                          {typeLabel(t)}
                        </span>
                      ))}
                    </span>
                    <span className="lv">Lv.{m.level}</span>
                  </div>
                  <button type="button" className="mbtn" onClick={() => setSelected(i)}>
                    상성
                  </button>
                </div>
              );
            })}
          </div>
        </section>

        {/* 오른쪽: 상성 정보, 추천 */}
        <div className="col">
          <section className="panel mu">
            <div className="ph">
              상성 정보<span className="sub">{memberRecord ? `${memberRecord.name} 기준` : "포켓몬 없음"}</span>
            </div>
            <div className="pb">
              {matchup ? (
                <>
                  <div className="mline">
                    <span className="tag good">유리</span>
                    <div className="types">
                      {matchup.advantage.length === 0 && <span className="nonetxt">해당 없음</span>}
                      {matchup.advantage.map((e) => (
                        <span key={e.type} className={`type ${e.type}`}>
                          {typeLabel(e.type)}
                          <em>×{multLabel(e.mult)}</em>
                        </span>
                      ))}
                      <small>이 타입 기술이 {memberRecord?.name}에게 2배 이상 들어가요</small>
                    </div>
                  </div>
                  <div className="mline">
                    <span className="tag bad">불리</span>
                    <div className="types">
                      {[...matchup.disadvantage, ...matchup.immune].length === 0 && <span className="nonetxt">해당 없음</span>}
                      {[...matchup.disadvantage, ...matchup.immune].map((e) => (
                        <span key={e.type} className={`type ${e.type}`}>
                          {typeLabel(e.type)}
                          <em>×{multLabel(e.mult)}</em>
                        </span>
                      ))}
                      <small>이 타입 기술은 {memberRecord?.name}에게 반감되거나 통하지 않아요</small>
                    </div>
                  </div>
                </>
              ) : (
                <p className="empty">파티 포켓몬을 고르면 상성이 보입니다.</p>
              )}
            </div>
          </section>

          <section className="panel rec" style={{ flex: 1 }}>
            <div className="ph">추천 레벨 · 추천 포켓몬</div>
            <div className="pb">
              <div className="rlv">
                추천 레벨 <b title={`에이스 Lv.${ace} + 3`}>Lv.{ace + 3} 이상</b>
              </div>
              <span className="pill">{trainer.name} 상대 추천 포켓몬</span>
              <RecommendedPokemon trainerId={trainer.id} level={ace + 3} />
            </div>
          </section>
        </div>
      </div>
      {/* 대결하기: 관장 선택 때와 같은 금색 띠·사진·이름이 밀려 들어온 뒤 포켓몬 고르기 창이 열립니다 */}
      {band && (
        <EliteIntro
          id={trainer.id}
          name={trainer.name}
          bandOnly
          onDone={() => {
            setBand(false);
            setPicking(true);
          }}
        />
      )}
      {picking && <PickPokemonModal trainer={trainer} level={ace + 3} onClose={() => setPicking(false)} />}
      {fromPick && save && <SaveToast save={save} />}
    </DesignFrame>
  );
}
