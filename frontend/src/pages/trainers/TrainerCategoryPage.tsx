import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { useApi, type TrainerDetail, type TrainerSummary } from "../../api/client";
import { bwAnimatedUrl } from "../../lib/pokemon";
import { DesignFrame, DesignTopbar } from "../../components/DesignFrame";
import { CHAMPION_ID, forVersion, TRAINER_IMAGE_BASE } from "../../config/trainerGroups";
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

/** 체육관 순서대로 카드에 세울 관장 (1번은 세 쌍둥이 중 덴트, 8번은 고른 버전의 관장) */
const GYM_FACES: readonly string[] = ["cilan", "lenora", "burgh", "elesa", "clay", "skyla", "brycen", forVersion(["drayden", "iris"])[0]];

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
  const faces = GYM_FACES;
  // 관장 카드의 두 줄 (한 줄에 4명)
  const rows = [faces.slice(0, 4), faces.slice(4)];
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
      {rows.map((row, r) => (
        <div key={r} className="gym-row">
          {row.map((id, j) => (
            <AceSlot key={id} id={id} size={64} order={r * 4 + j} className="gym-slot" />
          ))}
        </div>
      ))}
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
 */
const ACE_RULE = { scale: 0.89, lift: 0.53, overlap: 0.18 };

interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
  /** 그림 원래 크기 */
  width: number;
  height: number;
}

const boxCache = new Map<string, Promise<Box>>();

/** 그림에서 실제로 보이는 부분(투명 여백 제외)의 범위. 같은 사이트 그림이라 캔버스로 읽을 수 있습니다. */
function visibleBox(src: string): Promise<Box> {
  const hit = boxCache.get(src);
  if (hit) return hit;
  const job = new Promise<Box>((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const { naturalWidth: w, naturalHeight: h } = img;
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (!ctx) return reject(new Error("canvas"));
      ctx.drawImage(img, 0, 0);
      const data = ctx.getImageData(0, 0, w, h).data;
      let left = w;
      let top = h;
      let right = 0;
      let bottom = 0;
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          if (data[(y * w + x) * 4 + 3] > 20) {
            left = Math.min(left, x);
            right = Math.max(right, x + 1);
            top = Math.min(top, y);
            bottom = Math.max(bottom, y + 1);
          }
        }
      }
      if (right <= left) return reject(new Error("empty"));
      resolve({ left, top, right, bottom, width: w, height: h });
    };
    img.onerror = () => reject(new Error("load"));
    img.src = src;
  });
  job.catch(() => boxCache.delete(src));
  boxCache.set(src, job);
  return job;
}

interface AceLayout {
  src: string;
  width: number;
  height: number;
  left: number;
  bottom: number;
  /** 인물 + 포켓몬이 차지하는 폭 */
  slotWidth: number;
}

/** 대표 포켓몬(트레이너 상세 API 파티에서 레벨이 가장 높은 포켓몬)과 그 위치 */
function useAceLayout(trainerId: string, size: number): AceLayout | null {
  const detail = useApi<TrainerDetail>(`/trainers/${trainerId}`);
  const ace = detail.status === "ok" && detail.data.party.length > 0 ? detail.data.party.reduce((a, b) => (b.level >= a.level ? b : a)) : null;
  const src = ace ? bwAnimatedUrl(ace.pokemon_id) : null;
  const [trainerBox, setTrainerBox] = useState<Box | null>(null);
  const [aceSize, setAceSize] = useState<{ src: string; w: number; h: number } | null>(null);

  useEffect(() => {
    let alive = true;
    visibleBox(pngOf(trainerId)).then(
      (b) => alive && setTrainerBox(b),
      () => alive && setTrainerBox(null),
    );
    return () => {
      alive = false;
    };
  }, [trainerId]);

  useEffect(() => {
    if (!src) return;
    let alive = true;
    const img = new Image();
    img.onload = () => alive && setAceSize({ src, w: img.naturalWidth, h: img.naturalHeight });
    img.src = src;
    return () => {
      alive = false;
    };
  }, [src]);

  if (!src || !trainerBox || !aceSize || aceSize.src !== src) return null;
  const k = size / trainerBox.width; // 인물 도트 배율
  const scale = ACE_RULE.scale * k;
  const width = aceSize.w * scale;
  const height = aceSize.h * scale;
  const centerX = ((trainerBox.left + trainerBox.right) / 2) * k;
  const visibleHeight = (trainerBox.bottom - trainerBox.top) * k;
  const left = centerX - ACE_RULE.overlap * width;
  const bottom = (trainerBox.height - trainerBox.bottom) * k + ACE_RULE.lift * visibleHeight;
  return { src, width, height, left, bottom, slotWidth: Math.max(size, left + width) };
}

/**
 * 인물 한 명과 대표 포켓몬. 카드에 마우스를 올리면 포켓몬이 인물 오른쪽 어깨 뒤로 그림자처럼 올라와 색을 되찾습니다.
 * fit이면 마우스를 올렸을 때 칸 폭을 포켓몬까지 넓혀 옆 사람과 겹치지 않게 합니다. 평소에는 인물 폭만큼 고르게 붙어 있다가
 * 포켓몬이 나오면서 벌어집니다 (챔피언은 가운데에 서도록 넓히지 않음).
 */
function AceSlot({
  id,
  size,
  order,
  className,
  fit = true,
  children,
}: {
  id: string;
  size: number;
  order: number;
  className: string;
  fit?: boolean;
  children?: ReactNode;
}) {
  const layout = useAceLayout(id, size);
  const [failed, setFailed] = useState(false);
  const style = { "--i": order, "--w0": `${size}px`, "--w1": `${Math.round(layout?.slotWidth ?? size)}px` } as CSSProperties;
  return (
    <span className={fit ? `${className} ace-fit` : className} style={style}>
      {layout && !failed && (
        <img
          className="ace"
          src={layout.src}
          alt=""
          style={{ left: layout.left, bottom: layout.bottom, width: layout.width, height: layout.height }}
          onError={() => setFailed(true)}
        />
      )}
      <Sprite id={id} size={size} />
      {children}
    </span>
  );
}

function EliteArt() {
  return (
    <div className="cat-art elite-art">
      <AceSlot id={CHAMPION_ID} size={128} order={ELITE_FACES.length + 1} className="champ" fit={false} />
      <div className="elite-row">
        {ELITE_FACES.map((id, i) => (
          <AceSlot key={id} id={id} size={76} order={i} className="elite-slot">
            <span className="door-light" aria-hidden="true" />
          </AceSlot>
        ))}
      </div>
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
