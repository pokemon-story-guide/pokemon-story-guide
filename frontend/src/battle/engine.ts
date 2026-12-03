import { Battle, Dex, toID, type Pokemon, type Side as SimSide } from "@pkmn/sim";
import { NATIONAL_OFFSET } from "../lib/pokemon";
import type { MoveCategory } from "./effects";
import { CATEGORY_ROLE, josa, STAT_KO, STATUS_KO, type BattleEvent, type Side } from "./events";

/**
 * 모의 전투 엔진: Pokémon Showdown의 계산 엔진(@pkmn/sim, MIT)을 5세대 규칙으로 돌립니다.
 * - 포켓몬·레벨·기술은 서버 API에서 받은 값만 넣습니다 (능력치·특성·명중률·급소 같은 계산은 엔진이 합니다).
 * - 서버 pokemon_id(하나 도감) + 494 = 전국 도감 번호, 서버 기술 id = 엔진 기술 번호입니다.
 * - 화면은 이 클래스가 돌려주는 BattleEvent 목록만 차례로 보여 줍니다.
 */

/** 전투에 내보내는 포켓몬 한 마리 */
export interface BattleUnit {
  pid: number;
  name: string;
  level: number;
  /** 서버 기술 id와 한글 이름 (최대 4개). 비어 있으면 엔진 규칙대로 발버둥만 씁니다. */
  moves: { id: number; name: string }[];
}

export interface MoveView {
  name: string;
  type: string;
  category: MoveCategory;
  power: number;
  pp: number;
  maxpp: number;
  disabled: boolean;
}

export interface MonView {
  pid: number;
  name: string;
  level: number;
  hp: number;
  max: number;
  fainted: boolean;
  status: string;
  moves: MoveView[];
}

export interface SideView {
  active: number;
  team: MonView[];
}

/** 이번 턴에 고를 수 있는 기술 한 칸. index는 엔진 요청 목록 안의 순서이고, 그대로 "move index+1"로 보냅니다. */
export interface MoveChoice extends MoveView {
  index: number;
  /** PP 대신 보여 줄 말: 발버둥은 "PP 없음", 구멍파기 2턴째처럼 이어서 쓰는 기술은 "이어서 사용". 평소에는 빈 문자열 */
  note: string;
}

/** 이번 턴 내 선택지: 엔진 요청(activeRequest.active[0]) 기준 */
export interface TurnOptions {
  moves: MoveChoice[];
  /**
   * 그림자밟기·자력 등으로 교체할 수 없음 (엔진 요청의 trapped).
   * 상대 특성이 드러나기 전에는 엔진도 "막혔을 수 있음(maybeTrapped)"만 알려 주므로 교체를 시도할 수 있고,
   * 거부되면 "지금은 교체할 수 없다!"를 보여 준 뒤 다음 요청부터 trapped가 됩니다 (게임과 같음).
   */
  trapped: boolean;
}

export type Choice = { kind: "move"; index: number } | { kind: "switch"; index: number };

const dex = Dex.forGen(5);
const speciesByNum = new Map<number, string>();
for (const s of dex.species.all()) if (!s.forme && !speciesByNum.has(s.num)) speciesByNum.set(s.num, s.name);
const moveByNum = new Map<number, string>();
for (const m of dex.moves.all()) if (m.num > 0 && !moveByNum.has(m.num)) moveByNum.set(m.num, m.id);

/** 이 포켓몬을 엔진이 아는지 (전국 도감 번호로 찾음) */
export function knownPokemon(pid: number): boolean {
  return speciesByNum.has(pid + NATIONAL_OFFSET);
}

export class BattleEngine {
  private readonly battle: Battle;
  private readonly names: Record<Side, string[]> = { p: [], e: [] };
  private readonly units: Record<Side, BattleUnit[]>;
  /** 엔진 기술 id → 한글 이름 (서버에서 받은 이름) */
  private readonly moveKo = new Map<string, string>();
  private readonly maxHp = new Map<string, number>();
  private logAt = 0;
  /** 지금 나와 있는 포켓몬 (쓰러졌거나 아직 없으면 -1) */
  private readonly onField: Record<Side, number> = { p: -1, e: -1 };

