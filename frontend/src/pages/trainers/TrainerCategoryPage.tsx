import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { useApi, useApiAll, type TrainerDetail, type TrainerSummary } from "../../api/client";
import { bwAnimatedUrl } from "../../lib/pokemon";
import { DesignFrame, DesignTopbar } from "../../components/DesignFrame";
import { CHAMPION_ID, forVersion, TRAINER_IMAGE_BASE, type GameVersion } from "../../config/trainerGroups";
import { useGameVersion } from "../../lib/gameSave";
import { FIRST_GYM_LEADER } from "../../config/storyProgress";
import emblemPng from "../../data/plasma/plasma-emblem.png";
import emblemGif from "../../data/plasma/plasma-emblem.gif";

/**
 * 트레이너 정보 첫 화면: 관장 / 사천왕 및 챔피언 / 플라스마단 카드 3개 (포켓몬 블랙·화이트 분위기).
 * - 관장: 체육관마다 관장 1명(8명)과 몬스터볼. 마우스를 올리면 관장들이 숨쉬고(GIF), 몬스터볼이 잡을 때처럼 계속 흔들리며,
 *   관장마다 대표 포켓몬(파티 에이스)이 뒤에서 차례로 올라와 함께 섭니다.
 * - 사천왕 및 챔피언: 사천왕 4명 앞에 방 문의 파란 불빛(블랙·화이트 포켓몬리그에서 사천왕을 이기면 켜지는 불빛),
 *   뒤에 챔피언 노간주. 마우스를 올리면 파란 불이 차례로 켜지고, 사천왕과 노간주 뒤로 각자의 대표 포켓몬(파티 에이스)이
 *   그림자 모습으로 올라와 색을 되찾으며 함께 섭니다 (사천왕 차례로, 마지막에 노간주의 포켓몬).
 * - 플라스마단: 엠블럼과 이름. 마우스를 올리면 카드가 커지며 엠블럼이 반짝이는 GIF로 자연스럽게 바뀌고,
 *   마크 뒤로 왼쪽에 게치스, 오른쪽에 N이 흐릿한 그림자처럼 비칩니다.
 * 마우스를 올린 효과는 키보드로 고를 때(포커스)도 같습니다.
 */

/** 체육관 순서대로 카드에 세울 관장 (1번은 시작 포켓몬에 따라 실제로 상대하는 관장 = 뚜꾸리 → 콘, 8번은 고른 버전의 관장) */
const gymFaces = (version: GameVersion): string[] => [FIRST_GYM_LEADER, "lenora", "burgh", "elesa", "clay", "skyla", "brycen", forVersion(["drayden", "iris"], version)[0]];

const ELITE_FACES: readonly string[] = ["shauntal", "grimsley", "caitlin", "marshal"];

/** 전신 그림(PNG)과 숨쉬기 GIF. 연무는 상세용으로 받은 GIF와 틀이 달라, 같은 틀로 만든 GIF를 씁니다. */
const pngOf = (id: string) => `${TRAINER_IMAGE_BASE}/${id}.png`;
const gifOf = (id: string) => `${TRAINER_IMAGE_BASE}/${id === "marshal" ? "marshal-idle" : id}.gif`;

/**
 * 인물 한 명: 평소에는 PNG, 카드에 마우스를 올리면 같은 자리의 숨쉬기 GIF로 서서히 바뀝니다.
 * (GIF는 84×84 칸에 그림이 2px 안쪽에 있어서, 84/80배로 키우고 2px만큼 당겨 PNG와 정확히 겹칩니다)
 * 그림 파일이 없으면(저장소에서 제외됨) PNG 자리에 이름 첫 글자 타일을 두고, GIF가 없으면 PNG(또는 타일)를 그대로 둡니다.
 */
