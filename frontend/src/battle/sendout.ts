/**
 * 내보내기·돌려보내기 연출 (블랙·화이트 트레이너 배틀 참고).
 * - 상대 트레이너 퇴장: 시작 때 서 있던 관장 그림이 오른쪽 화면 밖으로 빠짐
 * - 내보내기: 몬스터볼이 화면 밖에서 포물선으로 날아와(상대는 오른쪽 위, 나는 왼쪽 아래) 단상 위에서 열림
 *   → 흰 빛과 반짝이 → 포켓몬이 흰 실루엣으로 작게 나타나 커지며 색이 돌아옴
 * - 돌려보내기: 빨간 고리가 조여들고 포켓몬이 작아져 빨간 빛 덩어리로 모인 뒤, 그 빛이 트레이너 쪽 화면 밖으로 날아감
 *   (도트 그림 src/data/battle/fx/recall-*.png, 직접 그림)
 * 볼과 흰 빛은 CSS(battle.css의 .bt-sball, .bt-glow, .bt-spark)로 그리고, 소리는 코드로 합성합니다(파일 없음).
 */
import orbUrl from "../data/battle/fx/recall-orb.png";
import ringUrl from "../data/battle/fx/recall-ring.png";
import sparkUrl from "../data/battle/fx/recall-spark.png";
import { getAudioContext, SOUND_VOLUME } from "../sound";
import { animate, centerOf, type Point } from "./effects";
import type { Side } from "./events";

const sleep = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));

const BALL = 30;

function piece(stage: HTMLElement, className: string, at: Point, size: number): HTMLSpanElement {
  const el = document.createElement("span");
  el.className = className;
  el.style.width = `${size}px`;
  el.style.height = `${size}px`;
  el.style.left = `${at.x - size / 2}px`;
  el.style.top = `${at.y - size / 2}px`;
  stage.append(el);
  return el;
}

/* ---------- 합성 효과음 ---------- */

function tone(type: OscillatorType, from: number, to: number, seconds: number, volume: number, delay = 0): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  const t = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(from, t);
  osc.frequency.exponentialRampToValueAtTime(to, t + seconds);
  gain.gain.setValueAtTime(volume * SOUND_VOLUME, t);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + seconds);
  osc.connect(gain).connect(ctx.destination);
  osc.start(t);
  osc.stop(t + seconds + 0.02);
}

function whoosh(seconds: number, volume: number): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * seconds), ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * Math.sin((Math.PI * i) / data.length);
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = "bandpass";
  filter.frequency.setValueAtTime(700, ctx.currentTime);
  filter.frequency.exponentialRampToValueAtTime(2600, ctx.currentTime + seconds);
  const gain = ctx.createGain();
  gain.gain.value = volume * SOUND_VOLUME;
  src.connect(filter).connect(gain).connect(ctx.destination);
  src.start();
}

const sfx = {
  throw: () => whoosh(0.4, 0.9),
  open: () => {
    tone("square", 500, 1500, 0.1, 0.25);
    tone("triangle", 1500, 760, 0.28, 0.4, 0.06);
  },
  recall: () => {
    tone("sine", 1200, 300, 0.45, 0.35);
    tone("triangle", 2400, 900, 0.3, 0.15, 0.05);
  },
  slide: () => whoosh(0.22, 0.5),
};

/* ---------- 연출 ---------- */

/** 시작 때 서 있던 상대 트레이너가 오른쪽 화면 밖으로 빠집니다. */
export async function trainerExit(trainer: HTMLElement): Promise<void> {
  sfx.slide();
  await animate(trainer, [{ transform: "translateX(0)", opacity: 1 }, { transform: "translateX(420px)", opacity: 0.6 }], {
    duration: 420,
    easing: "ease-in",
  });
}

/** 그림이 다 받아질 때까지 잠깐 기다립니다 (교체한 포켓몬 GIF). */
async function loaded(img: HTMLImageElement): Promise<void> {
  if (img.complete && img.naturalWidth > 0) return;
  await Promise.race([img.decode().catch(() => undefined), sleep(700)]);
}

/** 볼이 떨어져 열릴 자리: 포켓몬 그림의 가운데 아래쪽 */
function landing(stage: HTMLElement, img: HTMLImageElement, pad: HTMLElement): Point {
  const p = centerOf(pad, stage);
  const x = img.offsetWidth > 0 ? centerOf(img, stage).x : p.x;
  return { x, y: p.y - 34 };
}

/**
 * 몬스터볼을 던져 포켓몬을 내보냅니다. img는 이미 새 포켓몬 그림이어야 합니다(보이지 않는 상태).
 * 끝나면 img가 보이는 상태로 남습니다. 반환된 함수를 부르면 연출용 스타일을 정리합니다
 * (화면 상태를 "보임"으로 바꾼 뒤에 불러야 깜박이지 않습니다).
 */
