/**
 * 모의 전투 엔진 회귀 테스트 (실제 @pkmn/sim으로 돌립니다). 실행: npm test
 * 기술 버튼은 엔진의 이번 턴 요청(activeRequest.active[0].moves) 기준이어야 합니다.
 */
import { describe, expect, it } from "vitest";
import { BattleEngine, type BattleUnit } from "./engine";

// 서버 pokemon_id(하나 도감) + 494 = 전국 도감 번호, 기술 id = 엔진 기술 번호
const SPLASH = { id: 150, name: "튀어오르기" };
const DIG = { id: 91, name: "구멍파기" };
const unit = (pid: number, name: string, level: number, moves: BattleUnit["moves"]): BattleUnit => ({ pid, name, level, moves });
const AUDINO = 37; // 다부니 (531)
const TEPIG = 4; // 뚜꾸리 (498)
const KLINK = 105; // 기어르 (599, 강철)
const MAGNEZONE = -32; // 자포코일 (462, 특성 자력: 강철 타입 교체 막음)

const trainer = { name: "시험", category: "gym-leader" };
const moved = (events: ReturnType<BattleEngine["act"]>, side: "p" | "e") => events.some((e) => e.type === "move" && e.side === side);

describe("기술 선택은 엔진 요청 기준", () => {
  it("PP를 모두 쓰면 발버둥 한 칸이 나오고, 골라서 전투가 이어진다", () => {
    const engine = new BattleEngine([unit(AUDINO, "다부니", 100, [SPLASH])], [unit(AUDINO, "다부니", 100, [SPLASH])], trainer);
    engine.start();
    let guard = 0;
    while (engine.options().moves[0]?.note !== "PP 없음" && guard++ < 100) {
      const first = engine.options().moves[0];
      expect(first.disabled).toBe(false);
      engine.act({ kind: "move", index: first.index });
    }
    const opts = engine.options();
    expect(opts.moves).toHaveLength(1);
    expect(opts.moves[0].name).toBe("발버둥");
    expect(opts.moves[0].disabled).toBe(false);
    const events = engine.act({ kind: "move", index: opts.moves[0].index });
    expect(moved(events, "p")).toBe(true); // 발버둥을 실제로 썼음
    expect(events.some((e) => e.type === "hp" && e.side === "e" && e.damage)).toBe(true);
  });

  it("두 번째 칸의 구멍파기: 다음 턴에는 그 기술 한 칸(번호 0)만 나오고 턴이 진행된다", () => {
    const engine = new BattleEngine([unit(AUDINO, "다부니", 100, [SPLASH, DIG])], [unit(AUDINO, "다부니", 100, [SPLASH])], trainer);
    engine.start();
    const before = engine.options();
    expect(before.moves.map((m) => m.name)).toEqual(["튀어오르기", "구멍파기"]);
    engine.act({ kind: "move", index: before.moves[1].index }); // 1턴째: 땅에 숨음

    const locked = engine.options();
    expect(locked.moves).toHaveLength(1);
    expect(locked.moves[0]).toMatchObject({ name: "구멍파기", index: 0, note: "이어서 사용" });
    const events = engine.act({ kind: "move", index: locked.moves[0].index }); // 2턴째: 공격
    expect(events.some((e) => e.type === "hp" && e.side === "e" && e.damage)).toBe(true);
    expect(engine.options().moves.map((m) => m.name)).toEqual(["튀어오르기", "구멍파기"]); // 다시 평소대로
  });

  it("교체를 막는 상대(자력 vs 강철 타입): 교체를 보내면 '교체할 수 없다'가 나오고 멈추지 않으며, 그 뒤로 trapped가 된다", () => {
    const engine = new BattleEngine(
      [unit(KLINK, "기어르", 50, [SPLASH]), unit(TEPIG, "뚜꾸리", 50, [SPLASH])],
      [unit(MAGNEZONE, "자포코일", 50, [SPLASH])],
      trainer,
    );
    engine.start();
    // 상대 특성이 드러나기 전에는 엔진도 "막혔을 수 있음"만 알려 주므로 교체를 시도할 수 있습니다 (게임과 같음).
    expect(engine.options().trapped).toBe(false);
    const events = engine.act({ kind: "switch", index: 1 });
    expect(events).toEqual([{ type: "text", text: "지금은 교체할 수 없다!" }]);
    expect(engine.options().trapped).toBe(true); // 이제 교체 버튼을 막음
    expect(moved(engine.act({ kind: "move", index: 0 }), "p")).toBe(true); // 그 턴은 기술로 다시 고를 수 있음
  });

  it("평소 턴에는 기술 4칸이 원래 순서와 번호 그대로 나온다", () => {
    const engine = new BattleEngine([unit(AUDINO, "다부니", 50, [SPLASH, DIG])], [unit(TEPIG, "뚜꾸리", 50, [SPLASH])], trainer);
    engine.start();
    const opts = engine.options();
    expect(opts.trapped).toBe(false);
    expect(opts.moves.map((m) => [m.index, m.note])).toEqual([
      [0, ""],
      [1, ""],
    ]);
    expect(moved(engine.act({ kind: "move", index: 0 }), "p")).toBe(true);
  });
});