function Sprite({ id, size, className = "" }: { id: string; size: number; className?: string }) {
  const [pngFailed, setPngFailed] = useState(false);
  const [gifFailed, setGifFailed] = useState(false);
  // 이름은 트레이너 목록 API에서 받습니다 (같은 주소는 한 번만 요청됩니다).
  const trainers = useApi<TrainerSummary[]>("/trainers");
  const name = trainers.status === "ok" ? trainers.data.find((t) => t.id === id)?.name ?? "" : "";
  return (
    <span className={`cat-sprite ${gifFailed ? "no-gif" : ""} ${className}`} style={{ "--s": `${size}px` } as CSSProperties}>
      {pngFailed ? (
        <span className="still cat-fallback" aria-hidden="true">
          {name.charAt(0)}
        </span>
      ) : (
        <img className="still" src={pngOf(id)} alt="" onError={() => setPngFailed(true)} />
      )}
      {!gifFailed && <img className="moving" src={gifOf(id)} alt="" onError={() => setGifFailed(true)} />}
    </span>
  );
}

function GymArt() {
  const faces = gymFaces(useGameVersion());
  return (
    <div className="cat-art gym-art">
      {/* 몬스터볼: 마우스를 올리고 있는 동안 잡을 때처럼 흔들림 */}
      <div className="gym-ball" aria-hidden="true">
        <span className="ball">
          <span className="lid" />
          <span className="base" />
          <span className="btn" />
        </span>
      </div>
      {/* 두 줄 (한 줄에 4명). 줄마다 대표 포켓몬이 가려지지 않는 간격으로 고르게 섭니다 */}
      <AceRows rows={[faces.slice(0, 4), faces.slice(4)]} size={66} className="gym" spacing="row" />
    </div>
  );
}

/* ---------- 대표 포켓몬과 함께 서기 ---------- */

/**
 * 위치 규칙: 챔피언 노간주와 불카모스의 모습을 기준으로, 모든 관장·사천왕에 같은 비율을 씁니다.
 * - 크기: 포켓몬은 인물과 같은 도트 배율의 0.89배 (포켓몬끼리 원래 크기 차이가 그대로 보임)
 * - 높이: 포켓몬 발이 인물이 실제로 보이는 키의 53% 높이
 * - 가로: 포켓몬 왼쪽 끝이 인물 가운데에서 포켓몬 폭의 18%만큼 왼쪽 (인물 오른쪽 어깨 뒤에 섬)
 * 인물 그림은 80×80 칸 안에 여백이 사람마다 달라서, 그림에서 실제로 보이는 부분을 재서 계산합니다.
 *
 * 인물은 마우스를 올려도 움직이지 않습니다. 처음부터 포켓몬이 들어갈 자리를 두고 고정 위치에 섭니다 (AceRows).
 */
const ACE_RULE = { scale: 0.89, lift: 0.53, overlap: 0.18 };
/** 포켓몬과 다음 인물 사이 최소 여백(px) */
const ACE_GAP = 6;

interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
  /** 그림 원래 크기 */
  width: number;
  height: number;
}

/** 그림의 줄(위에서부터 1px)마다 실제로 보이는 [왼쪽, 오른쪽+1]. 비어 있는 줄은 null */
type Rows = ([number, number] | null)[];

interface Shape {
  box: Box;
  rows: Rows;
}

/** 캔버스에 그린 그림에서 줄마다 보이는 범위를 모읍니다 (여러 장이면 합침). */
function addRows(rows: Rows, data: Uint8ClampedArray, w: number, h: number): void {
  for (let y = 0; y < h; y++) {
    let lo = -1;
    let hi = -1;
    for (let x = 0; x < w; x++) {
      if (data[(y * w + x) * 4 + 3] > 20) {
        if (lo < 0) lo = x;
        hi = x + 1;
      }
    }
    if (lo < 0) continue;
    const cur = rows[y];
    rows[y] = cur ? [Math.min(cur[0], lo), Math.max(cur[1], hi)] : [lo, hi];
  }
}

function shapeOf(rows: Rows, w: number, h: number): Shape {
  let left = w;
  let top = h;
  let right = 0;
  let bottom = 0;
  rows.forEach((r, y) => {
    if (!r) return;
    left = Math.min(left, r[0]);
    right = Math.max(right, r[1]);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y + 1);
  });
  if (right <= left) throw new Error("empty");
  return { box: { left, top, right, bottom, width: w, height: h }, rows };
}

const shapeCache = new Map<string, Promise<Shape>>();
function cached(key: string, make: () => Promise<Shape>): Promise<Shape> {
  const hit = shapeCache.get(key);
  if (hit) return hit;
  const job = make();
  job.catch(() => shapeCache.delete(key));
  shapeCache.set(key, job);
  return job;
}

