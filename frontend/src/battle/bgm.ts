import { pauseMainBgm, resumeMainBgm } from "../mainBgm";
import { decodedSound, getAudioContext, loadSound, preloadSound } from "../sound";
import gymUrl from "../data/battle/bgm/gym.mp3";
import eliteUrl from "../data/battle/bgm/elite.mp3";
import championUrl from "../data/battle/bgm/champion.mp3";
import victoryUrl from "../data/battle/bgm/victory.mp3";

/**
 * 모의 전투 BGM (src/data/battle/bgm/의 음악 파일).
 * - gym: 관장전 (gym.mp3, 0.4초부터 재생·반복)   elite: 사천왕전 (elite.mp3)
 * - champion·plasma: 챔피언전·플라스마단(게치스·N)전 (champion.mp3 한 곡을 함께 씀)
 * - victory: 승리 (victory.mp3, 한 번만 재생)
 * - 대결하기를 누르면 그 상대의 곡이 나오고 메인 BGM(mainBgm.ts)은 멈춥니다. 대결이 끝나면(졌을 때, 승리 곡이 끝났을 때,
 *   고르기 창을 닫거나 전투 화면을 나갈 때) 메인 BGM이 다시 나옵니다.
 * - 볼륨은 파일마다 소리 크기(RMS)를 재서 맞췄습니다: 예전 칩튠 BGM보다 조금 작은 크기(RMS 약 0.049).
 */

export type BgmScene = "gym" | "elite" | "champion" | "plasma" | "victory";

interface Track {
  url: string;
  /** 볼륨 (0~1) */
  volume: number;
  /** 시작 위치 (초). 반복할 때도 이 위치부터 다시 */
  start: number;
  loop: boolean;
}

const TRACKS: Record<BgmScene, Track> = {
  gym: { url: gymUrl, volume: 0.18, start: 0.4, loop: true },
  elite: { url: eliteUrl, volume: 0.22, start: 0, loop: true },
  champion: { url: championUrl, volume: 0.18, start: 0, loop: true },
  plasma: { url: championUrl, volume: 0.18, start: 0, loop: true },
  victory: { url: victoryUrl, volume: 0.39, start: 0, loop: false },
};

/** 화면에 들어올 때 미리 받아 풀어 둡니다 (누르는 순간 바로 나오도록). */
export function preloadBgm(scene: BgmScene): void {
  preloadSound(TRACKS[scene].url);
}

let current: { scene: BgmScene; gain: GainNode; stop: () => void } | null = null;

/** 전투 화면이 열려 있는 수 (전투 화면으로 넘어가는 중에는 BGM을 끄지 않기 위해) */
let battleScreens = 0;
/**
 * "배틀 시작"을 눌러 전투 화면으로 가는 중인 시각. 전투 화면 코드는 처음에 따로 받아 오므로(지연 로딩)
 * 상대 파티 화면이 먼저 닫혀도 그동안은 BGM을 끄지 않습니다 (10초 안에 전투 화면이 열리지 않으면 무시).
 */
let battleExpectedAt = 0;
const BATTLE_HANDOFF_MS = 10_000;
export function expectBattleScreen(): void {
  battleExpectedAt = Date.now();
}
export function enterBattleScreen(): void {
  battleScreens += 1;
  battleExpectedAt = 0;
}
export function leaveBattleScreen(): void {
  battleScreens = Math.max(0, battleScreens - 1);
}
/** 다음 틱에도 전투 화면이 없고 전투 화면으로 가는 중도 아니면 BGM을 끕니다 (상대 파티 화면·전투 화면을 떠날 때). */
export function stopBgmIfLeftBattle(): void {
  window.setTimeout(() => {
    const goingToBattle = battleExpectedAt > 0 && Date.now() - battleExpectedAt < BATTLE_HANDOFF_MS;
    if (battleScreens === 0 && !goingToBattle && current) stopBgm();
  }, 0);
}

/**
 * 장면 곡을 시작합니다. 버튼을 누른 처리 안에서 부르면 바로 납니다 (아직 풀지 못한 파일이면 풀리는 대로 시작).
 * 같은 곡이 이미 나오고 있으면 그대로 둡니다. 메인 BGM은 멈춥니다.
 */
export function startBgm(scene: BgmScene): void {
  if (current?.scene === scene) return;
  pauseMainBgm();
  if (current) stopBgm(0.15, false);
  const ctx = getAudioContext();
  if (!ctx) return;
  const track = TRACKS[scene];
  try {
    const gain = ctx.createGain();
    gain.gain.value = track.volume;
    gain.connect(ctx.destination);
    let src: AudioBufferSourceNode | null = null;
    let cancelled = false;
    const entry = {
      scene,
      gain,
      stop: () => {
        cancelled = true;
        src?.stop();
      },
    };
    current = entry;
    const begin = (buffer: AudioBuffer) => {
      if (cancelled || current !== entry) return;
      const node = ctx.createBufferSource();
      node.buffer = buffer;
      node.loop = track.loop;
      if (track.loop) {
        node.loopStart = track.start;
        node.loopEnd = buffer.duration;
      } else {
        // 승리 곡처럼 한 번만 나오는 곡은 끝나면 메인 BGM으로 돌아갑니다
        node.onended = () => {
          if (current === entry) {
            current = null;
            gain.disconnect();
            resumeMainBgm();
          }
        };
      }
      node.connect(gain);
      node.start(0, Math.min(track.start, buffer.duration));
      src = node;
    };
    const ready = decodedSound(track.url);
    if (ready) begin(ready);
    else void loadSound(track.url).then((buffer) => buffer && begin(buffer));
  } catch (err) {
    current = null;
    console.warn("BGM을 재생하지 못했습니다", err);
  }
}

/** 곡을 서서히 줄이며 멈춥니다. resumeMain이면(기본) 메인 BGM을 다시 틉니다. */
export function stopBgm(fade = 0.5, resumeMain = true): void {
  const playing = current;
  current = null;
  const ctx = getAudioContext();
  if (playing && ctx) {
    try {
      playing.gain.gain.cancelScheduledValues(ctx.currentTime);
      playing.gain.gain.setValueAtTime(playing.gain.gain.value, ctx.currentTime);
      playing.gain.gain.linearRampToValueAtTime(0, ctx.currentTime + fade);
      window.setTimeout(() => {
        playing.stop();
        playing.gain.disconnect();
      }, fade * 1000 + 50);
    } catch {
      playing.stop();
    }
  }
  if (resumeMain) resumeMainBgm();
}

/** 지금 나오는 곡 (없으면 null) */
export function currentBgm(): BgmScene | null {
  return current?.scene ?? null;
}

/** 트레이너 분류 → 배틀 곡 */
export function sceneForCategory(category: string): BgmScene {
  if (category === "elite-four") return "elite";
  if (category === "champion") return "champion";
  if (category === "plasma") return "plasma";
  return "gym";
}
