/** 세이브 묵데이터 규칙 테스트. 실행: npm test */
import { describe, expect, it } from "vitest";
import { getVersion, loadSaveFor, SAVES, saveById, saveIdFor, toggleVersion } from "./gameSave";

const ALL_TRAINERS = [
  "chili", "cilan", "cress", "lenora", "burgh", "elesa", "clay", "skyla", "brycen", "drayden", "iris",
  "shauntal", "grimsley", "caitlin", "marshal", "alder", "ghetsis",
  "n-accumula-town", "n-nacrene-city", "n-nimbasa-city", "n-chargestone-cave", "n-castle-black", "n-castle-white",
];

describe("세이브 묵데이터", () => {
  it("관장 세이브는 1~8번 순서대로 있고, 배지 수와 스토리 단계가 관장 순서와 맞다", () => {
    for (let n = 1; n <= 8; n++) {
      const s = saveById(`gym-${n}`);
      expect(s, `gym-${n}`).not.toBeNull();
      expect(s?.badges).toBe(n - 1);
      expect(s?.stage).toBe(n - 1);
    }
    expect(saveById("league")?.badges).toBe(8);
  });

  it("파티는 6번째 관장 전까지 4마리, 6번째 관장부터 6마리", () => {
    for (const s of SAVES) {
      const want = s.id === "league" || (s.id.startsWith("gym-") && Number(s.id.slice(4)) >= 6) ? 6 : 4;
      expect(s.party, s.id).toHaveLength(want);
    }
  });

  it("뒤 세이브일수록 가장 높은 레벨이 오르고, 플레이 시간도 늘어난다", () => {
    const order = ["n-1", ...Array.from({ length: 8 }, (_, i) => `gym-${i + 1}`), "league"].map((id) => saveById(id)!);
    for (let i = 1; i < order.length; i++) {
      expect(Math.max(...order[i].party.map((p) => p.level))).toBeGreaterThan(Math.max(...order[i - 1].party.map((p) => p.level)));
      expect(order[i].play_minutes).toBeGreaterThan(order[i - 1].play_minutes);
    }
  });

  it("모든 상대가 있는 세이브에 연결된다 (8번 관장은 블랙·화이트 같은 시점)", () => {
    for (const id of ALL_TRAINERS) expect(saveById(saveIdFor(id)), id).not.toBeNull();
    expect(saveIdFor("drayden")).toBe(saveIdFor("iris"));
    expect(saveIdFor("n-castle-black")).toBe("league");
    expect(saveIdFor("n-accumula-town")).toBe("n-1");
  });

  it("관장을 누르면 그 시점 세이브로 바뀐다", () => {
    expect(loadSaveFor("lenora").id).toBe("gym-2");
    expect(loadSaveFor("skyla").party).toHaveLength(6);
  });
});

describe("게임 버전", () => {
  it("기본은 블랙이고 로고(toggleVersion)를 누를 때마다 바뀐다", () => {
    expect(getVersion()).toBe("black");
    expect(toggleVersion()).toBe("white");
    expect(toggleVersion()).toBe("black");
  });
});