/** 인물 그림(같은 사이트 PNG)의 윤곽 */
function trainerShape(src: string): Promise<Shape> {
  return cached(src, () => new Promise<Shape>((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const { naturalWidth: w, naturalHeight: h } = img;
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (!ctx) return reject(new Error("canvas"));
      ctx.drawImage(img, 0, 0);
      const rows: Rows = new Array(h).fill(null);
      addRows(rows, ctx.getImageData(0, 0, w, h).data, w, h);
      try {
        resolve(shapeOf(rows, w, h));
      } catch (e) {
        reject(e);
      }
    };
    img.onerror = () => reject(new Error("load"));
    img.src = src;
  }));
}

/** 브라우저의 그림 디코더(ImageDecoder, 크롬·엣지 등). 없으면 null */
interface FrameDecoder {
  tracks: { ready: Promise<void>; selectedTrack: { frameCount: number } | null };
  decode(o: { frameIndex: number }): Promise<{ image: CanvasImageSource & { displayWidth: number; displayHeight: number; close(): void } }>;
  close(): void;
}
type FrameDecoderClass = new (init: { data: ArrayBuffer; type: string }) => FrameDecoder;
const Decoder = (window as unknown as { ImageDecoder?: FrameDecoderClass }).ImageDecoder ?? null;

/**
 * 움직이는 포켓몬 그림(GIF)의 모든 프레임을 합친 윤곽 (날갯짓하는 순간까지 겹치지 않게).
 * 그림 디코더가 없는 브라우저에서는 실패하고, 그때는 사각형으로 계산합니다.
 */
function aceShape(src: string): Promise<Shape> {
  return cached(src, async () => {
    if (!Decoder) throw new Error("no ImageDecoder");
    const data = await (await fetch(src)).arrayBuffer();
    const dec = new Decoder({ data, type: "image/gif" });
    try {
      await dec.tracks.ready;
      const count = dec.tracks.selectedTrack?.frameCount ?? 1;
      let rows: Rows = [];
      let w = 0;
      let h = 0;
      let ctx: CanvasRenderingContext2D | null = null;
      for (let i = 0; i < count; i++) {
        const { image } = await dec.decode({ frameIndex: i });
        if (!ctx) {
          w = image.displayWidth;
          h = image.displayHeight;
          const canvas = document.createElement("canvas");
          canvas.width = w;
          canvas.height = h;
          ctx = canvas.getContext("2d", { willReadFrequently: true });
          rows = new Array(h).fill(null);
          if (!ctx) throw new Error("canvas");
        }
        ctx.clearRect(0, 0, w, h);
        ctx.drawImage(image, 0, 0);
        image.close();
        addRows(rows, ctx.getImageData(0, 0, w, h).data, w, h);
      }
      return shapeOf(rows, w, h);
    } finally {
      dec.close();
    }
  });
}

/** 화면에서 높이(인물 칸 바닥에서 위로 px)마다 보이는 [왼쪽, 오른쪽] (인물 가운데 기준) */
type Profile = Map<number, [number, number]>;

/** 그림 윤곽을 화면 크기·위치로 옮겨 높이마다의 범위로 바꿉니다. x0·bottom은 인물 가운데·칸 바닥 기준 */
function profileOf(shape: Shape, scale: number, x0: number, bottom: number): Profile {
  const out: Profile = new Map();
  const { rows, box } = shape;
  for (let y = 0; y < box.height; y++) {
    const r = rows[y];
    if (!r) continue;
    const y0 = Math.floor(bottom + (box.height - 1 - y) * scale);
    const y1 = Math.ceil(bottom + (box.height - y) * scale);
    for (let yy = y0; yy < y1; yy++) {
      const lo = x0 + r[0] * scale;
      const hi = x0 + r[1] * scale;
      const cur = out.get(yy);
      out.set(yy, cur ? [Math.min(cur[0], lo), Math.max(cur[1], hi)] : [lo, hi]);
    }
  }
  return out;
}

