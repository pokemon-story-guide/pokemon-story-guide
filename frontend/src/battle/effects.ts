/**
 * 기술 이펙트. 기술의 분류(물리·특수·변화) × 타입(17종)으로 모양을 정합니다.
 * - 물리: 쓰는 포켓몬이 상대 쪽으로 돌진 → 맞는 자리에서 타입 색 충격파와 입자가 터짐
 * - 특수: 쓰는 포켓몬에서 상대에게 타입 입자가 줄지어 날아감 → 맞는 자리에서 터짐
 * - 변화: 대상(자기 자신 또는 상대) 주위로 고리가 퍼지고 입자가 떠오름
 * 화면(무대) 요소 안에 잠깐 요소를 만들었다가 지웁니다. 위치는 레이아웃 좌표(offset)라 DesignFrame 축소와 상관없습니다.
 */

export type MoveCategory = "Physical" | "Special" | "Status";

type Shape = "flame" | "drop" | "bolt" | "leaf" | "shard" | "orb" | "star" | "rock" | "wisp" | "bubble" | "ring" | "slash" | "dot";

interface Look {
  color: string;
  glow: string;
  shape: Shape;
  /** 무대 전체 효과 (번쩍임·흔들림·어두워짐) */
  stage?: "flash" | "shake" | "dark";
}

const LOOKS: Record<string, Look> = {
  normal: { color: "#ffffff", glow: "#d8d8c0", shape: "star" },
  fire: { color: "#ffb347", glow: "#ff5a1f", shape: "flame" },
  water: { color: "#8ec5ff", glow: "#2f6fe0", shape: "drop" },
  electric: { color: "#fff27a", glow: "#f5c400", shape: "bolt", stage: "flash" },
  grass: { color: "#9be36b", glow: "#3f9a2a", shape: "leaf" },
  ice: { color: "#e2fbff", glow: "#5fc2d8", shape: "shard" },
  fighting: { color: "#ffd0b0", glow: "#c0392b", shape: "star", stage: "shake" },
  poison: { color: "#d99be0", glow: "#8a3d96", shape: "bubble" },
  ground: { color: "#e6c27a", glow: "#9a7230", shape: "rock", stage: "shake" },
  flying: { color: "#e8e2ff", glow: "#8f7be6", shape: "slash" },
  psychic: { color: "#ffb0cf", glow: "#e8487f", shape: "ring" },
  bug: { color: "#d8e86a", glow: "#7f9418", shape: "dot" },
  rock: { color: "#d8c890", glow: "#8a7430", shape: "rock", stage: "shake" },
  ghost: { color: "#c6b2ff", glow: "#5b4a8e", shape: "wisp", stage: "dark" },
  dragon: { color: "#b9a4ff", glow: "#5a2fe0", shape: "orb" },
  dark: { color: "#b8a898", glow: "#2a221c", shape: "slash", stage: "dark" },
  steel: { color: "#ffffff", glow: "#8f8fb0", shape: "shard", stage: "flash" },
};

const lookOf = (type: string) => LOOKS[type] ?? LOOKS.normal;

const sleep = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));

export interface Point {
  x: number;
  y: number;
}

/** 요소 가운데 좌표 (무대 기준, 축소 전 좌표) */
export function centerOf(el: HTMLElement, stage: HTMLElement): Point {
  let x = el.offsetWidth / 2;
  let y = el.offsetHeight / 2;
  let node: HTMLElement | null = el;
  while (node && node !== stage) {
    x += node.offsetLeft;
    y += node.offsetTop;
    node = node.offsetParent as HTMLElement | null;
  }
  return { x, y };
}

/** 입자 하나를 만듭니다. 모양은 CSS(.fx-<shape>)가 그립니다. */
function particle(stage: HTMLElement, look: Look, at: Point, size: number): HTMLSpanElement {
  const el = document.createElement("span");
  el.className = `fx fx-${look.shape}`;
  el.style.setProperty("--fx-c", look.color);
  el.style.setProperty("--fx-g", look.glow);
  el.style.width = `${size}px`;
  el.style.height = `${size}px`;
  el.style.left = `${at.x - size / 2}px`;
  el.style.top = `${at.y - size / 2}px`;
  stage.append(el);
  return el;
}

export function animate(el: Element, frames: Keyframe[], options: KeyframeAnimationOptions): Promise<void> {
  const anim = el.animate(frames, { fill: "forwards", ...options });
  return anim.finished.then(
    () => undefined,
    () => undefined,
  );
}

/** 맞는 자리에서 터지는 효과: 충격파 고리 + 사방으로 퍼지는 입자 */
async function burst(stage: HTMLElement, look: Look, at: Point, power: number): Promise<void> {
  const ring = particle(stage, { ...look, shape: "ring" }, at, 40);
  const count = 8 + Math.round(power * 4);
  const parts = Array.from({ length: count }, (_, i) => {
    const el = particle(stage, look, at, 14 + Math.random() * 12);
    const angle = (i / count) * Math.PI * 2 + Math.random() * 0.4;
    const dist = 50 + Math.random() * 50 * (0.6 + power);
    return animate(
      el,
      [
        { transform: "translate(0,0) scale(0.4) rotate(0deg)", opacity: 1 },
        { transform: `translate(${Math.cos(angle) * dist}px, ${Math.sin(angle) * dist}px) scale(1.1) rotate(${(Math.random() - 0.5) * 240}deg)`, opacity: 0 },
      ],
      { duration: 420 + Math.random() * 180, easing: "cubic-bezier(.2,.7,.3,1)" },
    ).then(() => el.remove());
  });
  const ringAnim = animate(ring, [{ transform: "scale(0.3)", opacity: 0.9 }, { transform: `scale(${3 + power * 2})`, opacity: 0 }], {
    duration: 380,
    easing: "ease-out",
  }).then(() => ring.remove());
  await Promise.all([ringAnim, ...parts]);
}

