import fs from "fs";
import os from "os";
import path from "path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { runClvInjurySweepStep } from "../scripts/clv-injury-sweep-step";
import type { SlateGame } from "../lib/types";
import type { ClvRecheckContext } from "../lib/clv-pretip-recheck";
import { legOddsLookupKey } from "../lib/odds";

const dirs: string[] = [];

afterEach(() => {
  for (const d of dirs) fs.rmSync(d, { recursive: true, force: true });
  dirs.length = 0;
  delete process.env.ODDS_API_KEY;
});

function baseGame(tipIso: string): SlateGame {
  return {
    id: "evt-demo",
    startTime: tipIso,
    startTimeSydney: "",
    homeTeam: "Home",
    awayTeam: "Away",
    homeTeamId: "10",
    awayTeamId: "11",
    homeB2B: false,
    awayB2B: false,
    status: "scheduled",
  };
}

function seedData(root: string, tipIso: string) {
  const data = path.join(root, "public/data");
  const slateDate = "2026-12-01";
  const slateDir = path.join(data, slateDate);
  fs.mkdirSync(slateDir, { recursive: true });

  const game = baseGame(tipIso);
  fs.writeFileSync(path.join(slateDir, "slate.json"), JSON.stringify([game]));
  fs.writeFileSync(
    path.join(data, "index.json"),
    JSON.stringify({
      updatedAt: "2026-12-01T10:00:00.000Z",
      todayDate: slateDate,
      tomorrowDate: null,
      defaultDate: slateDate,
      dates: [{ date: slateDate, status: "official", statusLabel: "Official", gameCount: 1, legCount: 1, multiCount: 0, lastUpdated: "2026-12-01T10:00:00.000Z" }],
    })
  );

  const leg = {
    id: "leg-1",
    gameId: game.id,
    team: "Away",
    opponent: "Home",
    playerId: "99",
    playerName: "Player",
    headshotUrl: "",
    market: "pts",
    line: 20.5,
    probability: 0.45,
    fairPrice: 2.1,
    takeAt: 1.05,
    bestPrice: 1.95,
    bestBookie: "sportsbet",
    tags: [],
    reasons: [],
    bookiePrices: { sportsbet: 1.95, tab: 1.9 },
  };
  fs.writeFileSync(path.join(slateDir, "picks.json"), JSON.stringify([leg]));
  fs.writeFileSync(
    path.join(slateDir, "official-card.json"),
    JSON.stringify({
      publishedAt: "2026-12-01T10:00:00.000Z",
      legSnapshots: { [leg.id]: { id: leg.id, gameId: game.id, publishedPrice: 1.95, publishedBookie: "sportsbet", market: "pts", line: 20.5, probability: 0.45, fairPrice: 2.1, takeAt: 1.05, team: "Away", playerId: "99", playerName: "Player", headshotUrl: "", tags: [], reasons: [] } },
      multis: [],
    })
  );

  fs.writeFileSync(
    path.join(data, "clv-legs.json"),
    JSON.stringify({
      version: 1,
      updatedAt: "2026-12-01T10:00:00.000Z",
      legs: {
        [leg.id]: {
          legId: leg.id,
          gameId: game.id,
          slateDate,
          publishedPrice: 1.95,
          publishedBookie: "sportsbet",
          openPrice: 1.95,
        },
      },
    })
  );

  fs.writeFileSync(
    path.join(data, "odds-cache.json"),
    JSON.stringify({ creditsRemaining: 5000, oddsMap: {} })
  );
  fs.writeFileSync(path.join(data, "sweep-state.json"), JSON.stringify({ version: 1, clvRecheckedGames: {}, clvCreditsUsedSession: 0, updatedAt: "2026-12-01T10:00:00.000Z" }));
}

function mockOddsDeps(closePrice: number): Parameters<typeof runClvInjurySweepStep>[3] {
  const fetchMarkets: ClvRecheckContext["fetchMarkets"] = async () => ({
    data: {
      bookmakers: [
        {
          key: "sportsbet",
          markets: [
            {
              key: "player_points",
              outcomes: [{ name: "Player", price: closePrice, point: 20.5 }],
            },
          ],
        },
      ],
    },
    remaining: 4990,
  });
  const extractAllOdds: ClvRecheckContext["extractAllOdds"] = () => {
    const m = new Map<string, Record<string, number>>();
    const key = legOddsLookupKey("Player", "pts", 20.5);
    m.set(key, { sportsbet: closePrice, tab: closePrice - 0.02 });
    return m;
  };
  return {
    listEvents: async () => ({
      events: [{ id: "odds-1", home_team: "Home", away_team: "Away", commence_time: "" }],
    }),
    fetchMarkets,
    extractAllOdds,
  };
}