/** 인물 한 명의 배치 (모든 값은 인물 그림 칸 왼쪽 아래 기준 px) */
interface Pair {
  id: string;
  /** 인물이 실제로 보이는 왼쪽·가운데·오른쪽 */
  visLeft: number;
  center: number;
  visRight: number;
  /** 대표 포켓몬 (없으면 null) */
  ace: { src: string; left: number; bottom: number; width: number; height: number } | null;
  /** 인물·포켓몬 윤곽 (인물 가운데 기준). 포켓몬 윤곽을 못 구하면 aceProfile은 null */
  bodyProfile: Profile | null;
  aceProfile: Profile | null;
}

/**
 * 여러 인물의 대표 포켓몬(트레이너 상세 API 파티에서 레벨이 가장 높은 포켓몬)과 위치를 계산합니다.
 * 그림을 다 재기 전에는 null입니다.
 */
function usePairs(ids: readonly string[], size: number): Pair[] | null {
  const details = useApiAll<TrainerDetail>(ids.map((id) => `/trainers/${encodeURIComponent(id)}`));
  const srcs =
    details.status === "ok"
      ? details.data.map((d) => (d.party.length > 0 ? bwAnimatedUrl(d.party.reduce((a, b) => (b.level >= a.level ? b : a)).pokemon_id) : null))
      : null;
  const [bodies, setBodies] = useState<Record<string, Shape | "none">>({});
  const [aceSizes, setAceSizes] = useState<Record<string, { w: number; h: number } | "none">>({});
  const [aceShapes, setAceShapes] = useState<Record<string, Shape | "none">>({});
  const idsKey = ids.join("|");
  const srcKey = srcs?.join("|") ?? "";

  useEffect(() => {
    let alive = true;
    for (const id of idsKey.split("|")) {
      trainerShape(pngOf(id)).then(
        (b) => alive && setBodies((cur) => ({ ...cur, [id]: b })),
        () => alive && setBodies((cur) => ({ ...cur, [id]: "none" })),
      );
    }
    return () => {
      alive = false;
    };
  }, [idsKey]);

  useEffect(() => {
    if (!srcKey) return;
    let alive = true;
    for (const src of srcKey.split("|").filter(Boolean)) {
      const img = new Image();
      img.onload = () => alive && setAceSizes((cur) => ({ ...cur, [src]: { w: img.naturalWidth, h: img.naturalHeight } }));
      img.onerror = () => alive && setAceSizes((cur) => ({ ...cur, [src]: "none" }));
      img.src = src;
      aceShape(src).then(
        (sh) => alive && setAceShapes((cur) => ({ ...cur, [src]: sh })),
        () => alive && setAceShapes((cur) => ({ ...cur, [src]: "none" })),
      );
    }
    return () => {
      alive = false;
    };
  }, [srcKey]);

  if (!srcs) return null;
  const pairs: Pair[] = [];
  for (let i = 0; i < ids.length; i++) {
    const body = bodies[ids[i]];
    const src = srcs[i];
    const aceSize = src ? aceSizes[src] : "none";
    const aceSh = src ? aceShapes[src] : "none";
    if (body === undefined || aceSize === undefined || aceSh === undefined) return null; // 아직 재는 중
    // 인물 그림이 없으면(첫 글자 타일) 칸 가운데를 기준으로 둡니다
    const b: Box = body === "none" ? { left: 0, top: 0, right: 80, bottom: 80, width: 80, height: 80 } : body.box;
    const k = size / b.width; // 인물 도트 배율
    const center = ((b.left + b.right) / 2) * k;
    let ace: Pair["ace"] = null;
    let aceProfile: Profile | null = null;
    if (src && aceSize !== "none" && body !== "none") {
      const scale = ACE_RULE.scale * k;
      const width = aceSize.w * scale;
      const height = aceSize.h * scale;
      const left = center - ACE_RULE.overlap * width;
      const bottom = (b.height - b.bottom) * k + ACE_RULE.lift * (b.bottom - b.top) * k;
      ace = { src, width, height, left, bottom };
      if (aceSh !== "none") aceProfile = profileOf(aceSh, scale, left - center, bottom);
    }
    const bodyProfile = body === "none" ? null : profileOf(body, k, -center, 0);
    pairs.push({ id: ids[i], visLeft: b.left * k, center, visRight: b.right * k, ace, bodyProfile, aceProfile });
  }
  return pairs;
}

