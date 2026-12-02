import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { DesignFrame, DesignTopbar } from "../components/DesignFrame";
import { useApiAll, type ApiError, type LocationPokemon, type TrainerSummary } from "../api/client";
import { useTrainers } from "../api/trainers";
import { StatusView } from "../components/StatusView";
import { MAP_MOVES, MAP_STOPS, markerStyle, nodeHitStyle, type MapStop } from "../config/mapGraph";
import { GYM_CITIES, PORTRAIT_FORMAT, trainerImageSrc } from "../config/trainerGroups";
import { bwSpriteUrl, typeLabel } from "../lib/pokemon";
import mapUrl from "../data/ui/map-large.png";
import { playSound, SOUND_CHOOSE, SOUND_MOVE } from "../sound";

type Direction = "left" | "right" | "up" | "down";

/** 처음 보여 줄 장소: 시작 마을인 마름꽃마을 */
const START_NAME = "마름꽃마을";

const STOP_BY_NAME = new Map(MAP_STOPS.map((s) => [s.name, s]));

/** 방향키 → 방향 */
const KEY_DIRECTION: Record<string, Direction> = {
  ArrowLeft: "left",
  ArrowRight: "right",
  ArrowUp: "up",
  ArrowDown: "down",
};

/** 방향 표시 (상단 안내와 위·아래 버튼에 씁니다) */
const DIRECTIONS: { dir: Direction; label: string; text: string }[] = [
  { dir: "left", label: "왼쪽", text: "◀" },
  { dir: "up", label: "위", text: "▲" },
  { dir: "down", label: "아래", text: "▼" },
  { dir: "right", label: "오른쪽", text: "▶" },
];

/** 장소 이름 바 오른쪽의 버튼은 위·아래만 둡니다. 왼쪽·오른쪽은 방향키로만 이동합니다. */
const BAR_BUTTONS = DIRECTIONS.filter((d) => d.dir === "up" || d.dir === "down");

/** 이동할 곳이 없으면 그 자리에 멈춥니다. */
const moveFrom = (name: string, dir: Direction) => MAP_MOVES[name]?.[dir] ?? name;

/** 출현 포켓몬 칸 수 */
const SLOTS = 6;
/** 미리보기에 보여 줄 아이콘 수 */
const PREVIEW_ICONS = 6;

/** 지도 표시 너비 (테두리 3px 포함 774px, design.css의 .mapbox와 같음) */
const MAP_BOX_W = 774;

/** 시티 이름 → 체육관 번호(1~8). 체육관이 없는 장소는 undefined. */
function badgeOf(placeName: string): number | undefined {
  const index = GYM_CITIES.findIndex((c) => c.name === placeName);
  return index < 0 ? undefined : index + 1;
}

/** 한 장소에서 보여 줄 정보: 시티는 관장, 하나리그는 사천왕·챔피언, 그 밖은 출현 포켓몬 */
type PlaceInfo =
  | { status: "loading" | "error"; error?: ApiError; retry: () => void }
  | { status: "ok"; kind: "people"; title: string; short: string; people: TrainerSummary[] }
  | { status: "ok"; kind: "mons"; encounters: LocationPokemon[] };

/**
 * 장소 정보를 불러옵니다. 미리보기와 오른쪽 목록이 같은 결과를 씁니다
 * (같은 주소는 api/client.ts에서 한 번만 요청합니다).
 */