describe("CLV pretip dispatch fixture", () => {
  it("3 minutes pre-tip records final closes", async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "clv-final-"));
    dirs.push(root);
    process.env.ODDS_API_KEY = "fixture-key";
    const tip = "2026-12-01T12:00:00.000Z";
    seedData(root, tip);
    const now = new Date(Date.parse(tip) - 3 * 60 * 1000);
    const logs: string[] = [];
    const logSpy = vi.spyOn(console, "log").mockImplementation((...args) => {
      logs.push(args.map(String).join(" "));
    });

    await runClvInjurySweepStep(root, [baseGame(tip)], now, mockOddsDeps(1.88));

    const store = JSON.parse(fs.readFileSync(path.join(root, "public/data/clv-legs.json"), "utf8"));
    expect(store.legs["leg-1"].closingPrice).toBe(1.88);
    expect(store.legs["leg-1"].closeSource).toBe("final");
    expect(logs.some((l) => l.startsWith("clv pretip final:"))).toBe(true);
    logSpy.mockRestore();
  });

  it("24 minutes pre-tip records final closes", async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "clv-final-24-"));
    dirs.push(root);
    process.env.ODDS_API_KEY = "fixture-key";
    const tip = "2026-12-01T12:00:00.000Z";
    seedData(root, tip);
    const now = new Date(Date.parse(tip) - 24 * 60 * 1000);

    await runClvInjurySweepStep(root, [baseGame(tip)], now, mockOddsDeps(1.91));

    const store = JSON.parse(fs.readFileSync(path.join(root, "public/data/clv-legs.json"), "utf8"));
    expect(store.legs["leg-1"].closeSource).toBe("final");
  });

  it("79 minutes pre-tip runs early pass", async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "clv-early-"));
    dirs.push(root);
    process.env.ODDS_API_KEY = "fixture-key";
    const tip = "2026-12-01T14:00:00.000Z";
    seedData(root, tip);
    const now = new Date(Date.parse(tip) - 79 * 60 * 1000);
    const logs: string[] = [];
    const logSpy = vi.spyOn(console, "log").mockImplementation((...args) => {
      logs.push(args.map(String).join(" "));
    });

    await runClvInjurySweepStep(root, [baseGame(tip)], now, mockOddsDeps(2.05));

    const store = JSON.parse(fs.readFileSync(path.join(root, "public/data/clv-legs.json"), "utf8"));
    expect(store.legs["leg-1"].closingPrice).toBe(2.05);
    expect(store.legs["leg-1"].closeSource).toBe("early");
    expect(logs.some((l) => l.startsWith("clv pretip early:"))).toBe(true);
    logSpy.mockRestore();
  });

  it("second run in same window does not pull odds again", async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "clv-dedupe-"));
    dirs.push(root);
    process.env.ODDS_API_KEY = "fixture-key";
    const tip = "2026-12-01T12:00:00.000Z";
    seedData(root, tip);
    const now = new Date(Date.parse(tip) - 10 * 60 * 1000);
    const deps = mockOddsDeps(1.88);
    const fetchSpy = vi.fn(deps.fetchMarkets!);
    deps.fetchMarkets = fetchSpy;

    await runClvInjurySweepStep(root, [baseGame(tip)], now, deps);
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    await runClvInjurySweepStep(root, [baseGame(tip)], now, deps);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it("odds fetch error still persists store and emits warning", async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "clv-err-"));
    dirs.push(root);
    process.env.ODDS_API_KEY = "fixture-key";
    const tip = "2026-12-01T12:00:00.000Z";
    seedData(root, tip);
    const now = new Date(Date.parse(tip) - 8 * 60 * 1000);
    const logs: string[] = [];
    vi.spyOn(console, "log").mockImplementation((...args) => {
      logs.push(args.map(String).join(" "));
    });
    const deps = mockOddsDeps(1.9);
    deps.fetchMarkets = async () => {
      throw new Error("odds quota");
    };

    await runClvInjurySweepStep(root, [baseGame(tip)], now, deps);

    expect(fs.existsSync(path.join(root, "public/data/sweep-state.json"))).toBe(true);
    expect(fs.existsSync(path.join(root, "public/data/clv-legs.json"))).toBe(true);
    expect(logs.some((l) => l.includes("::warning:: clv pretip final"))).toBe(true);
  });

  it("outside pretip windows logs idle line with slate summary", async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "clv-idle-"));
    dirs.push(root);
    process.env.ODDS_API_KEY = "fixture-key";
    const tip = "2026-12-01T18:00:00.000Z";
    seedData(root, tip);
    const now = new Date(Date.parse(tip) - 3 * 60 * 60 * 1000);
    const logs: string[] = [];
    const logSpy = vi.spyOn(console, "log").mockImplementation((...args) => {
      logs.push(args.map(String).join(" "));
    });

    await runClvInjurySweepStep(root, [baseGame(tip)], now, mockOddsDeps(1.9));

    expect(logs.some((l) => l.includes("clv pretip: no games in early (40–80m)"))).toBe(true);
    expect(logs.some((l) => l.includes("slate 1 games"))).toBe(true);
    logSpy.mockRestore();
  });
});