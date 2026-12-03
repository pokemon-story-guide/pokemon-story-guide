/**
 * 모의 전투 효과음 (기술에 맞는 소리, 대결 시작 연출 소리).
 *
 * - 기본: 이 프로젝트에서 코드로 만든 소리(Web Audio 합성)라 받을 파일이 없고 누르는 순간 바로 납니다.
 * - 파일 덮어쓰기: src/data/battle/sfx/에 아래 이름의 파일을 두면 그 파일을 대신 재생합니다 (mp3·ogg·wav·m4a).
 *     hit-normal  보통 효과로 맞음      hit-super  효과가 굉장함      hit-weak  효과가 별로
 *     encounter   대결 시작 띠 연출
 *   파일은 저장소에 함께 올라가서 배포 서버에서도 똑같이 납니다.
 */
import { decodedSound, getAudioContext, playSound, preloadSound, SOUND_VOLUME } from "../sound";

export type HitKind = "normal" | "super" | "weak";

const files = import.meta.glob("../data/battle/sfx/*.{mp3,ogg,wav,m4a}", { eager: true, query: "?url", import: "default" }) as Record<string, string>;
const fileOf = (name: string) => Object.entries(files).find(([p]) => p.replace(/^.*\//, "").replace(/\.[^.]+$/, "") === name)?.[1];

/** 파일이 있으면 미리 풀어 둡니다 (전투 화면에 들어갈 때 부름). */
export function preloadSfx(): void {
  for (const url of Object.values(files)) preloadSound(url);
}

function playFile(name: string, volume: number): boolean {
  const url = fileOf(name);
  if (!url) return false;
  if (!decodedSound(url)) preloadSound(url);
  playSound(url, volume);
  return true;
}

/* ---------- 합성 도구 ---------- */

function noise(ctx: AudioContext, seconds: number): AudioBufferSourceNode {
  const buffer = ctx.createBuffer(1, Math.max(1, Math.floor(ctx.sampleRate * seconds)), ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  return src;
}

/** 짧은 잡음 덩어리 (때리는 소리의 "팍"). filter 주파수가 높을수록 날카롭습니다. */
function burst(ctx: AudioContext, at: number, seconds: number, freq: number, q: number, volume: number): void {
  const src = noise(ctx, seconds);
  const filter = ctx.createBiquadFilter();
  filter.type = "bandpass";
  filter.frequency.setValueAtTime(freq, at);
  filter.frequency.exponentialRampToValueAtTime(Math.max(80, freq * 0.35), at + seconds);
  filter.Q.value = q;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(volume * SOUND_VOLUME, at);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + seconds);
  src.connect(filter).connect(gain).connect(ctx.destination);
  src.start(at);
  src.stop(at + seconds + 0.02);
}

/** 음 하나 (모양: square는 8비트 느낌, triangle은 부드럽게) */
function tone(ctx: AudioContext, at: number, type: OscillatorType, from: number, to: number, seconds: number, volume: number): void {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(from, at);
  osc.frequency.exponentialRampToValueAtTime(to, at + seconds);
  gain.gain.setValueAtTime(volume * SOUND_VOLUME, at);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + seconds);
  osc.connect(gain).connect(ctx.destination);
  osc.start(at);
  osc.stop(at + seconds + 0.02);
}

/* ---------- 기술에 맞는 소리 ---------- */

/**
 * 기술에 맞는 소리. 효과에 따라 세 가지로 다르게 납니다 (게임처럼 소리만 듣고도 효과를 알 수 있게).
 * - normal: 묵직한 "퍽" 한 번
 * - super:  더 크고 날카로운 "파악" + 높은 울림이 두 번 겹침
 * - weak:   작고 둔한 "툭"
 */
export function playHit(kind: HitKind = "normal"): void {
  if (playFile(`hit-${kind}`, SOUND_VOLUME)) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  const t = ctx.currentTime;
  if (kind === "weak") {
    burst(ctx, t, 0.09, 700, 1.2, 0.55);
    tone(ctx, t, "triangle", 180, 90, 0.1, 0.4);
    return;
  }
  if (kind === "super") {
    burst(ctx, t, 0.16, 2600, 0.8, 1.1);
    tone(ctx, t, "square", 320, 110, 0.14, 0.35);
    burst(ctx, t + 0.07, 0.14, 1800, 0.9, 0.9);
    tone(ctx, t + 0.07, "square", 880, 440, 0.12, 0.18);
    return;
  }
  burst(ctx, t, 0.13, 1500, 0.9, 0.9);
  tone(ctx, t, "square", 240, 90, 0.12, 0.35);
}

/* ---------- 대결 시작 띠 연출 소리 ---------- */

/** 띠가 날아 들어올 때: 바람 소리가 올라가다가 밝은 화음 두 번 (이 프로젝트에서 만든 짧은 신호음) */
export function playEncounter(): void {
  if (playFile("encounter", SOUND_VOLUME)) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  const t = ctx.currentTime;
  // 휙: 잡음이 높아지며 커짐
  const src = noise(ctx, 0.45);
  const filter = ctx.createBiquadFilter();
  filter.type = "bandpass";
  filter.frequency.setValueAtTime(500, t);
  filter.frequency.exponentialRampToValueAtTime(4200, t + 0.42);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.7 * SOUND_VOLUME, t + 0.38);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.45);
  src.connect(filter).connect(g).connect(ctx.destination);
  src.start(t);
  // 딴-따안: 단조 화음 → 한 음 올림
  for (const [i, f] of [440, 523.25, 659.25].entries()) tone(ctx, t + 0.42, "square", f, f, 0.16, i === 0 ? 0.28 : 0.2);
  for (const [i, f] of [493.88, 587.33, 739.99].entries()) tone(ctx, t + 0.62, "square", f, f * 0.995, 0.5, i === 0 ? 0.3 : 0.22);
  tone(ctx, t + 0.62, "triangle", 123.47, 123.47, 0.55, 0.45);
}
