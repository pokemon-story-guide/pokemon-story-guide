import mainUrl from "./data/sounds/main.mp3";
import { getAudioContext, loadSound } from "./sound";

/**
 * 메인 BGM (모든 화면에서 잔잔하게 반복, src/data/sounds/main.mp3).
 * - 브라우저 정책상 사용자가 처음 누르기(클릭·키) 전에는 소리를 낼 수 없어서, 첫 입력 때 시작합니다.
 * - 대결하기를 눌러 배틀 BGM이 나오는 동안은 멈추고(battle/bgm.ts), 대결이 끝나면 멈춘 곳부터 이어서 틉니다.
 * - 화면을 옮겨도 끊기지 않도록 앱 전체에서 하나만 재생합니다.
 */

/** 메인 BGM 볼륨 (배틀 BGM의 절반 정도 크기로 잔잔하게: 파일 원음 RMS 0.28 → 약 0.022) */
export const MAIN_BGM_VOLUME = 0.08;

let started = false; // 첫 입력이 있었는지
let paused = false; // 배틀 BGM 때문에 멈춤
let node: { src: AudioBufferSourceNode; gain: GainNode; startedAt: number; offset: number } | null = null;
let position = 0; // 멈춘 곳 (초)
let starting = false;

function play(fadeIn: number): void {
  if (node || starting || paused || !started) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  starting = true;
  void loadSound(mainUrl).then((buffer) => {
    starting = false;
    if (!buffer || node || paused) return;
    try {
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0, ctx.currentTime);
      gain.gain.linearRampToValueAtTime(MAIN_BGM_VOLUME, ctx.currentTime + fadeIn);
      gain.connect(ctx.destination);
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      src.connect(gain);
      const offset = position % buffer.duration;
      src.start(0, offset);
      node = { src, gain, startedAt: ctx.currentTime, offset };
    } catch {
      node = null;
    }
  });
}

/** 배틀 BGM을 틀 때: 메인 BGM을 짧게 줄이며 멈추고 위치를 기억합니다. */
export function pauseMainBgm(fade = 0.3): void {
  paused = true;
  const playing = node;
  node = null;
  const ctx = getAudioContext();
  if (!playing || !ctx) return;
  const duration = playing.src.buffer?.duration ?? 1;
  position = (playing.offset + (ctx.currentTime - playing.startedAt)) % duration;
  try {
    playing.gain.gain.cancelScheduledValues(ctx.currentTime);
    playing.gain.gain.setValueAtTime(playing.gain.gain.value, ctx.currentTime);
    playing.gain.gain.linearRampToValueAtTime(0, ctx.currentTime + fade);
    window.setTimeout(() => {
      playing.src.stop();
      playing.gain.disconnect();
    }, fade * 1000 + 50);
  } catch {
    playing.src.stop();
  }
}

/** 대결이 끝났을 때: 멈춘 곳부터 서서히 다시 틉니다. */
export function resumeMainBgm(fadeIn = 1.2): void {
  paused = false;
  play(fadeIn);
}

/** 지금 메인 BGM이 나오고 있는지 (점검용) */
export function isMainBgmPlaying(): boolean {
  return node !== null;
}

/** 첫 클릭·키 입력 때 메인 BGM을 시작하도록 한 번만 준비합니다 (main.tsx에서 부름). */
export function setupMainBgm(): void {
  if (typeof window === "undefined") return;
  void loadSound(mainUrl); // 미리 받아 풀어 둠
  const onFirst = () => {
    window.removeEventListener("pointerdown", onFirst, true);
    window.removeEventListener("keydown", onFirst, true);
    started = true;
    play(1.5);
  };
  window.addEventListener("pointerdown", onFirst, true);
  window.addEventListener("keydown", onFirst, true);
}