export async function sendOut(stage: HTMLElement, img: HTMLImageElement, pad: HTMLElement, side: Side): Promise<() => void> {
  await loaded(img);
  const to = landing(stage, img, pad);
  const from: Point = side === "e" ? { x: stage.offsetWidth + 40, y: 40 } : { x: -40, y: stage.offsetHeight - 60 };
  const top = Math.min(from.y, to.y) - 110;
  const spin = side === "e" ? -1 : 1;

  // 1) 포물선으로 날아오는 볼 (돌면서)
  const ball = piece(stage, "bt-sball", { x: 0, y: 0 }, BALL);
  ball.style.left = `${-BALL / 2}px`;
  ball.style.top = `${-BALL / 2}px`;
  sfx.throw();
  const frames: Keyframe[] = [];
  for (let i = 0; i <= 10; i++) {
    const t = i / 10;
    const x = from.x + (to.x - from.x) * t;
    const y = (1 - t) * (1 - t) * from.y + 2 * (1 - t) * t * top + t * t * to.y;
    frames.push({ transform: `translate(${x}px, ${y}px) rotate(${spin * 720 * t}deg)` });
  }
  await animate(ball, frames, { duration: 520, easing: "linear" });

  // 2) 볼이 열리며 흰 빛과 반짝이
  sfx.open();
  void animate(ball, [{ transform: `translate(${to.x}px, ${to.y}px) scale(1)`, opacity: 1 }, { transform: `translate(${to.x}px, ${to.y}px) scale(1.7)`, opacity: 0 }], {
    duration: 200,
  }).then(() => ball.remove());
  const glow = piece(stage, "bt-glow white", to, 150);
  void animate(glow, [{ transform: "scale(.1)", opacity: 0 }, { transform: "scale(1)", opacity: 1, offset: 0.35 }, { transform: "scale(1.35)", opacity: 0 }], {
    duration: 480,
    easing: "ease-out",
  }).then(() => glow.remove());
  for (let i = 0; i < 8; i++) {
    const s = piece(stage, "bt-spark", to, 16);
    const a = (i / 8) * Math.PI * 2;
    const d = 70 + (i % 2) * 20;
    void animate(
      s,
      [
        { transform: "translate(0,0) scale(.4) rotate(0deg)", opacity: 1 },
        { transform: `translate(${Math.cos(a) * d}px, ${Math.sin(a) * d * 0.8}px) scale(1.1) rotate(90deg)`, opacity: 1, offset: 0.7 },
        { transform: `translate(${Math.cos(a) * d * 1.15}px, ${Math.sin(a) * d * 0.9}px) scale(.5) rotate(140deg)`, opacity: 0 },
      ],
      { duration: 560, delay: 30, easing: "ease-out" },
    ).then(() => s.remove());
  }
  await sleep(70);

  // 3) 흰 실루엣으로 작게 나타나 커지며 색이 돌아옴
  img.style.transition = "none";
  const grow = img.animate(
    [
      { opacity: 1, transform: "scale(.2)", filter: "brightness(0) invert(1)" },
      { opacity: 1, transform: "scale(1.08)", filter: "brightness(0) invert(1)", offset: 0.6 },
      { opacity: 1, transform: "scale(1)", filter: "none" },
    ],
    { duration: 430, easing: "ease-out", fill: "forwards" },
  );
  await grow.finished.catch(() => undefined);
  return () => {
    grow.cancel();
    img.style.transition = "";
  };
}

/* ---------- 도트 이펙트 (src/data/battle/fx/, 직접 그린 그림을 3~4배로 키워 씀) ---------- */

interface DotSheet {
  url: string;
  cell: number;
  frames: number;
}
const ORB: DotSheet = { url: orbUrl, cell: 32, frames: 8 };
const RING: DotSheet = { url: ringUrl, cell: 48, frames: 6 };
const SPARK: DotSheet = { url: sparkUrl, cell: 9, frames: 4 };

/** 도트 그림 한 장을 무대에 붙입니다. frame은 처음 보여 줄 칸입니다. */
function dot(stage: HTMLElement, sheet: DotSheet, at: Point, scale: number, frame = 0): HTMLSpanElement {
  const size = sheet.cell * scale;
  const el = piece(stage, "bt-dot", at, size);
  el.style.backgroundImage = `url(${sheet.url})`;
  el.style.backgroundSize = `${sheet.cell * sheet.frames * scale}px ${size}px`;
  el.style.backgroundPosition = `${-frame * size}px 0`;
  return el;
}