/**
 * 두 사람(a 다음 b) 사이에 필요한 가운데끼리 거리.
 * 윤곽을 알면 높이마다 "a의 몸·포켓몬 오른쪽 끝"과 "b의 몸·포켓몬 왼쪽 끝"을 비교해 실제로 닿는 높이만 벌리고,
 * 모르면 사각형(보이는 범위)으로 계산합니다.
 */
function gapBetween(a: Pair, b: Pair): number {
  const rect = () => Math.max(a.visRight, a.ace ? a.ace.left + a.ace.width : 0) - a.center + ACE_GAP + (b.center - b.visLeft);
  if (!a.bodyProfile || !b.bodyProfile || (a.ace && !a.aceProfile) || (b.ace && !b.aceProfile)) return rect();
  const front: Profile = new Map(a.bodyProfile);
  for (const [y, r] of a.aceProfile ?? []) {
    const cur = front.get(y);
    front.set(y, cur ? [Math.min(cur[0], r[0]), Math.max(cur[1], r[1])] : r);
  }
  const back: Profile = new Map(b.bodyProfile);
  for (const [y, r] of b.aceProfile ?? []) {
    const cur = back.get(y);
    back.set(y, cur ? [Math.min(cur[0], r[0]), Math.max(cur[1], r[1])] : r);
  }
  let need = 0;
  for (const [y, f] of front) {
    const k = back.get(y);
    if (k) need = Math.max(need, f[1] - k[0] + ACE_GAP);
  }
  // 몸끼리도 너무 붙지 않게 (보이는 몸 폭의 절반씩 + 여백)
  return Math.max(need, (a.visRight - a.center) + ACE_GAP + (b.center - b.visLeft));
}

/** 인물 한 명 + 대표 포켓몬. 카드에 마우스를 올리면 포켓몬만 오른쪽 어깨 뒤로 그림자처럼 올라와 색을 되찾습니다. */
function AceFigure({ pair, id, size, order, x, className, children }: { pair: Pair | null; id: string; size: number; order: number; x?: number; className: string; children?: ReactNode }) {
  const [failed, setFailed] = useState(false);
  const ace = pair?.ace;
  return (
    <span className={className} style={{ "--i": order, left: x === undefined ? undefined : `calc(50% + ${x}px)` } as CSSProperties}>
      {ace && !failed && (
        <img className="ace" src={ace.src} alt="" style={{ left: ace.left, bottom: ace.bottom, width: ace.width, height: ace.height }} onError={() => setFailed(true)} />
      )}
      <Sprite id={id} size={size} />
      {children}
    </span>
  );
}

/**
 * 인물을 고정 위치에 세웁니다 (마우스를 올려도 움직이지 않고 포켓몬만 나옴).
 * 이웃끼리 겹치지 않는 최소 거리는 그림 윤곽을 높이마다 비교해 구합니다 (gapBetween).
 * - spacing "row"(관장): 줄마다 그 줄에서 가장 큰 값으로 같은 간격 (윗줄은 좁게, 아랫줄은 넓게 → 몬스터볼 아래 피라미드 모양)
 * - spacing "even"(사천왕): 모든 줄에서 가장 큰 값으로 같은 간격
 * 줄은 포켓몬을 빼고 인물 가운데끼리 카드 가운데에 좌우 대칭으로 맞춥니다.
 */