  constructor(
    mine: BattleUnit[],
    foes: BattleUnit[],
    private readonly trainer: { name: string; category: string },
  ) {
    this.units = { p: mine, e: foes };
    const team = (units: BattleUnit[], side: Side) =>
      units.map((u) => {
        const species = speciesByNum.get(u.pid + NATIONAL_OFFSET);
        if (!species) throw new Error(`전투 엔진에 없는 포켓몬입니다: ${u.name}`);
        let nick = u.name;
        while (this.names[side].includes(nick)) nick += "'";
        this.names[side].push(nick);
        const moves = u.moves.map((m) => moveByNum.get(m.id)).filter((id): id is string => !!id);
        u.moves.forEach((m) => {
          const id = moveByNum.get(m.id);
          if (id) this.moveKo.set(id, m.name);
        });
        return {
          name: nick,
          species,
          level: u.level,
          ability: dex.species.get(species).abilities["0"],
          item: "",
          nature: "Hardy",
          gender: "",
          moves: moves.length > 0 ? moves : ["struggle"],
          evs: { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 },
          ivs: { hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31 },
        };
      });
    this.battle = new Battle({ formatid: toID("gen5customgame") });
    this.battle.setPlayer("p1", { name: "나", team: team(mine, "p") });
    this.battle.setPlayer("p2", { name: trainer.name, team: team(foes, "e") });
  }

  /** 처음 내보내기 */
  start(): BattleEvent[] {
    this.battle.choose("p1", "default");
    this.battle.choose("p2", "default");
    const role = CATEGORY_ROLE[this.trainer.category] ?? "";
    const events = this.drive(null);
    // 엔진은 내 포켓몬을 먼저 내보내지만, 게임처럼 상대가 먼저 내보내고 내가 뒤에 내보내도록 순서를 바꿉니다.
    const mine = events.findIndex((e) => e.type === "switch" && e.side === "p");
    const foe = events.findIndex((e) => e.type === "switch" && e.side === "e");
    if (mine > 0 && foe > mine) {
      const pair = events.splice(mine - 1, 2);
      events.splice(foe - 1, 0, ...pair);
    }
    return [{ type: "text", text: `${role} ${josa(this.trainer.name, "이", "가")} 승부를 걸어왔다!` }, ...events];
  }

  /** 내 선택 한 번. 기술은 options().moves의 index, 교체는 파티 순서(view의 team 순서)입니다. */
  act(choice: Choice): BattleEvent[] {
    if (choice.kind === "move") return this.drive(`move ${choice.index + 1}`);
    const pos = this.battle.p1.pokemon.findIndex((p) => p.name === this.names.p[choice.index]);
    return this.drive(`switch ${pos + 1}`);
  }

  /**
   * 이번 턴에 고를 수 있는 기술과 교체 가능 여부. 화면의 기술 버튼은 이 목록으로 만듭니다.
   * - PP를 모두 쓰면 엔진이 [발버둥] 하나만 요청합니다.
   * - 구멍파기·역린처럼 이어서 쓰는 턴에는 그 기술 하나만 요청합니다 (원래 칸 번호와 다를 수 있음).
   */
  options(): TurnOptions {
    const req = this.battle.p1.activeRequest;
    const active = req && "active" in req ? req.active?.[0] : undefined;
    if (!active || this.battle.ended) return { moves: [], trapped: false };
    const slots = this.battle.p1.active[0]?.moveSlots ?? [];
    const moves = active.moves.map((m, index): MoveChoice => {
      const mv = dex.moves.get(m.id);
      const slot = slots.find((s) => s.id === m.id);
      // 평소 요청에는 PP가 있고, 발버둥·이어서 쓰는 기술 요청에는 PP가 없습니다.
      const locked = !slot || (m as { pp?: number }).pp === undefined;
      const note = m.id === "struggle" ? "PP 없음" : locked ? "이어서 사용" : "";
      return {
        index,
        name: this.ko(m.id),
        type: mv.type.toLowerCase(),
        category: mv.category,
        power: mv.basePower,
        pp: slot?.pp ?? 0,
        maxpp: slot?.maxpp ?? 0,
        disabled: !!m.disabled,
        note,
      };
    });
    return { moves, trapped: !!active.trapped };
  }

  get needSwitch(): boolean {
    const req = this.battle.p1.activeRequest;
    return !!req && !!req.forceSwitch && !this.battle.ended;
  }

  get over(): boolean {
    return this.battle.ended;
  }