/** from~to 칸을 차례로 넘깁니다(끊어지는 도트 움직임). 끝나면 to 칸에 멈춥니다. */
function frames(el: HTMLElement, from: number, to: number, duration: number, iterations = 1): Promise<void> {
  const size = el.offsetWidth;
  el.style.backgroundPosition = `${-to * size}px 0`;
  return animate(el, [{ backgroundPosition: `${-from * size}px 0` }, { backgroundPosition: `${-(to + 1) * size}px 0` }], {
    duration,
    iterations,
    easing: `steps(${to - from + 1}, end)`,
    fill: "none",
  });
}

/**
 * 포켓몬을 볼로 돌려보냅니다 (도트 이펙트). 끝나면 img가 안 보이는 상태로 남습니다.
 * 1) 빨간 고리가 포켓몬을 감싸며 조여들고 포켓몬이 빨갛게 깜박임
 * 2) 포켓몬이 끊어지듯 작아지며 가운데 빨간 빛 덩어리가 커짐, 빛 알갱이가 빨려 들어감
 * 3) 빛 덩어리가 트레이너 쪽(나: 왼쪽 아래, 상대: 오른쪽 위) 화면 밖으로 날아가며 알갱이 꼬리를 남김
 * 반환된 함수는 화면 상태를 "숨김"으로 바꾼 뒤에 불러 연출용 스타일을 정리합니다.
 */
export async function recall(stage: HTMLElement, img: HTMLImageElement, side: Side): Promise<() => void> {
  const at = centerOf(img, stage);
  const scale = side === "p" ? 4 : 3;
  sfx.recall();
  img.style.transition = "none";

  // 1) 조여드는 고리 + 빨간 깜박임
  const ring = dot(stage, RING, at, scale + 1);
  void frames(ring, 0, 5, 360).then(() => ring.remove());
  const red = "brightness(.55) sepia(1) saturate(9) hue-rotate(-38deg) brightness(1.5)";
  const shrink = img.animate(
    [
      { opacity: 1, transform: "scale(1)", filter: "none", transformOrigin: "50% 50%" },
      { opacity: 1, transform: "scale(1)", filter: red, offset: 0.15 },
      { opacity: 1, transform: "scale(1)", filter: "none", offset: 0.25 },
      { opacity: 1, transform: "scale(1)", filter: red, offset: 0.35 },
      { opacity: 1, transform: "scale(1)", filter: red, offset: 0.4 },
      { opacity: 0, transform: "scale(0)", filter: red, transformOrigin: "50% 50%" },
    ],
    // 뒤쪽 작아지는 부분도 끊어지게(도트 느낌) 단계로 움직입니다.
    { duration: 640, easing: "steps(8, end)", fill: "forwards" },
  );
  await sleep(250);

  // 2) 빛 덩어리가 커지고 알갱이가 빨려 들어감
  const orb = dot(stage, ORB, at, scale - 1);
  void frames(orb, 0, 3, 280).then(() => frames(orb, 4, 7, 260, 2));
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const d = 70 + (i % 2) * 24;
    const s = dot(stage, SPARK, at, 3);
    void frames(s, 0, 3, 240, 2);
    void animate(
      s,
      [
        { transform: `translate(${Math.cos(a) * d}px, ${Math.sin(a) * d}px)`, opacity: 1 },
        { transform: `translate(${Math.cos(a + 0.8) * d * 0.5}px, ${Math.sin(a + 0.8) * d * 0.5}px)`, opacity: 1, offset: 0.6 },
        { transform: "translate(0,0)", opacity: 0 },
      ],
      { duration: 460, delay: i * 25, easing: "steps(6, end)" },
    ).then(() => s.remove());
  }
  await shrink.finished.catch(() => undefined);
  await sleep(220);

  // 3) 화면 밖으로 날아가며 알갱이 꼬리
  const out: Point = side === "p" ? { x: -60, y: stage.offsetHeight + 40 } : { x: stage.offsetWidth + 60, y: -40 };
  const fly = 300;
  for (let k = 1; k <= 5; k++) {
    window.setTimeout(() => {
      const t = k / 6;
      const s = dot(stage, SPARK, { x: at.x + (out.x - at.x) * t, y: at.y + (out.y - at.y) * t }, 3, 2);
      void frames(s, 2, 3, 200).then(() => s.remove());
    }, (fly * k) / 6);
  }
  await animate(orb, [{ transform: "translate(0,0)" }, { transform: `translate(${out.x - at.x}px, ${out.y - at.y}px)` }], {
    duration: fly,
    easing: "steps(10, end)",
  });
  orb.remove();
  return () => {
    shrink.cancel();
    img.style.transition = "";
  };
}