function usePlaceInfo(stop: MapStop): PlaceInfo {
  const badge = badgeOf(stop.name);
  const isLeague = stop.name === "하나리그";
  const needsPeople = badge !== undefined || isLeague;
  const trainers = useTrainers();
  // 한 점에 장소가 둘이면(리조트데저트 + 고대의 성) 둘 다 불러와 합칩니다.
  const found = useApiAll<LocationPokemon[]>(needsPeople ? [] : stop.ids.map((id) => `/locations/${id}/pokemon`));

  if (needsPeople) {
    if (trainers.status !== "ok" || !trainers.groups) {
      return { status: trainers.status === "ok" ? "loading" : trainers.status, error: trainers.error, retry: trainers.retry };
    }
    if (badge !== undefined) {
      return { status: "ok", kind: "people", title: `관장 · ${badge}번째 체육관`, short: "관장", people: trainers.groups.gym(badge) };
    }
    const people = [...trainers.groups.eliteFour, ...(trainers.groups.champion ? [trainers.groups.champion] : [])];
    return { status: "ok", kind: "people", title: "사천왕 · 챔피언", short: "사천왕·챔피언", people };
  }
  if (found.status !== "ok") return { status: found.status, error: found.error, retry: found.retry };
  const encounters = found.data.flat().filter((p, i, all) => all.findIndex((q) => q.id === p.id) === i);
  return { status: "ok", kind: "mons", encounters };
}

/** 인물 얼굴. 사진을 못 받으면 다른 화면처럼 이름 첫 글자를 보여 줍니다. */
function Face({ t }: { t: TrainerSummary }) {
  const [failed, setFailed] = useState(false);
  return failed ? (
    <span className="dsg-face-fallback" role="img" aria-label={t.name}>
      {t.name.charAt(0)}
    </span>
  ) : (
    <img src={trainerImageSrc(t.id, PORTRAIT_FORMAT)} alt="" onError={() => setFailed(true)} />
  );
}

/** 목록 한 줄이 열 정보 화면 */
interface Row {
  key: string;
  path: string;
}

/**
 * 맵 정보 화면.
 * - 처음에는 지도만 가운데에 둡니다. 방향키로 움직이면 빨간 원 옆에 그 장소의 미리보기(출현 포켓몬·관장)가 따라다닙니다.
 * - 클릭하거나 Space(Enter)를 누르면 지도가 왼쪽으로 옮겨 가고, 오른쪽에 출현 포켓몬·관장 목록이 열립니다.
 *   목록이 열린 채로 방향키로 움직이면 목록이 바로 그 장소로 바뀌고, Esc나 "지도만 보기"로 닫습니다.
 * - 목록이 열린 상태에서 Space를 한 번 더 누르면 목록 고르기: ▲▼ 줄 이동, ◀▶ 페이지, Space로 그 정보 화면으로 이동, Esc로 그만.
 * - 지금 장소·목록 열림·페이지는 주소(?at=&open=1&p=)에 기억해 두어서, 정보 화면에서 ← 를 누르거나 새로고침해도 그대로 돌아옵니다.
 * - 이동 표는 config/mapGraph.ts의 LINKS. 초록 점(꿈터·동굴 같은 특정 장소)도 방향키나 클릭으로 갈 수 있습니다.
 */
