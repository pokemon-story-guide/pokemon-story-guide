import { decodedSound, getAudioContext, preloadSound } from "../sound";

/**
 * 모의 전투 BGM.
 *
 * 장면별 곡(블랙·화이트 배틀 흐름을 참고한 분위기, 멜로디는 이 프로젝트에서 새로 만든 칩튠입니다)
 * - encounter 없이 바로: 배틀 곡은 짧은 하강 런(도입)으로 시작해 본 곡이 반복됩니다 (블랙·화이트 배틀 곡의 구성).
 * - gym: 관장전. 빠르고 힘찬 단조.     elite: 사천왕전. 더 어둡고 빠름.
 * - champion: 챔피언전. 장조 중심의 웅장한 곡.  plasma: 플라스마단(N·게치스). 반음이 섞인 불안한 곡.
 * - victory: 승리 팡파르 후 잔잔한 반복.
 *
 * 재생 방식
 * - 누르는 순간 바로 시작하도록, 곡을 파일이 아니라 Web Audio 신시사이저로 그 자리에서 연주합니다 (받을 파일이 없어 지연 0).
 * - src/data/battle/bgm/에 같은 이름의 음악 파일(gym.mp3 등)을 두면 파일을 우선 재생합니다.
 *   이 폴더에는 CC0처럼 써도 되는 파일만 커밋합니다. 공식 음원은 local/ 아래에 두면 git에서 제외됩니다 (README 참고).
 */

export type BgmScene = "gym" | "elite" | "champion" | "plasma" | "victory";

/** BGM 볼륨(0~1). 효과음보다 작게 둡니다. */
export const BGM_VOLUME = 0.16;

/* ---------- 파일 덮어쓰기 (있을 때만) ---------- */

const files = import.meta.glob("../data/battle/bgm/**/*.{mp3,ogg,wav,m4a}", {
  eager: true,
  query: "?url",
  import: "default",
}) as Record<string, string>;

