import chooseUrl from "./data/sounds/choose_sound.mp3";

/** 메뉴를 골랐을 때 나는 소리 */
export const SOUND_CHOOSE = chooseUrl;

/** 방향키로 커서를 옮길 때 나는 소리. 지금은 선택음과 같은 파일이며, 이동음 파일이 생기면 여기만 바꿉니다. */
export const SOUND_MOVE = chooseUrl;

/** 전체 효과음 볼륨(0~1). 너무 크면 이 값을 낮춥니다. */
export const SOUND_VOLUME = 0.3;

/**
 * 소리 재생 방식
 * - 효과음 파일은 화면이 열릴 때 미리 풀어(디코딩) 둡니다. 누르는 순간 바로 나도록 Web Audio로 재생합니다.
 * - 미리 풀기 전이거나 Web Audio가 없는 브라우저에서는 예전처럼 <audio>로 재생합니다.
 * - BGM(battle/bgm.ts)도 같은 AudioContext를 씁니다.
 */
let context: AudioContext | null = null;

type AudioContextClass = typeof AudioContext;
function audioContextClass(): AudioContextClass | undefined {
  return window.AudioContext ?? (window as unknown as { webkitAudioContext?: AudioContextClass }).webkitAudioContext;
}

/**
 * 공용 AudioContext. 브라우저 정책상 사용자가 누른 순간(클릭 처리 안)에 처음 만들어야 바로 소리가 납니다.
 * 지원하지 않으면 null입니다.
 */
export function getAudioContext(): AudioContext | null {
  try {
    if (!context) {
      const Ctor = audioContextClass();
      if (!Ctor) return null;
      context = new Ctor();
    }
    if (context.state === "suspended") void context.resume();
    return context;
  } catch {
    return null;
  }
}

const buffers = new Map<string, AudioBuffer>();
const decoding = new Map<string, Promise<AudioBuffer | undefined>>();

/**
 * 소리 파일을 받아 풀고, 다 풀리면 그 소리를 돌려줍니다 (못 풀면 undefined). 같은 파일은 한 번만 합니다.
 * (재생용 AudioContext 없이 OfflineAudioContext로 풀어서, 페이지가 열릴 때 불러도 브라우저 경고가 나지 않습니다)
 */
export function loadSound(url: string): Promise<AudioBuffer | undefined> {
  const done = buffers.get(url);
  if (done) return Promise.resolve(done);
  const pending = decoding.get(url);
  if (pending) return pending;
  if (typeof OfflineAudioContext === "undefined") return Promise.resolve(undefined);
  const job = fetch(url)
    .then((res) => res.arrayBuffer())
    .then((data) => new OfflineAudioContext(1, 1, 44100).decodeAudioData(data))
    .then((buffer) => {
      buffers.set(url, buffer);
      return buffer;
    })
    .catch(() => undefined /* 못 풀면 <audio> 재생으로 넘어갑니다. */)
    .finally(() => decoding.delete(url));
  decoding.set(url, job);
  return job;
}

/** 소리 파일을 미리 받아 풀어 둡니다 (화면이 열릴 때 부릅니다). */
export function preloadSound(url: string): void {
  void loadSound(url);
}

/** 미리 풀어 둔 소리 (없으면 undefined). BGM 파일 재생에도 씁니다. */
export function decodedSound(url: string): AudioBuffer | undefined {
  return buffers.get(url);
}

preloadSound(chooseUrl);

const fallback = new Map<string, HTMLAudioElement>();

/**
 * 효과음을 재생합니다. volume을 주면 그 크기로(0~1), 없으면 기본 크기(SOUND_VOLUME)로 재생합니다. 미리 풀어 둔 소리는 Web Audio로 지연 없이, 아니면 <audio>로 재생합니다.
 * 브라우저가 재생을 막거나 파일을 읽지 못해도 화면 동작은 그대로 이어집니다.
 */
export function playSound(url: string, volume: number = SOUND_VOLUME): void {
  try {
    const buffer = buffers.get(url);
    const ctx = buffer ? getAudioContext() : null;
    if (buffer && ctx) {
      const source = ctx.createBufferSource();
      const gain = ctx.createGain();
      gain.gain.value = volume;
      source.buffer = buffer;
      source.connect(gain).connect(ctx.destination);
      source.start();
      return;
    }
    let audio = fallback.get(url);
    if (!audio) {
      audio = new Audio(url);
      fallback.set(url, audio);
    }
    audio.volume = volume;
    audio.currentTime = 0;
    void audio.play().catch(() => {
      /* 사용자 입력 전이거나 재생이 막힌 경우: 조용히 넘어갑니다. */
    });
  } catch {
    /* 소리를 지원하지 않는 환경: 무시합니다. */
  }
}