export function MapInfoPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [params, setParams] = useSearchParams();

  const at = params.get("at");
  const name = at && STOP_BY_NAME.has(at) ? at : STOP_BY_NAME.has(START_NAME) ? START_NAME : MAP_STOPS[0].name;
  const stop = STOP_BY_NAME.get(name) ?? MAP_STOPS[0];
  const open = params.get("open") === "1";
  const page = Math.max(0, Math.floor(Number(params.get("p"))) || 0);
  const moves = MAP_MOVES[stop.name] ?? {};
  const info = usePlaceInfo(stop);

  // 목록 고르기(키보드) 중인 줄. 정보 화면에서 돌아올 때는 주소의 f로 그 줄에 다시 커서를 둡니다.
  const [cursor, setCursor] = useState<number | null>(() => {
    const f = Number(params.get("f"));
    return open && params.get("f") !== null && Number.isInteger(f) && f >= 0 ? f : null;
  });

  /** 주소에 상태를 적습니다 (뒤로 가기 기록을 쌓지 않도록 바꿔 씁니다). */
  const write = (next: { at?: string; open?: boolean; p?: number }) => {
    const n = { at: next.at ?? name, open: next.open ?? open, p: next.p ?? page };
    const q = new URLSearchParams();
    q.set("at", n.at);
    if (n.open) q.set("open", "1");
    if (n.p > 0) q.set("p", String(n.p));
    setParams(q, { replace: true });
  };
  const moveTo = (to: string, openList = open) => {
    setCursor(null);
    write({ at: to, open: openList, p: to === name ? page : 0 });
  };
  const go = (dir: Direction) => moveTo(moveFrom(name, dir));

  // 목록 줄 (지금 페이지에 보이는 것만)
  const pages = info.status === "ok" && info.kind === "mons" ? Math.max(1, Math.ceil(info.encounters.length / SLOTS)) : 1;
  const curPage = Math.min(page, pages - 1);
  const rows: Row[] =
    info.status !== "ok"
      ? []
      : info.kind === "people"
        ? info.people.map((t) => ({ key: t.id, path: `/trainers/detail/${encodeURIComponent(t.id)}` }))
        : info.encounters.slice(curPage * SLOTS, curPage * SLOTS + SLOTS).map((p) => ({ key: String(p.id), path: `/pokemon/${p.id}` }));

  /**
   * 정보 화면으로 넘어갑니다. 그 화면의 ← 버튼이 지금 맵 상태(장소·목록 열림·페이지)로 돌아오도록 주소를 함께 넘깁니다.
   * 키보드로 고른 경우에는 고른 줄(f)도 기억합니다.
   */
  const openDetail = (path: string, row?: number) => {
    const q = new URLSearchParams();
    q.set("at", name);
    q.set("open", "1");
    if (curPage > 0) q.set("p", String(curPage));
    if (row !== undefined) q.set("f", String(row));
    navigate(path, { state: { backTo: `${location.pathname}?${q.toString()}`, backLabel: "맵 정보" } });
  };

  // 키보드 처리기는 한 번만 등록하고, 최신 상태·동작은 ref로 읽습니다.
  const latest = useRef({ open, cursor, rows, curPage, pages, go, write, setCursor, openDetail });
  latest.current = { open, cursor, rows, curPage, pages, go, write, setCursor, openDetail };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      const target = e.target as HTMLElement | null;
      if (target && /^(INPUT|SELECT|TEXTAREA)$/.test(target.tagName)) return;
      const s = latest.current;
      const isSelect = e.key === " " || e.key === "Enter";
      const dir = KEY_DIRECTION[e.key];

      // 목록 고르기 중: ▲▼ 줄, ◀▶ 페이지, Space 들어가기, Esc 그만
      if (s.open && s.cursor !== null) {
        if (!dir && !isSelect && e.key !== "Escape") return;
        e.preventDefault();
        playSound(dir ? SOUND_MOVE : SOUND_CHOOSE);
        const last = s.rows.length - 1;
        if (e.key === "Escape") s.setCursor(null);
        else if (dir === "up") s.setCursor(Math.max(0, s.cursor - 1));
        else if (dir === "down") s.setCursor(Math.max(0, Math.min(last, s.cursor + 1)));
        else if (dir === "left" || dir === "right") {
          const p = s.curPage + (dir === "left" ? -1 : 1);
          if (p >= 0 && p < s.pages) {
            s.write({ p });
            s.setCursor(0);
          }
        } else if (isSelect && last >= 0) {
          const i = Math.min(s.cursor, last);
          s.openDetail(s.rows[i].path, i);
        }
        return;
      }

      if (dir) {
        e.preventDefault();
        playSound(SOUND_MOVE);
        s.go(dir);
      } else if (isSelect) {
        e.preventDefault();
        playSound(SOUND_CHOOSE);
        if (!s.open) s.write({ open: true });
        else if (s.rows.length > 0) s.setCursor(0);
      } else if (e.key === "Escape" && s.open) {
        e.preventDefault();
        playSound(SOUND_CHOOSE);
        s.write({ open: false, p: 0 });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // 목록 줄이 줄어들면(페이지·장소 이동, 돌아온 뒤 목록이 바뀐 경우) 커서를 범위 안으로
  useEffect(() => {
    if (cursor !== null && rows.length > 0 && cursor > rows.length - 1) setCursor(rows.length - 1);
  }, [cursor, rows.length]);

  // 지도를 가운데에 둘 때 옮길 거리: 칸 너비에서 계산합니다. 첫 화면에서는 움직임 없이 바로 그 자리에 둡니다.
  const pbRef = useRef<HTMLDivElement>(null);
  const [shift, setShift] = useState(0);
  const [animate, setAnimate] = useState(false);
  useLayoutEffect(() => {
    const pb = pbRef.current;
    if (!pb) return;
    const cs = getComputedStyle(pb);
    const inner = pb.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    setShift(Math.max(0, (inner - MAP_BOX_W) / 2));
    const id = requestAnimationFrame(() => requestAnimationFrame(() => setAnimate(true)));
    return () => cancelAnimationFrame(id);
  }, []);

  /** 상단 안내: 갈 수 있는 방향 + 지금 할 수 있는 조작 */
  const dirs = DIRECTIONS.filter((b) => moves[b.dir])
    .map((b) => `${b.text} ${moves[b.dir]}`)
    .join(" · ");
  const hint = !open
    ? `${dirs} · 방향키로 이동 · Space로 선택`
    : cursor === null
      ? `${dirs} · Space로 목록 고르기 · Esc로 지도만 보기`
      : `▲▼ 고르기${pages > 1 ? " · ◀▶ 페이지" : ""} · Space로 자세히 보기 · Esc로 그만`;

  const style = { "--map-shift": `${shift}px` } as CSSProperties;

  return (
    <DesignFrame>
      <DesignTopbar backTo="/" backLabel="메인" />
      <div className="mapwrap">
        <section className="panel outer">
          <div className="ph">
            맵 정보
            <span className="sub">{hint}</span>
          </div>
          <div ref={pbRef} className={`pb mapstage${open ? " open" : ""}${animate ? " anim" : ""}`} style={style}>
            <div className="left">
              <div className="mapbox">
                <img src={mapUrl} alt="하나지방 지도" />
                <div className="dim" />
                {/* 마을·시티 원과 초록 점(특정 장소)을 누르면 그 장소를 선택합니다 */}
                {MAP_STOPS.filter((s) => s.kind !== "route").map((s) => (
                  <button
                    key={s.name}
                    type="button"
                    className={s.name === stop.name ? "mapcity on" : "mapcity"}
                    style={nodeHitStyle(s.px, s.py, s.kind === "town" ? 13 : 8)}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      playSound(SOUND_CHOOSE);
                      moveTo(s.name, true);
                    }}
                    aria-label={`${s.name} 선택`}
                    title={s.name}
                  />
                ))}
                {/* 현재 위치: 빨간 원만 장소를 따라 움직이며 깜빡입니다. 시티에서는 지도 속 원 안에 꼭 맞게 겹칩니다 */}
                <span
                  key={stop.name}
                  className="mapnode mapnode-red"
                  role="img"
                  aria-label={`현재 위치: ${stop.name}`}
                  style={markerStyle(stop.px, stop.py)}
                />
              </div>
              {/* 미리보기: 지도만 볼 때 빨간 원 옆에 따라다닙니다 (지도 테두리에 잘리지 않게 지도 위 겹칠 층에 둡니다) */}
              {!open && (
                <PlacePreview
                  stop={stop}
                  info={info}
                  onOpen={() => {
                    playSound(SOUND_CHOOSE);
                    write({ open: true });
                  }}
                />
              )}
              <div className="placebar">
                <span className="pname">{stop.name}</span>
                <span className="navgroup">
                  {BAR_BUTTONS.map((b) => (
                    <button
                      key={b.dir}
                      type="button"
                      className="navbtn"
                      onClick={(e) => {
                        e.currentTarget.blur();
                        playSound(SOUND_MOVE);
                        go(b.dir);
                      }}
                      disabled={!moves[b.dir]}
                      aria-label={moves[b.dir] ? `${b.label}: ${moves[b.dir]}` : `${b.label}: 갈 곳 없음`}
                      title={moves[b.dir]}
                    >
                      {b.text}
                    </button>
                  ))}
                </span>
              </div>
            </div>

            <PlacePanel
              info={info}
              open={open}
              page={curPage}
              pages={pages}
              cursor={cursor}
              onPage={(p) => {
                playSound(SOUND_CHOOSE);
                setCursor(null);
                write({ p });
              }}
              onRow={(i) => {
                if (!rows[i]) return;
                playSound(SOUND_CHOOSE);
                openDetail(rows[i].path);
              }}
              onClose={() => {
                playSound(SOUND_CHOOSE);
                setCursor(null);
                write({ open: false, p: 0 });
              }}
            />
          </div>
        </section>
      </div>
    </DesignFrame>
  );
}