function AceRows({
  rows,
  size,
  className,
  spacing,
  firstOrder = 0,
  extra,
}: {
  rows: readonly (readonly string[])[];
  size: number;
  className: string;
  spacing: "row" | "even";
  firstOrder?: number;
  extra?: ReactNode;
}) {
  const pairs = usePairs(rows.flat(), size);
  const byId = new Map((pairs ?? []).map((p) => [p.id, p]));
  const gapOf = gapBetween;
  let even = 0;
  if (pairs) {
    for (const row of rows) {
      for (let i = 0; i + 1 < row.length; i++) even = Math.max(even, gapOf(byId.get(row[i]) as Pair, byId.get(row[i + 1]) as Pair));
    }
  }
  let order = firstOrder;
  return (
    <>
      {rows.map((row, r) => {
        // 인물 가운데 위치 (첫 사람 = 0), 같은 간격
        let step = size * 1.15; // 재기 전 임시 간격
        if (pairs) {
          step = spacing === "even" ? even : 0;
          if (spacing === "row") for (let i = 0; i + 1 < row.length; i++) step = Math.max(step, gapOf(byId.get(row[i]) as Pair, byId.get(row[i + 1]) as Pair));
        }
        const centers = row.map((_, i) => i * step);
        // 가운데 맞추기: 인물 가운데끼리 좌우 대칭
        const mid = (centers[0] + centers[centers.length - 1]) / 2;
        return (
          <div key={r} className={`ace-row ${className}-row`} style={{ height: size }}>
            {row.map((id, j) => {
              const pair = byId.get(id) ?? null;
              const x = centers[j] - mid - (pair ? pair.center : size / 2);
              const o = order++;
              return (
                <AceFigure key={id} pair={pair} id={id} size={size} order={o} x={x} className={`${className}-slot`}>
                  {extra}
                </AceFigure>
              );
            })}
          </div>
        );
      })}
    </>
  );
}

/** 챔피언 한 명 (가운데에 서고, 포켓몬은 오른쪽 어깨 뒤로 넘쳐 나옴) */
function ChampionFigure({ id, size, order }: { id: string; size: number; order: number }) {
  const pairs = usePairs([id], size);
  return <AceFigure pair={pairs?.[0] ?? null} id={id} size={size} order={order} className="champ" />;
}

function EliteArt() {
  return (
    <div className="cat-art elite-art">
      <ChampionFigure id={CHAMPION_ID} size={128} order={ELITE_FACES.length + 1} />
      <AceRows rows={[ELITE_FACES]} size={76} className="elite" spacing="even" extra={<span className="door-light" aria-hidden="true" />} />
    </div>
  );
}

/** 플라스마단 마크 뒤에 그림자처럼 비치는 인물. 그림 파일이 없으면 그리지 않습니다. */
function PlasmaGhost({ id, side }: { id: string; side: "left" | "right" }) {
  const [failed, setFailed] = useState(false);
  if (failed) return null;
  return <img className={`plasma-ghost ${side}`} src={pngOf(id)} alt="" onError={() => setFailed(true)} />;
}

function PlasmaArt() {
  return (
    <div className="cat-art plasma-art">
      {/* 마우스를 올리면 마크 뒤로 왼쪽에 게치스, 오른쪽에 N이 흐릿한 그림자처럼 비칩니다 (마크에 가려짐) */}
      <PlasmaGhost id="ghetsis" side="left" />
      <PlasmaGhost id="n" side="right" />
      <span className="emblem">
        <span className="glow" aria-hidden="true" />
        <img className="still" src={emblemPng} alt="" />
        <img className="moving" src={emblemGif} alt="" />
      </span>
    </div>
  );
}

const CATEGORIES: readonly { key: string; title: string; sub: string; path: string; art: ReactNode }[] = [
  { key: "gym", title: "관장", sub: "하나지방 체육관 8곳 · 배지 8개", path: "/trainers/gym", art: <GymArt /> },
  { key: "elite", title: "사천왕 및 챔피언", sub: "포켓몬리그 · 사천왕 4명과 챔피언", path: "/trainers/elite", art: <EliteArt /> },
  { key: "plasma", title: "플라스마단", sub: "게치스 · N", path: "/trainers/plasma", art: <PlasmaArt /> },
];

export function TrainerCategoryPage() {
  const navigate = useNavigate();

  return (
    <DesignFrame>
      <DesignTopbar backTo="/" backLabel="메인" />
      <div className="cat-page">
        <section className="panel cat-panel">
          <div className="ph">
            트레이너 정보<span className="sub">상대를 골라 파티와 상성을 확인하세요</span>
          </div>
          <div className="cat-stage">
            {CATEGORIES.map((c) => (
              <button key={c.key} type="button" className={`cat-card ${c.key}`} onClick={() => navigate(c.path)}>
                {c.art}
                <span className="cat-label">
                  <b>{c.title}</b>
                  <small>{c.sub}</small>
                </span>
              </button>
            ))}
          </div>
        </section>
      </div>
    </DesignFrame>
  );
}