/** 무대 전체 효과 */
function stageEffect(stage: HTMLElement, kind: Look["stage"]): void {
  if (!kind) return;
  if (kind === "shake") {
    void animate(stage, [{ transform: "translate(0,0)" }, { transform: "translate(-8px,4px)" }, { transform: "translate(8px,-4px)" }, { transform: "translate(-5px,2px)" }, { transform: "translate(0,0)" }], {
      duration: 320,
      fill: "none",
    });
    return;
  }
  const veil = document.createElement("span");
  veil.className = kind === "flash" ? "fx-veil flash" : "fx-veil dark";
  stage.append(veil);
  void animate(veil, kind === "flash" ? [{ opacity: 0 }, { opacity: 0.85 }, { opacity: 0 }, { opacity: 0.6 }, { opacity: 0 }] : [{ opacity: 0 }, { opacity: 0.55 }, { opacity: 0.55 }, { opacity: 0 }], {
    duration: kind === "flash" ? 360 : 700,
  }).then(() => veil.remove());
}

/**
 * 기술 이펙트를 재생합니다.
 * @param stage 무대 요소 (position: relative)
 * @param attacker 기술을 쓰는 포켓몬 그림 요소, target 맞는 쪽 그림 요소
 * @param selfTarget 변화 기술이 자기 자신에게 쓰는 기술인지
 */
export async function playMoveEffect(
  stage: HTMLElement,
  attacker: HTMLElement,
  target: HTMLElement,
  type: string,
  category: MoveCategory,
  selfTarget = false,
): Promise<void> {
  const look = lookOf(type);
  const from = centerOf(attacker, stage);
  const to = centerOf(target, stage);

  if (category === "Status") {
    const on = selfTarget ? from : to;
    const rings = [0, 1, 2].map((i) =>
      sleep(i * 140).then(() => {
        const ring = particle(stage, { ...look, shape: "ring" }, on, 60);
        return animate(ring, [{ transform: "scale(0.4)", opacity: 0.9 }, { transform: "scale(2.6)", opacity: 0 }], { duration: 520, easing: "ease-out" }).then(() => ring.remove());
      }),
    );
    const sparks = Array.from({ length: 10 }, (_, i) =>
      sleep(i * 50).then(() => {
        const start = { x: on.x + (Math.random() - 0.5) * 110, y: on.y + 30 + Math.random() * 20 };
        const el = particle(stage, look, start, 10 + Math.random() * 8);
        return animate(el, [{ transform: "translateY(0) scale(0.6)", opacity: 0 }, { opacity: 1, offset: 0.3 }, { transform: "translateY(-90px) scale(1)", opacity: 0 }], {
          duration: 620,
          easing: "ease-out",
        }).then(() => el.remove());
      }),
    );
    await Promise.all([...rings, ...sparks]);
    return;
  }

  if (category === "Physical") {
    const dx = (to.x - from.x) * 0.35;
    const dy = (to.y - from.y) * 0.35;
    await animate(attacker, [{ transform: "translate(0,0)" }, { transform: `translate(${dx}px, ${dy}px)` }], { duration: 150, easing: "ease-in", fill: "none" });
    stageEffect(stage, look.stage);
    void animate(attacker, [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "translate(0,0)" }], { duration: 220, easing: "ease-out", fill: "none" });
    await burst(stage, look, to, 1);
    return;
  }

  // 특수: 입자를 줄지어 날립니다.
  const shots = Array.from({ length: 9 }, (_, i) =>
    sleep(i * 45).then(() => {
      const el = particle(stage, look, from, 18 + (i % 3) * 6);
      const wobble = (Math.random() - 0.5) * 40;
      return animate(
        el,
        [
          { transform: "translate(0,0) scale(0.5)", opacity: 0.2 },
          { opacity: 1, offset: 0.15 },
          { transform: `translate(${(to.x - from.x) / 2}px, ${(to.y - from.y) / 2 + wobble}px) scale(1)`, offset: 0.5 },
          { transform: `translate(${to.x - from.x}px, ${to.y - from.y}px) scale(1.2)`, opacity: 0.9 },
        ],
        { duration: 380, easing: "linear" },
      ).then(() => el.remove());
    }),
  );
  await sleep(330);
  stageEffect(stage, look.stage);
  await Promise.all([...shots, burst(stage, look, to, 0.8)]);
}

/** 맞은 포켓몬 깜빡임 (데미지를 받을 때) */
export function flashHit(target: HTMLElement): Promise<void> {
  return animate(target, [{ opacity: 1 }, { opacity: 0.15 }, { opacity: 1 }, { opacity: 0.15 }, { opacity: 1 }], { duration: 420, fill: "none" });
}