/** 미리보기 카드 너비 어림값 (아이콘 수로 계산, design.css의 .mapprev·.mp-* 크기와 같음) */
function previewWidth(info: PlaceInfo): number {
  if (info.status !== "ok") return 210;
  if (info.kind === "people") return Math.max(210, 26 + Math.min(PREVIEW_ICONS, info.people.length) * 61);
  const n = Math.min(PREVIEW_ICONS, info.encounters.length);
  return Math.max(210, 26 + n * 43 + (info.encounters.length > PREVIEW_ICONS ? 34 : 0));
}

/** 지도 안쪽 크기 (768×504, design.css의 .mapover와 같음) */
const MAP_INNER_W = 768;

/** 지도 위 작은 미리보기 카드. 오른쪽에 자리가 없으면 빨간 원 왼쪽에, 아래가 모자라면 위로 붙습니다. */
function PlacePreview({ stop, info, onOpen }: { stop: MapStop; info: PlaceInfo; onOpen: () => void }) {
  const flip = (stop.x / 100) * MAP_INNER_W + 16 + previewWidth(info) > MAP_INNER_W - 6;
  const style: CSSProperties = {
    top: `clamp(6px, calc(${stop.y}% - 22px), calc(100% - 112px))`,
    ...(flip ? { right: `calc(${100 - stop.x}% + 16px)` } : { left: `calc(${stop.x}% + 16px)` }),
  };
  let title = "";
  let body: ReactNode;
  if (info.status !== "ok") {
    body = <p className="mp-note">{info.status === "loading" ? "불러오는 중…" : "정보를 불러오지 못했습니다"}</p>;
  } else if (info.kind === "people") {
    title = `${info.short} ${info.people.length}명`;
    body = (
      <span className="mp-row">
        {info.people.slice(0, PREVIEW_ICONS).map((t) => (
          <span key={t.id} className="mp-face" title={t.name}>
            <Face t={t} />
          </span>
        ))}
      </span>
    );
  } else if (info.encounters.length === 0) {
    title = "출현 정보 없음";
    body = <span className="mp-note">야생 포켓몬이 나오지 않거나 데이터가 없습니다</span>;
  } else {
    title = `출현 ${info.encounters.length}마리`;
    body = (
      <span className="mp-row">
        {info.encounters.slice(0, PREVIEW_ICONS).map((p) => (
          <span key={p.id} className="mp-mon" title={p.name}>
            <img src={bwSpriteUrl(p.id)} alt="" />
          </span>
        ))}
        {info.encounters.length > PREVIEW_ICONS && <span className="mp-more">+{info.encounters.length - PREVIEW_ICONS}</span>}
      </span>
    );
  }
  return (
    <div className="mapover">
      <button
        type="button"
        className={flip ? "mapprev flip" : "mapprev"}
        style={style}
        onClick={(e) => {
          e.currentTarget.blur();
          onOpen();
        }}
        aria-label={`${stop.name} 자세히 보기`}
      >
        <b>
          {stop.name}
          {title && ` · ${title}`}
        </b>
        {body}
        <small>
          <em>Space</em>·클릭 → 자세히 보기
        </small>
      </button>
    </div>
  );
}

