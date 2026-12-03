/** 스토리 판단 규칙 테스트 (서버 데이터는 필요한 만큼만 흉내). 실행: npm test */
import { describe, expect, it } from "vitest";
import encounterStages from "../data/story/encounter-stages.json";
import saves from "../data/saves/mock-saves.json";
import type { PokemonDetail, TrainerDetail } from "../api/client";
import { FIRST_GYM_LEADER, firstGymLeaderFor, PLAYER_STARTER_ID, starterOf, POSTGAME_STAGE, STAGE_TRAINERS, STARTER_GIFT_ID, STORY_STAGES, SURF_STAGE } from "../config/storyProgress";
import { makeStoryInfo, type StoryData } from "./storyAvailability";
import { nStoryRequirement, openNStories } from "./unlock";

const mon = (id: number, name: string) => ({ id, name, types: ["normal"] });
/** 단계별 대표 상대의 에이스 레벨 (실제 서버 값: 콘 14, 알로에 20, … 망초 50) */
const ACES = [14, 20, 23, 27, 31, 35, 39, 43, 50];
const stageTrainers = ACES.map(
  (lv, i) => ({ id: STAGE_TRAINERS[i], name: "", category: "gym-leader", type: null, badge_order: i + 1, image: "", party: [{ pokemon_id: 10, name: "", types: [], level: lv, image: null }] }) as unknown as TrainerDetail,
);
const detail = (id: number, chain: { from: number; to: number; condition: string }[] = []) =>
  ({ id, name: String(id), types: [], image: null, base_stat_total: 0, evolution_chain: chain.map((c) => ({ from: { id: c.from, name: "" }, to: { id: c.to, name: "" }, condition: c.condition })) }) as unknown as PokemonDetail;

// 1번도로: 보르쥐(10)·곤율랭(65), 꿈터: 원숭이 셋(17·19·21), 바람개비숲: 원숭이 셋, 설화시티(52): 고디탱(80)·유니란(83)
const data: StoryData = {
  placeIds: [1, 26, 28, 52],
  places: [
    [mon(10, "보르쥐"), mon(65, "곤율랭")],
    [mon(17, "야나프"), mon(19, "바오프"), mon(21, "앗차프")],
    [mon(17, "야나프"), mon(19, "바오프"), mon(21, "앗차프")],
    [mon(80, "고디탱"), mon(83, "유니란")],
  ],
  details: [
    detail(18, [{ from: 17, to: 18, condition: "리프의돌" }]),
    detail(5, [{ from: 4, to: 5, condition: "레벨 17" }]),
    detail(2, [{ from: 1, to: 2, condition: "레벨 17" }]),
  ],
  stageTrainers,
};