  get won(): boolean {
    return this.battle.winner === "나";
  }

  view(): Record<Side, SideView> {
    const reqMoves = movesOf(this.battle.p1.activeRequest);
    const side = (s: SimSide, key: Side): SideView => ({
      active: this.names[key].indexOf(s.active[0]?.name ?? ""),
      team: this.names[key].map((n, i) => {
        const p = s.pokemon.find((x) => x.name === n) as Pokemon;
        return {
          pid: this.units[key][i].pid,
          name: n,
          level: p.level,
          hp: p.hp,
          max: p.maxhp,
          fainted: p.fainted,
          status: p.status,
          moves: p.moveSlots.map((m) => {
            const mv = dex.moves.get(m.id);
            // 도발 등으로 못 쓰는 기술은 엔진 요청의 disabled 값을 따릅니다.
            const disabled = key === "p" && p.isActive && !!reqMoves.find((r) => r.id === m.id)?.disabled;
            return { name: this.ko(m.id), type: mv.type.toLowerCase(), category: mv.category, power: mv.basePower, pp: m.pp, maxpp: m.maxpp, disabled };
          }),
        };
      }),
    });
    return { p: side(this.battle.p1, "p"), e: side(this.battle.p2, "e") };
  }

  /* ---------- 내부 ---------- */

  private ko(moveName: string): string {
    const mv = dex.moves.get(moveName);
    if (mv.id === "struggle") return "발버둥";
    return this.moveKo.get(mv.id) ?? mv.name;
  }

  private needs(side: SimSide): boolean {
    const req = side.activeRequest;
    return !!req && !req.wait && !side.isChoiceDone();
  }

  /** 상대 선택: 대부분은 가장 센 기술(위력 × 상성 × 자속 × 명중), 가끔 아무 기술 */
  private aiChoice(): string {
    const req = this.battle.p2.activeRequest;
    if (req?.forceSwitch) {
      const i = this.battle.p2.pokemon.findIndex((p) => !p.isActive && !p.fainted);
      return `switch ${i + 1}`;
    }
    const me = this.battle.p2.active[0];
    const foe = this.battle.p1.active[0];
    const moves = movesOf(req);
    const scored = moves.map((m, i) => {
      if (m.disabled) return { i, s: -1 };
      const mv = dex.moves.get(m.id);
      if (mv.category === "Status") return { i, s: 12 };
      const types = foe.getTypes();
      const eff = dex.getImmunity(mv.type, types) ? 2 ** dex.getEffectiveness(mv.type, types) : 0;
      const stab = me.getTypes().includes(mv.type) ? 1.5 : 1;
      const acc = mv.accuracy === true ? 100 : mv.accuracy;
      return { i, s: ((mv.basePower || 50) * eff * stab * acc) / 100 };
    });
    const ok = scored.filter((x) => x.s >= 0);
    if (ok.length === 0) return "default";
    const pick = Math.random() < 0.8 ? ok.reduce((a, b) => (b.s > a.s ? b : a)) : ok[Math.floor(Math.random() * ok.length)];
    return `move ${pick.i + 1}`;
  }

  private drive(myChoice: string | null): BattleEvent[] {
    if (this.needs(this.battle.p2)) this.battle.choose("p2", this.aiChoice());
    if (myChoice && !this.battle.choose("p1", myChoice)) {
      // 교체를 막는 특성(그림자밟기 등)이 숨어 있으면 교체가 거부될 수 있습니다. 그 턴을 다시 고르게 합니다.
      if (myChoice.startsWith("switch")) return [{ type: "text", text: "지금은 교체할 수 없다!" }];
      throw new Error(`엔진이 선택을 거부했습니다: ${myChoice}`);
    }
    let guard = 0;
    while (!this.battle.ended && this.needs(this.battle.p2) && guard++ < 10) this.battle.choose("p2", this.aiChoice());
    return this.parse();
  }

  private who(ident: string): { side: Side; idx: number; name: string; label: string } {
    const side: Side = ident.startsWith("p1") ? "p" : "e";
    const name = ident.slice(ident.indexOf(":") + 2);
    return { side, idx: this.names[side].indexOf(name), name, label: side === "e" ? `상대 ${name}` : name };
  }