/** 장면 → 파일 주소. local/ 아래 파일이 있으면 그것을 우선합니다. */
function fileFor(scene: BgmScene): string | undefined {
  const entries = Object.entries(files).filter(([path]) => path.replace(/^.*\//, "").replace(/\.[^.]+$/, "") === scene);
  entries.sort(([a], [b]) => Number(b.includes("/local/")) - Number(a.includes("/local/")));
  return entries[0]?.[1];
}

/** 화면에 들어올 때 미리 불러 둡니다. 파일이 없으면 아무 일도 하지 않습니다 (신시사이저는 준비가 필요 없음). */
export function preloadBgm(scene: BgmScene): void {
  const url = fileFor(scene);
  if (url) preloadSound(url);
}

/* ---------- 음 이름 ---------- */

const NOTE_INDEX: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];

function midi(note: string): number {
  const m = /^([A-G])([#b]?)(-?\d)$/.exec(note);
  if (!m) throw new Error(`음 이름 오류: ${note}`);
  const accidental = m[2] === "#" ? 1 : m[2] === "b" ? -1 : 0;
  return (Number(m[3]) + 1) * 12 + NOTE_INDEX[m[1]] + accidental;
}

function name(n: number): string {
  return `${NAMES[n % 12]}${Math.floor(n / 12) - 1}`;
}

const freq = (n: number) => 440 * 2 ** ((n - 69) / 12);

/** 코드 이름 → 근음(MIDI, 옥타브 2)과 구성음 간격 */
function chordTones(chord: string): { root: number; tones: number[] } {
  const m = /^([A-G][#b]?)(.*)$/.exec(chord);
  if (!m) throw new Error(`코드 이름 오류: ${chord}`);
  const quality = m[2];
  const tones = quality === "m" ? [0, 3, 7] : quality === "dim" ? [0, 3, 6] : quality === "sus4" ? [0, 5, 7] : [0, 4, 7];
  return { root: midi(`${m[1]}2`), tones };
}

/* ---------- 악보 ---------- */

interface Section {
  /** 마디마다 코드 (예: "Am", "F", "E", "Bb", "C#dim") */
  chords: string[];
  /** 멜로디: "음/길이" (길이는 16분음표 칸 수, 한 마디 16칸). r은 쉼표 */
  lead: string;
  /** 베이스 모양: octave = 8분음표로 근음·옥타브 오가기, pulse = 4분음표 */
  bass: "octave" | "pulse";
  /** 드럼: drive = 킥 많은 빠른 비트, calm = 가벼운 비트 */
  drums: "drive" | "calm";
}

interface Track {
  bpm: number;
  intro: Section;
  loop: Section;
}

/** 두 마디 도입: 16분음표로 반음씩 내려오는 런 + 두드리는 음 (배틀 시작 느낌) */
function introRun(top: string, chord: string): Section {
  const start = midi(top);
  const run = Array.from({ length: 12 }, (_, i) => `${name(start - i)}/1`).join(" ");
  const low = name(start - 12);
  return {
    chords: [chord, chord],
    lead: `${run} ${low}/4 ${low}/2 r/2 ${low}/2 r/2 ${name(start - 10)}/2 ${name(start - 8)}/2 ${name(start - 5)}/4`,
    bass: "pulse",
    drums: "drive",
  };
}

const TRACKS: Record<BgmScene, Track> = {
  gym: {
    bpm: 172,
    intro: introRun("E6", "E"),
    loop: {
      chords: ["Am", "Am", "F", "G", "Am", "Am", "F", "E"],
      lead: [
        "A5/2 r/1 A5/1 C6/2 E6/2 D6/4 C6/2 B5/2",
        "A5/6 E5/2 A5/2 B5/2 C6/4",
        "F5/2 r/1 F5/1 A5/2 C6/2 B5/4 A5/2 G5/2",
        "G5/8 B5/4 D6/4",
        "A5/2 r/1 A5/1 C6/2 E6/2 G6/4 F6/2 E6/2",
        "E6/6 D6/2 C6/2 B5/2 A5/4",
        "F5/2 A5/2 C6/2 F6/2 E6/4 D6/4",
        "E6/4 B5/2 G#5/2 E5/8",
      ].join(" "),
      bass: "octave",
      drums: "drive",
    },
  },
  elite: {
    bpm: 180,
    intro: introRun("A5", "A"),
    loop: {
      chords: ["Dm", "Dm", "Bb", "C", "Dm", "Dm", "Gm", "A"],
      lead: [
        "D5/4 F5/2 A5/2 D6/4 C6/2 A5/2",
        "Bb5/2 A5/2 G5/2 F5/2 E5/4 F5/4",
        "Bb5/4 D6/2 F6/2 E6/4 D6/2 C6/2",
        "C6/8 E6/4 G6/4",
        "D6/2 r/2 D6/2 F6/2 A6/4 G6/2 F6/2",
        "E6/2 F6/2 E6/2 D6/2 C#6/4 A5/4",
        "G5/2 Bb5/2 D6/2 G6/2 F6/4 E6/4",
        "E6/2 C#6/2 A5/4 C#6/2 E6/2 A6/4",
      ].join(" "),
      bass: "octave",
      drums: "drive",
    },
  },
  champion: {
    bpm: 184,
    intro: introRun("G6", "G"),
    loop: {
      chords: ["C", "G", "Am", "F", "C", "G", "F", "G"],
      lead: [
        "E5/2 G5/2 C6/4 B5/2 C6/2 D6/4",
        "D6/6 B5/2 G5/4 D6/4",
        "C6/2 E6/2 A6/4 G6/2 E6/2 C6/4",
        "F6/6 E6/2 D6/4 C6/4",
        "E6/2 G6/2 C7/4 B6/2 G6/2 E6/4",
        "D6/2 G6/2 B6/4 A6/2 G6/2 D6/4",
        "C6/2 F6/2 A6/4 G6/2 F6/2 C6/4",
        "D6/4 F6/4 G6/8",
      ].join(" "),
      bass: "octave",
      drums: "drive",
    },
  },
  plasma: {
    bpm: 160,
    intro: introRun("B5", "B"),
    loop: {
      chords: ["Em", "Em", "F", "Em", "Em", "Em", "C", "B"],
      lead: [
        "E5/2 r/2 E5/2 F5/2 E5/4 B4/4",
        "E5/2 G5/2 F#5/2 F5/2 E5/8",
        "F5/2 A5/2 C6/2 B5/2 A5/4 F5/4",
        "E5/4 G5/4 B5/4 A#5/4",
        "E6/2 r/2 E6/2 F6/2 E6/4 B5/4",
        "G5/2 B5/2 E6/2 G6/2 F#6/4 E6/4",
        "C6/2 E6/2 G6/4 F6/2 E6/2 C6/4",
        "B5/4 D#6/4 F#6/4 B6/4",
      ].join(" "),
      bass: "octave",
      drums: "drive",
    },
  },
  victory: {
    bpm: 150,
    intro: {
      chords: ["C", "G"],
      lead: "C5/2 E5/2 G5/2 C6/6 r/1 B5/1 C6/2 D6/4 B5/2 G5/2 C6/8",
      bass: "pulse",
      drums: "calm",
    },
    loop: {
      chords: ["F", "G", "C", "C"],
      lead: "A5/4 G5/2 F5/2 A5/4 C6/4 B5/4 A5/2 G5/2 D6/8 C6/2 G5/2 E5/2 G5/2 C6/4 E6/4 D6/4 C6/4 r/8",
      bass: "pulse",
      drums: "calm",
    },
  },
};

/* ---------- 악보 → 칸(16분음표)별 음 ---------- */

type Voice = "lead" | "arp" | "bass" | "kick" | "snare" | "hat";
interface Note {
  voice: Voice;
  midi: number;
  steps: number;
}

function compile(section: Section): Note[][] {
  const total = section.chords.length * 16;
  const steps: Note[][] = Array.from({ length: total }, () => []);
  // 멜로디
  let at = 0;
  for (const token of section.lead.split(/\s+/).filter(Boolean)) {
    const [pitch, len] = token.split("/");
    const length = Number(len);
    if (pitch !== "r" && at < total) steps[at].push({ voice: "lead", midi: midi(pitch), steps: length });
    at += length;
  }
  section.chords.forEach((chord, bar) => {
    const { root, tones } = chordTones(chord);
    for (let s = 0; s < 16; s++) {
      const i = bar * 16 + s;
      // 베이스
      if (section.bass === "octave" && s % 2 === 0) steps[i].push({ voice: "bass", midi: root + (s % 4 === 2 ? 12 : 0), steps: 2 });
      if (section.bass === "pulse" && s % 4 === 0) steps[i].push({ voice: "bass", midi: root, steps: 3 });
      // 아르페지오 (작게)
      steps[i].push({ voice: "arp", midi: root + 24 + tones[s % 3] + (s % 6 >= 3 ? 12 : 0), steps: 1 });
      // 드럼
      if (section.drums === "drive") {
        if (s === 0 || s === 8 || s === 10) steps[i].push({ voice: "kick", midi: 0, steps: 1 });
        if (s === 4 || s === 12) steps[i].push({ voice: "snare", midi: 0, steps: 1 });
        if (s % 2 === 0) steps[i].push({ voice: "hat", midi: 0, steps: 1 });
      } else {
        if (s === 0 || s === 8) steps[i].push({ voice: "kick", midi: 0, steps: 1 });
        if (s === 12) steps[i].push({ voice: "snare", midi: 0, steps: 1 });
        if (s % 4 === 2) steps[i].push({ voice: "hat", midi: 0, steps: 1 });
      }
    }
  });
  return steps;
}

/* ---------- 신시사이저 ---------- */

/** 펄스파(패미컴·게임보이 같은 네모파) */
function pulseWave(ctx: BaseAudioContext, duty: number): PeriodicWave {
  const n = 32;
  const real = new Float32Array(n);
  const imag = new Float32Array(n);
  for (let k = 1; k < n; k++) {
    real[k] = Math.sin(2 * Math.PI * k * duty) / (k * Math.PI);
    imag[k] = (1 - Math.cos(2 * Math.PI * k * duty)) / (k * Math.PI);
  }
  return ctx.createPeriodicWave(real, imag);
}

class SynthPlayer {
  private timer = 0;
  private next = 0;
  private index = 0;
  private inLoop = false;
  private readonly intro: Note[][];
  private readonly loop: Note[][];
  private readonly step: number;
  private readonly lead: PeriodicWave;
  private readonly arp: PeriodicWave;
  private readonly noise: AudioBuffer;

  constructor(
    private readonly ctx: BaseAudioContext,
    private readonly out: GainNode,
    track: Track,
  ) {
    this.intro = compile(track.intro);
    this.loop = compile(track.loop);
    this.step = 60 / track.bpm / 4;
    this.lead = pulseWave(ctx, 0.25);
    this.arp = pulseWave(ctx, 0.125);
    this.noise = ctx.createBuffer(1, ctx.sampleRate * 0.3, ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }

  start(): void {
    this.next = this.ctx.currentTime + 0.01;
    this.tick();
    this.timer = window.setInterval(() => this.tick(), 25);
  }

  stop(): void {
    window.clearInterval(this.timer);
  }

  /** 정해진 길이까지 한 번에 예약합니다 (파일로 만들 때 OfflineAudioContext에서 씀). */
  scheduleAll(seconds: number): void {
    this.next = 0;
    this.tick(seconds);
  }

  private tick(until = this.ctx.currentTime + 0.12): void {
    while (this.next < until) {
      const steps = this.inLoop ? this.loop : this.intro;
      for (const note of steps[this.index]) this.play(note, this.next);
      this.next += this.step;
      this.index += 1;
      if (this.index >= steps.length) {
        this.index = 0;
        this.inLoop = true;
      }
    }
  }

  private play(note: Note, t: number): void {
    const { ctx } = this;
    const gain = ctx.createGain();
    gain.connect(this.out);
    const dur = note.steps * this.step;
    if (note.voice === "lead" || note.voice === "arp" || note.voice === "bass") {
      const osc = ctx.createOscillator();
      if (note.voice === "bass") osc.type = "triangle";
      else osc.setPeriodicWave(note.voice === "lead" ? this.lead : this.arp);
      osc.frequency.setValueAtTime(freq(note.midi), t);
      const level = note.voice === "lead" ? 0.5 : note.voice === "bass" ? 0.8 : 0.12;
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(level, t + 0.005);
      gain.gain.setValueAtTime(level * (note.voice === "lead" ? 0.75 : 1), t + Math.min(dur * 0.4, 0.08));
      gain.gain.linearRampToValueAtTime(0, t + dur * 0.92);
      osc.connect(gain);
      osc.start(t);
      osc.stop(t + dur);
      return;
    }
    if (note.voice === "kick") {
      const osc = ctx.createOscillator();
      osc.frequency.setValueAtTime(150, t);
      osc.frequency.exponentialRampToValueAtTime(40, t + 0.1);
      gain.gain.setValueAtTime(0.9, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
      osc.connect(gain);
      osc.start(t);
      osc.stop(t + 0.13);
      return;
    }
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const filter = ctx.createBiquadFilter();
    filter.type = note.voice === "hat" ? "highpass" : "bandpass";
    filter.frequency.value = note.voice === "hat" ? 7000 : 1800;
    const length = note.voice === "hat" ? 0.03 : 0.12;
    gain.gain.setValueAtTime(note.voice === "hat" ? 0.18 : 0.45, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + length);
    src.connect(filter).connect(gain);
    src.start(t);
    src.stop(t + length + 0.01);
  }
}

/* ---------- 재생 제어 (한 번에 한 곡) ---------- */

let current: { scene: BgmScene; gain: GainNode; stop: () => void } | null = null;

/**
 * 장면 곡을 바로 시작합니다. 버튼을 누른 처리 안에서 부르면 지연 없이 납니다.
 * 같은 곡이 이미 나오고 있으면 그대로 둡니다.
 */
export function startBgm(scene: BgmScene): void {
  if (current?.scene === scene) return;
  stopBgm(0.15);
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const gain = ctx.createGain();
    gain.gain.value = BGM_VOLUME;
    gain.connect(ctx.destination);
    const url = fileFor(scene);
    const buffer = url ? decodedSound(url) : undefined;
    if (buffer) {
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = scene !== "victory";
      src.connect(gain);
      src.start();
      current = { scene, gain, stop: () => src.stop() };
      return;
    }
    const player = new SynthPlayer(ctx, gain, TRACKS[scene]);
    player.start();
    current = { scene, gain, stop: () => player.stop() };
  } catch (err) {
    current = null;
    console.warn("BGM을 재생하지 못했습니다", err);
  }
}

/** 곡을 서서히 줄이며 멈춥니다. */
export function stopBgm(fade = 0.5): void {
  const playing = current;
  current = null;
  const ctx = getAudioContext();
  if (!playing || !ctx) return;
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

/** 지금 나오는 곡 (없으면 null) */
export function currentBgm(): BgmScene | null {
  return current?.scene ?? null;
}

/** 장면 곡을 소리 데이터로 만듭니다 (재생 없이). 시연 영상에 같은 곡을 넣거나 곡을 확인할 때 씁니다. */
export function renderBgm(scene: BgmScene, seconds: number, sampleRate = 44100): Promise<AudioBuffer> {
  const ctx = new OfflineAudioContext(1, Math.ceil(seconds * sampleRate), sampleRate);
  const gain = ctx.createGain();
  gain.gain.value = BGM_VOLUME;
  gain.connect(ctx.destination);
  new SynthPlayer(ctx, gain, TRACKS[scene]).scheduleAll(seconds);
  return ctx.startRendering();
}

/** 트레이너 분류 → 배틀 곡 */
export function sceneForCategory(category: string): BgmScene {
  if (category === "elite-four") return "elite";
  if (category === "champion") return "champion";
  if (category === "plasma") return "plasma";
  return "gym";
}