describe("스토리 판단 (뚜꾸리를 고른 블랙)", () => {
  const forCress = makeStoryInfo(FIRST_GYM_LEADER, 17, "black", data);

  it("세이브 파티의 시작 포켓몬으로 1번째 관장을 정함 (주리비얀 → 팟, 뚜꾸리 → 콘, 수댕이 → 덴트)", () => {
    expect(starterOf([5, 17, 12])).toBe(4); // 차오꿀 → 뚜꾸리
    expect(starterOf([3])).toBe(1);
    expect(starterOf([9])).toBe(7);
    expect(firstGymLeaderFor(1)).toBe("chili");
    expect(firstGymLeaderFor(4)).toBe("cress");
    expect(firstGymLeaderFor(7)).toBe("cilan");
    expect(starterOf(saves[1].party.map((p) => p.pid))).toBe(4); // gym-1 세이브는 뚜꾸리
  });

  it("1번째 관장은 뚜꾸리에 맞춰 콘", () => {
    expect(PLAYER_STARTER_ID).toBe(4);
    expect(FIRST_GYM_LEADER).toBe("cress");
    expect(STAGE_TRAINERS[0]).toBe("cress");
  });

  it("1번도로의 곤율랭은 파도타기로 가는 깊은 풀숲에만 나와서 1번째 관장 전에는 못 구함", () => {
    const info = forCress(65);
    expect(info.available).toBe(false);
    expect(info.firstStage).toBe(SURF_STAGE);
    expect(forCress(10).available).toBe(true); // 같은 1번도로의 보르쥐는 바로 잡힘
  });

  it("꿈터 선물 원숭이는 뚜꾸리에 맞는 야나프만, 나머지 원숭이는 바람개비숲부터", () => {
    expect(STARTER_GIFT_ID).toBe(17);
    expect(forCress(17).available).toBe(true);
    expect(forCress(19).available).toBe(false);
    expect(forCress(19).firstStage).toBe(2);
    expect(forCress(21).firstStage).toBe(2);
  });

  it("시작 포켓몬은 고른 뚜꾸리 계열만, 다른 스타팅은 스토리에서 못 구함", () => {
    expect(forCress(4).available).toBe(true);
    expect(forCress(5).available).toBe(true); // 차오꿀 (레벨 17 진화)
    const snivy = forCress(1);
    expect(snivy.available).toBe(false);
    expect(snivy.tag).toBe("다른 스타팅");
    expect(forCress(2).tag).toBe("다른 스타팅");
    expect(snivy.firstStage).toBeGreaterThan(POSTGAME_STAGE);
  });

  it("버전 전용: 블랙에서는 유니란을 못 구하고, 화이트에서는 고디탱을 못 구함", () => {
    const black = makeStoryInfo("drayden", 46, "black", data);
    const white = makeStoryInfo("drayden", 46, "white", data);
    expect(black(80).available).toBe(true);
    expect(black(83).available).toBe(false);
    expect(black(83).tag).toBe("화이트 전용");
    expect(white(83).available).toBe(true);
    expect(white(80).tag).toBe("블랙 전용");
  });

  it("넝쿨마을의 N 상대: 아직 꿈터에 못 가서 선물 원숭이도 없음, 1번도로 풀숲 포켓몬은 있음", () => {
    const forN1 = makeStoryInfo("n-accumula-town", 9, "black", data);
    expect(forN1(17).available).toBe(false);
    expect(forN1(10).available).toBe(true);
    expect(forN1(65).available).toBe(false);
  });
});

describe("출현 시점 표와 세이브 묵데이터", () => {
  it("encounter-stages.json은 화면의 스토리 단계·대표 상대와 같은 기준으로 만들어짐", () => {
    expect(encounterStages.stages).toEqual(STORY_STAGES.map((s) => s.places));
    expect(encounterStages.stage_trainers).toEqual([...STAGE_TRAINERS]);
    expect(encounterStages.late["1"]["65"]).toBe(SURF_STAGE); // 1번도로 곤율랭
    expect(encounterStages.late["26"]["21"]).toBe(99); // 꿈터 앗차프는 선물
  });

  it("세이브 묵데이터는 뚜꾸리 계열과 꿈터 선물 야나프 계열만 씀 (앗차프·다른 스타팅 없음)", () => {
    const pids = new Set(saves.flatMap((s) => s.party.map((p) => p.pid)));
    for (const other of [1, 2, 3, 7, 8, 9, 19, 20, 21, 22]) expect(pids.has(other)).toBe(false);
    expect(pids.has(17) || pids.has(18)).toBe(true);
    expect(saves.every((s) => s.party.some((p) => [4, 5, 6].includes(p.pid)))).toBe(true);
  });
});

describe("N 스토리 열림 (세이브 진행에 맞춤)", () => {
  const stories = ["n-accumula-town", "n-nacrene-city", "n-nimbasa-city", "n-chargestone-cave", "n-castle-black"];

  it("각 N 스토리의 조건", () => {
    expect(nStoryRequirement("n-accumula-town")).toEqual({ gym: 1 });
    expect(nStoryRequirement("n-nacrene-city")).toEqual({ gym: 2 });
    expect(nStoryRequirement("n-nimbasa-city")).toEqual({ gym: 4 });
    expect(nStoryRequirement("n-chargestone-cave")).toEqual({ gym: 6 });
    expect(nStoryRequirement("n-castle-black")).toEqual({ champion: true });
  });

  it("열린 관장·챔피언에 따라 차례로 열림", () => {
    expect(openNStories(stories, 1, false)).toBe(1);
    expect(openNStories(stories, 2, false)).toBe(2);
    expect(openNStories(stories, 3, false)).toBe(2);
    expect(openNStories(stories, 4, false)).toBe(3);
    expect(openNStories(stories, 6, false)).toBe(4);
    expect(openNStories(stories, 8, false)).toBe(4);
    expect(openNStories(stories, 8, true)).toBe(5);
  });
});
