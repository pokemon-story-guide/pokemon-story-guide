/** 진행 상태 저장 테스트 (진행 상태 API는 가짜 fetch로 대신). 실행: npm test */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Call = { method: string; body: unknown };

/** 서버 흉내: 받은 값을 저장하고 돌려줌. fail이면 503 */
function fakeServer(fail = false) {
  const calls: Call[] = [];
  let saved = { version: null as string | null, gym_unlocked: 1, champion_unlocked: false, n_story_cleared: 0 };
  const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({ method, body });
    if (fail) return new Response("{}", { status: 503 });
    if (method === "PATCH") saved = { ...saved, ...body };
    return new Response(JSON.stringify(saved), { status: 200, headers: { "Content-Type": "application/json" } });
  });
  return { calls, fetchMock };
}

beforeEach(() => vi.resetModules());
afterEach(() => vi.unstubAllGlobals());

describe("진행 상태 API 저장", () => {
  it("불러오면 서버 값을 쓰고, 버전이 없으면 지금 버전(블랙)을 저장한다", async () => {
    const server = fakeServer();
    vi.stubGlobal("fetch", server.fetchMock);
    const p = await import("./progress");
    await p.loadProgress();
    expect(p.getProgress().mode).toBe("server");
    expect(p.getProgress().progress.version).toBe("black");
    await vi.waitFor(() => expect(server.calls.some((c) => c.method === "PATCH" && (c.body as { version?: string }).version === "black")).toBe(true));
  });

  it("뱃지 채우기·챔피언·N 스토리를 바꾸면 바로 반영되고 PATCH로 저장된다", async () => {
    const server = fakeServer();
    vi.stubGlobal("fetch", server.fetchMock);
    const p = await import("./progress");
    await p.loadProgress();
    await p.updateProgress({ gym_unlocked: 4 });
    await p.updateProgress({ champion_unlocked: true, n_story_cleared: 2 });
    expect(p.getProgress().progress).toMatchObject({ gym_unlocked: 4, champion_unlocked: true, n_story_cleared: 2 });
    expect(server.calls.filter((c) => c.method === "PATCH").map((c) => c.body)).toEqual(
      expect.arrayContaining([{ gym_unlocked: 4 }, { champion_unlocked: true, n_story_cleared: 2 }]),
    );
  });

  it("로고로 버전을 바꾸면 서버에도 저장된다", async () => {
    const server = fakeServer();
    vi.stubGlobal("fetch", server.fetchMock);
    const p = await import("./progress");
    const g = await import("./gameSave");
    await p.loadProgress();
    g.toggleVersion();
    await vi.waitFor(() => expect(p.getProgress().progress.version).toBe("white"));
    expect(server.calls.some((c) => c.method === "PATCH" && (c.body as { version?: string }).version === "white")).toBe(true);
  });

  it("서버에 저장하지 못하면(저장소 장애) 화면에는 반영하고 이 브라우저에만 기억한다", async () => {
    const server = fakeServer(true);
    vi.stubGlobal("fetch", server.fetchMock);
    const p = await import("./progress");
    await p.loadProgress();
    expect(p.getProgress().mode).toBe("local");
    await p.updateProgress({ gym_unlocked: 3 });
    expect(p.getProgress()).toMatchObject({ mode: "local", progress: { gym_unlocked: 3 } });
  });
});