  private hpOf(condition: string, key: string): { hp: number; max: number } {
    const [cur] = condition.split(" ");
    const [hp, max] = cur.split("/").map(Number);
    if (max) this.maxHp.set(key, max);
    return { hp, max: max || this.maxHp.get(key) || 1 };
  }

  /** 엔진 기록(log) 중 새 줄을 화면 이벤트로 바꿉니다. */
  private parse(): BattleEvent[] {
    const ev: BattleEvent[] = [];
    const lines = this.battle.log.slice(this.logAt);
    this.logAt = this.battle.log.length;
    // 효과가 굉장했다/별로였다 줄은 데미지 줄 바로 앞에 나옵니다. 다음 기술 데미지에 붙여 맞는 소리를 고릅니다.
    let pendingHit: "super" | "weak" | null = null;
    for (let k = 0; k < lines.length; k++) {
      let line = lines[k];
      if (line.startsWith("|split|")) {
        // 정확한 HP가 들어 있는 비밀 줄만 씁니다.
        line = lines[k + 1];
        k += 2;
      }
      const a = line.split("|").slice(1);
      const t = a[0];
      const from = a.find((x) => x?.startsWith("[from]"));
      switch (t) {
        case "switch":
        case "drag": {
          const w = this.who(a[1]);
          this.hpOf(a[3], w.side + w.idx);
          // 쓰러지지 않은 포켓몬이 나와 있었으면 먼저 볼로 돌려보냅니다.
          const prev = this.onField[w.side];
          if (prev >= 0) {
            const prevName = this.names[w.side][prev];
            if (t === "switch") ev.push({ type: "text", text: w.side === "p" ? `돌아와, ${prevName}!` : `${josa(this.trainer.name, "은", "는")} ${josa(prevName, "을", "를")} 거둬들였다!` });
            ev.push({ type: "recall", side: w.side });
          }
          this.onField[w.side] = w.idx;
          ev.push({ type: "text", text: w.side === "p" ? `가랏! ${w.name}!` : `${josa(this.trainer.name, "은", "는")} ${josa(w.name, "을", "를")} 내보냈다!` });
          ev.push({ type: "switch", side: w.side, idx: w.idx });
          break;
        }
        case "move": {
          const w = this.who(a[1]);
          const mv = dex.moves.get(a[2]);
          ev.push({ type: "text", text: `${w.label}의 ${this.ko(a[2])}!` });
          if (!a.includes("[still]")) {
            const target = a[3] ? this.who(a[3]) : null;
            const selfTarget = mv.target === "self" || mv.target === "allySide" || mv.target === "allyTeam" || (!!target && target.side === w.side);
            ev.push({ type: "move", side: w.side, moveType: mv.type.toLowerCase(), category: mv.category, selfTarget });
          }
          break;
        }
        case "-damage":
        case "-heal": {
          const w = this.who(a[1]);
          const c = this.hpOf(a[2], w.side + w.idx);
          const hit = t === "-damage" && !from ? (pendingHit ?? "normal") : undefined;
          if (t === "-damage" && !from) pendingHit = null;
          ev.push({ type: "hp", side: w.side, idx: w.idx, hp: c.hp, max: c.max, damage: t === "-damage", hit });
          if (t === "-heal") ev.push({ type: "text", text: `${w.label}의 체력이 회복되었다!` });
          else if (from) {
            const src = from.replace("[from] ", "");
            const why: Record<string, string> = { brn: "화상", psn: "독", tox: "독", Recoil: "반동", hail: "싸라기눈", sandstorm: "모래바람" };
            ev.push({ type: "text", text: `${josa(w.label, "은", "는")} ${why[src] ?? src} 데미지를 입었다!` });
          }
          break;
        }
        case "-crit":
          ev.push({ type: "text", text: "급소에 맞았다!" });
          break;
        case "-supereffective":
          pendingHit = "super";
          ev.push({ type: "text", text: "효과가 굉장했다!" });
          break;
        case "-resisted":
          pendingHit = "weak";
          ev.push({ type: "text", text: "효과가 별로인 듯하다…" });
          break;
        case "-immune":
          ev.push({ type: "text", text: `${this.who(a[1]).label}에게는 효과가 없는 것 같다…` });
          break;
        case "-miss":
          ev.push({ type: "text", text: `${this.who(a[1]).label}의 공격은 빗나갔다!` });
          break;
        case "-fail":
          ev.push({ type: "text", text: "그러나 실패했다!" });
          break;
        case "-hitcount":
          ev.push({ type: "text", text: `${a[2]}번 맞았다!` });
          break;
        case "-status": {
          const w = this.who(a[1]);
          ev.push({ type: "status", side: w.side, idx: w.idx, status: a[2] });
          ev.push({ type: "text", text: `${josa(w.label, "은", "는")} ${STATUS_KO[a[2]] ?? a[2]} 상태가 되었다!` });
          break;
        }
        case "-curestatus": {
          const w = this.who(a[1]);
          ev.push({ type: "status", side: w.side, idx: w.idx, status: "" });
          ev.push({ type: "text", text: `${w.label}의 ${STATUS_KO[a[2]] ?? a[2]} 상태가 나았다!` });
          break;
        }
        case "-boost":
        case "-unboost": {
          const w = this.who(a[1]);
          const n = Number(a[3]);
          const how = t === "-boost" ? (n >= 2 ? "크게 올라갔다" : "올라갔다") : n >= 2 ? "크게 떨어졌다" : "떨어졌다";
          ev.push({ type: "text", text: `${w.label}의 ${josa(STAT_KO[a[2]] ?? a[2], "이", "가")} ${how}!` });
          break;
        }
        case "cant": {
          const w = this.who(a[1]);
          const why: Record<string, string> = {
            par: "몸이 저려서 움직일 수 없다!",
            slp: "쿨쿨 잠들어 있다.",
            frz: "얼어 버려서 움직일 수 없다!",
            flinch: "풀이 죽어 움직일 수 없다!",
            recharge: "반동으로 움직일 수 없다!",
          };
          const text = why[a[2]] ?? (/taunt/i.test(a[2]) ? `도발당해서 ${a[3] ? josa(this.ko(a[3]), "을", "를") : "그 기술을"} 쓸 수 없다!` : "움직일 수 없다!");
          ev.push({ type: "text", text: `${josa(w.label, "은", "는")} ${text}` });
          break;
        }
        case "-start":
        case "-activate": {
          if (t === "-start" && /taunt/i.test(a[2] ?? "")) ev.push({ type: "text", text: `${josa(this.who(a[1]).label, "은", "는")} 도발에 넘어가 버렸다!` });
          if (/confusion/i.test(a[2] ?? "")) {
            const w = this.who(a[1]);
            ev.push({ type: "text", text: t === "-start" ? `${josa(w.label, "은", "는")} 혼란에 빠졌다!` : `${josa(w.label, "은", "는")} 혼란해 있다!` });
          }
          break;
        }
        case "-weather": {
          if (a.includes("[upkeep]")) break;
          const weather: Record<string, string> = {
            Hail: "싸라기눈이 내리기 시작했다!",
            SunnyDay: "햇살이 강해졌다!",
            RainDance: "비가 내리기 시작했다!",
            Sandstorm: "모래바람이 불기 시작했다!",
            none: "날씨가 원래대로 돌아왔다.",
          };
          if (weather[a[1]]) ev.push({ type: "text", text: weather[a[1]] });
          break;
        }
        case "faint": {
          const w = this.who(a[1]);
          ev.push({ type: "faint", side: w.side, idx: w.idx });
          this.onField[w.side] = -1;
          ev.push({ type: "text", text: `${josa(w.label, "은", "는")} 쓰러졌다!` });
          break;
        }
        case "turn":
          ev.push({ type: "turn", n: Number(a[1]) });
          break;
        case "win":
          ev.push({ type: "text", text: a[1] === "나" ? `${this.trainer.name}에게 이겼다!` : `${this.trainer.name}에게 졌다…` });
          ev.push({ type: "end", won: a[1] === "나" });
          break;
        case "tie":
          ev.push({ type: "text", text: "승부가 나지 않았다!" });
          ev.push({ type: "end", won: false });
          break;
        default:
          break;
      }
    }
    return ev;
  }
}

/** 엔진 요청에서 지금 쓸 수 있는 기술 목록 (교체 요청 등 기술 선택이 아니면 빈 목록) */
function movesOf(req: SimSide["activeRequest"]): { id: string; disabled?: boolean | string }[] {
  if (!req || !("active" in req)) return [];
  return req.active?.[0]?.moves ?? [];
}