/**
 * 오른쪽 목록: 시티는 관장, 하나리그는 사천왕·챔피언(트레이너 API),
 * 도로·특정 장소는 출현 포켓몬(장소 API GET /api/locations/{id}/pokemon).
 * 줄을 누르면 그 포켓몬·트레이너 정보 화면으로 넘어갑니다. 닫혀 있을 때는 Tab으로도 가지 않습니다.
 */
function PlacePanel({
  info,
  open,
  page,
  pages,
  cursor,
  onPage,
  onRow,
  onClose,
}: {
  info: PlaceInfo;
  open: boolean;
  page: number;
  pages: number;
  cursor: number | null;
  onPage: (p: number) => void;
  onRow: (index: number) => void;
  onClose: () => void;
}) {
  const tab = open ? 0 : -1;
  const close = (
    <button type="button" className="mapclose" onClick={onClose} tabIndex={tab}>
      ✕ 지도만 보기
    </button>
  );
  const rowClass = (base: string, i: number) => (cursor === i ? `${base} kb` : base);

  let content: ReactNode;
  if (info.status !== "ok") {
    content = (
      <>
        <div className="lh">
          장소 정보
          {close}
        </div>
        <StatusView status={info.status} what="장소 정보" error={info.error} onRetry={info.retry} />
      </>
    );
  } else if (info.kind === "people") {
    content = (
      <>
        <div className="lh">
          {info.title}
          <small>{info.people.length}명</small>
          {close}
        </div>
        <div className="lbody">
          {info.people.map((t, i) => (
            <button key={t.id} type="button" className={rowClass("lrow leader", i)} onClick={() => onRow(i)} tabIndex={tab}>
              <span className="face">
                <Face t={t} />
              </span>
              <span className="nm">{t.name}</span>
              {t.type && <span className={`type ${t.type}`}>{typeLabel(t.type)}</span>}
              <span className="go" aria-hidden="true">
                ▶
              </span>
            </button>
          ))}
        </div>
      </>
    );
  } else {
    const shown = info.encounters.slice(page * SLOTS, page * SLOTS + SLOTS);
    const blanks = Math.max(0, SLOTS - shown.length);
    content = (
      <>
        <div className="lh">
          출현 포켓몬<small>{info.encounters.length}마리</small>
          {pages > 1 && (
            <span className="lpager">
              <button type="button" onClick={() => onPage(page - 1)} disabled={page === 0} aria-label="이전 출현 포켓몬" tabIndex={tab}>
                ◀
              </button>
              <span>
                {page + 1}/{pages}
              </span>
              <button type="button" onClick={() => onPage(page + 1)} disabled={page === pages - 1} aria-label="다음 출현 포켓몬" tabIndex={tab}>
                ▶
              </button>
            </span>
          )}
          {close}
        </div>
        <div className="lbody">
          {shown.map((p, i) => (
            <button key={p.id} type="button" className={rowClass("lrow", i)} onClick={() => onRow(i)} tabIndex={tab}>
              <span className="mon">
                <img src={bwSpriteUrl(p.id)} alt="" />
              </span>
              <span className="nm">{p.name}</span>
              <span className="tp">{p.types.map((t) => typeLabel(t)).join(" · ")}</span>
            </button>
          ))}
          {Array.from({ length: blanks }, (_, i) => (
            <div key={`blank-${i}`} className="lrow blank" />
          ))}
          {info.encounters.length === 0 && <p className="empty">이 장소는 야생 포켓몬이 나오지 않거나 데이터가 없습니다.</p>}
        </div>
      </>
    );
  }
  return (
    <div className="list maplist" aria-hidden={!open}>
      {content}
    </div>
  );
}
