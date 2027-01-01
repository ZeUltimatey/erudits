import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { call, errorText, readStored } from "./api";
import { formatTime, timeLeft } from "./clock";
import { GameState } from "./types";

const state = (changes: Partial<GameState>) => ({ deadline: null, paused_at: null, ...changes }) as GameState;

describe("clock", () => {
  test("counts down to the deadline and stops at zero", () => {
    expect(timeLeft(state({ deadline: 5_000 }), 2_000)).toBe(3_000);
    expect(timeLeft(state({ deadline: 5_000 }), 9_000)).toBe(0);
    expect(timeLeft(state({}), 9_000)).toBeNull();
  });
  test("stands still during a pause", () => {
    expect(timeLeft(state({ deadline: 5_000, paused_at: 1_000 }), 4_000)).toBe(4_000);
  });
  test("reads like a clock from a minute up", () => {
    expect([0, 900, 59_000, 60_000, 125_000].map(formatTime)).toEqual(["0", "1", "59", "1:00", "2:05"]);
  });
});

describe("error messages", () => {
  test("translates what the server says", () => {
    expect(errorText(404, { error: "Game instance not found." })).toBe("Spēle ar šādu kodu nav atrasta. Pārbaudi kodu.");
  });
  test("keeps Latvian explanations, also from form errors", () => {
    expect(errorText(429, { error: "Pārāk daudz spēlētāju vienlaikus." })).toBe("Pārāk daudz spēlētāju vienlaikus.");
    expect(errorText(422, { message: "Invalid", errors: { a: ["Lauks ir obligāts"] } })).toBe("Lauks ir obligāts");
  });
  test("never shows technical text", () => {
    for (const status of [0, 400, 401, 403, 404, 413, 429, 500, 502]) {
      const text = errorText(status, { message: "SQLSTATE[HY000] gone away" });
      expect(text).not.toContain("SQL");
      expect(text.length).toBeGreaterThan(10);
    }
  });
});

describe("requests never throw", () => {
  const reply = (body: string, status = 200) => vi.stubGlobal("fetch", vi.fn(async () => new Response(body, { status })));
  afterEach(() => vi.unstubAllGlobals());

  test("a good reply", async () => {
    reply('{"id":1}');
    expect(await call("x")).toEqual({ ok: true, status: 200, data: { id: 1 }, error: "" });
  });
  test("a web page instead of data counts as a server error", async () => {
    reply("<h1>fixing</h1>");
    expect(await call("x")).toMatchObject({ ok: false, status: 502 });
  });
  test("no internet", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("Failed to fetch"); }));
    expect(await call("x")).toMatchObject({ ok: false, status: 0, error: expect.stringContaining("Nav savienojuma") });
  });
  test("a server that never answers", async () => {
    vi.stubGlobal("fetch", (_: string, { signal }: RequestInit) =>
      new Promise((_done, fail) => signal!.addEventListener("abort", () => fail(signal!.reason))));
    expect(await call("x", { timeoutMs: 20 })).toMatchObject({ ok: false, status: 0 });
  });
});

describe("saved data", () => {
  const stored: Record<string, string> = { good: '{"id":"a"}', bad: "{oops", empty: "null" };
  beforeEach(() => vi.stubGlobal("localStorage", { getItem: (key: string) => stored[key] ?? null }));
  afterEach(() => vi.unstubAllGlobals());
  test("damaged or missing data counts as empty", () => {
    expect(["good", "bad", "empty", "none"].map(readStored)).toEqual([{ id: "a" }, {}, {}, {}]);
  });
});
