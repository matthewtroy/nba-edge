import fs from "fs";
import path from "path";
import { describe, expect, it } from "vitest";
import { assessR1Rate, duplicateCappedPlayer, r1RateOverProbability } from "../lib/r1-rate";
import { detectEngineAbsenceSituations } from "../lib/absence-angle-engine";
import { filterCardLegsToLatestPull, pricesFromLatestPull } from "../lib/latest-pull";
import { formatBettablePrice } from "../lib/bettable-price";
import { r1RateScorecardBet } from "../lib/bet-scorecard";
import type { InjuryEntry, PickLeg, PlayerGameLog, SlateGame } from "../lib/types";
import type { GameLogCacheFile } from "../lib/game-log-cache";

const NURKIC = "3102530";

function game(partial: Partial<PlayerGameLog> & Pick<PlayerGameLog, "gameId" | "date" | "minutes">): PlayerGameLog {
  return {
    pts: 10,
    reb: 5,
    ast: 2,
    threes: 1,
    source: "espn",
    ...partial,
  };
}

function peersFromCache(cache: GameLogCacheFile) {
  return Object.entries(cache)
    .filter(([, row]) => row.logs?.length)
    .map(([id, row]) => ({
      id,
      position: row.position,
      teamId: row.teamId,
      logs: row.logs,
    }));
}

function leg(partial: Partial<PickLeg> & Pick<PickLeg, "id" | "playerId" | "playerName" | "market" | "line">): PickLeg {
  return {
    gameId: "g",
    team: "Utah Jazz",
    opponent: "Portland Trail Blazers",
    headshotUrl: "",
    probability: 0.55,
    fairPrice: 1.8,
    takeAt: 1.9,
    tags: [],
    reasons: [],
    bookiePrices: { Sportsbet: 1.9 },
    ...partial,
  };
}

describe("R1-rate", () => {
  const cache = JSON.parse(
    fs.readFileSync(
      path.join(import.meta.dirname, "fixtures/live-angle-2026-12-04/game-log-cache.json"),
      "utf8"
    )
  ) as GameLogCacheFile;
  const peers = peersFromCache(cache);

  it("keeps a line below the quoted mean above 50%", () => {
    const rate = 0.38;
    const minutes = 21;
    const mean = rate * minutes;
    const ast7 = r1RateOverProbability("ast", 7, rate, minutes);
    const ast10 = r1RateOverProbability("ast", 10, rate, minutes);
    expect(mean).toBeGreaterThan(7);
    expect(ast7).toBeGreaterThan(0.5);
    expect(ast7).toBeLessThan(0.7);
    expect(ast10).toBeLessThan(ast7);
  });

  it("tags Nurkic ast 7+ from a top centre rate on a ~20 minute cap", () => {
    const row = cache[NURKIC]!;
    const assessed = assessR1Rate({
      playerId: NURKIC,
      playerName: row.playerName ?? "Jusuf Nurkic",
      position: row.position,
      teamId: row.teamId,
      logs: row.logs,
      projectedStarter: true,
      peers,
    });
    expect(assessed).not.toBeNull();
    const ast = assessed!.stats.find((stat) => stat.stat === "ast");
    expect(ast).toBeTruthy();
    expect(assessed!.projectedMinutes).toBeGreaterThan(18);
    expect(assessed!.projectedMinutes).toBeLessThan(22);
    expect(assessed!.gamesBack).toBe(4);
    const mean = ast!.perMinute * assessed!.projectedMinutes;
    const p = r1RateOverProbability("ast", 7, ast!.perMinute, assessed!.projectedMinutes);
    expect(7).toBeLessThan(mean);
    expect(p).toBeGreaterThan(0.5);
    expect(p).toBeLessThanOrEqual(0.92);
    const line = assessed!.evidence("ast");
    expect(line).toMatch(
      /^Per-minute: Nurkic \d\.\d\d ast\/min \(top \d+% of centres\) on a 20-min cap, game 4 back, projected 20 min$/
    );
  });

  it("does not tag a bench player with a high rate and no minutes cap or rise", () => {
    const logs = [1, 2, 3].map((n) =>
      game({ gameId: `b${n}`, date: `2026-11-${10 + n}`, minutes: 28, ast: 16, pts: 8, reb: 3 })
    );
    const assessed = assessR1Rate({
      playerId: "bench",
      playerName: "Bench Guard",
      position: "PG",
      teamId: "1",
      logs,
      projectedStarter: false,
      peers: [
        { id: "bench", position: "PG", teamId: "1", logs },
        ...[1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({
          id: `g${n}`,
          position: "PG",
          teamId: "9",
          logs: [1, 2, 3].map((d) =>
            game({ gameId: `g${n}-${d}`, date: `2026-11-${10 + d}`, minutes: 30, ast: 4 })
          ),
        })),
      ],
    });
    expect(assessed).toBeNull();
  });

  it("does not tag a capped starter whose per-minute rate is ordinary", () => {
    const dates = [
      "2026-10-22",
      "2026-10-24",
      "2026-10-26",
      "2026-10-28",
      "2026-10-30",
      "2026-11-02",
      "2026-11-10",
      "2026-11-12",
      "2026-11-14",
    ];
    const logs = dates.map((date, index) =>
      game({
        gameId: `c-${date}`,
        date,
        minutes: index >= 6 ? 20 : 0,
        ast: index >= 6 ? 1 : 0,
        pts: index >= 6 ? 4 : 0,
        reb: index >= 6 ? 3 : 0,
        threes: 0,
      })
    );
    const mateLogs = dates.map((date) =>
      game({ gameId: `c-${date}`, date, minutes: 30, ast: 5, pts: 15, reb: 4 })
    );
    const ordinary = [1, 2, 3].map((d) =>
      game({ gameId: `o-${d}`, date: `2026-11-${10 + d}`, minutes: 24, ast: 2, pts: 8, reb: 6 })
    );
    const assessed = assessR1Rate({
      playerId: "cap",
      playerName: "Average Big",
      position: "C",
      teamId: "26",
      logs,
      projectedStarter: true,
      peers: [
        { id: "cap", position: "C", teamId: "26", logs },
        { id: "mate", position: "PG", teamId: "26", logs: mateLogs },
        ...[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => ({
          id: `c${n}`,
          position: "C",
          teamId: "8",
          logs: ordinary.map((row, index) => ({ ...row, gameId: `c${n}-${index}` })),
        })),
      ],
    });
    expect(assessed?.stats.find((stat) => stat.stat === "ast") ?? null).toBeNull();
    expect(assessed).toBeNull();
  });

  it("keeps one leg when the same capped player is listed twice", () => {
    const ast = leg({
      id: "n-ast",
      playerId: NURKIC,
      playerName: "Jusuf Nurkic",
      market: "ast",
      line: 7,
      tags: ["R1-rate", "Projected starter"],
    });
    const reb = leg({
      id: "n-reb",
      playerId: NURKIC,
      playerName: "Jusuf Nurkic",
      market: "reb",
      line: 7,
      tags: ["R1-rate", "Projected starter"],
    });
    expect(duplicateCappedPlayer([ast, reb])).toBe(true);
    expect(duplicateCappedPlayer([ast])).toBe(false);
  });
});

describe("usage-weighted absences", () => {
  it("drops Martin off Washington pts and Flagg reb, and keeps Brown on Embiid ast", () => {
    const cache = JSON.parse(
      fs.readFileSync(
        path.join(import.meta.dirname, "fixtures/angle-quality-2026-12-05.json"),
        "utf8"
      )
    ) as GameLogCacheFile;
    const logsByPlayer = new Map(Object.entries(cache).map(([id, row]) => [id, row.logs]));
    const picks: PickLeg[] = [
      leg({
        id: "4278078-pts-20",
        playerId: "4278078",
        playerName: "P.J. Washington",
        team: "Dallas Mavericks",
        market: "pts",
        line: 20,
        gameId: "401909451",
      }),
      leg({
        id: "5041939-reb-7",
        playerId: "5041939",
        playerName: "Cooper Flagg",
        team: "Dallas Mavericks",
        market: "reb",
        line: 7,
        gameId: "401909451",
      }),
      leg({
        id: "3059318-ast-5",
        playerId: "3059318",
        playerName: "Joel Embiid",
        team: "Philadelphia 76ers",
        market: "ast",
        line: 5,
        gameId: "401909450",
      }),
    ];
    for (const [id, row] of Object.entries(cache)) {
      if (picks.some((pick) => pick.playerId === id)) continue;
      picks.push(
        leg({
          id: `${id}-pts-10`,
          playerId: id,
          playerName: row.playerName ?? id,
          team: row.teamId === "20" ? "Philadelphia 76ers" : "Dallas Mavericks",
          market: "pts",
          line: 10,
          gameId: row.teamId === "20" ? "401909450" : "401909451",
        })
      );
    }
    const injuries: InjuryEntry[] = [
      {
        playerId: "3138160",
        playerName: "Caleb Martin",
        teamId: "6",
        teamName: "Dallas Mavericks",
        gameId: "401909451",
        status: "Out",
        source: "NBA Official",
      },
      {
        playerId: "3917376",
        playerName: "Jaylen Brown",
        teamId: "20",
        teamName: "Philadelphia 76ers",
        gameId: "401909450",
        status: "Out",
        source: "NBA Official",
      },
    ];
    const slate: SlateGame[] = [
      {
        id: "401909450",
        startTime: "2026-12-05T00:00:00Z",
        startTimeSydney: "11:00am",
        homeTeam: "Atlanta Hawks",
        awayTeam: "Philadelphia 76ers",
        homeTeamId: "1",
        awayTeamId: "20",
        homeB2B: false,
        awayB2B: false,
        status: "scheduled",
      },
      {
        id: "401909451",
        startTime: "2026-12-05T02:30:00Z",
        startTimeSydney: "1:30pm",
        homeTeam: "Dallas Mavericks",
        awayTeam: "San Antonio Spurs",
        homeTeamId: "6",
        awayTeamId: "24",
        homeB2B: false,
        awayB2B: false,
        status: "scheduled",
      },
    ];
    const situations = detectEngineAbsenceSituations({
      injuries,
      picks,
      logsByPlayer,
      slate,
    });
    const martinOn = (playerId: string, market: string) =>
      situations.filter(
        (situation) =>
          situation.beneficiaryPlayerIds.includes(playerId) &&
          situation.causePlayerIds.includes("3138160") &&
          (situation.markets ?? []).includes(market as "pts")
      );
    expect(martinOn("4278078", "pts")).toEqual([]);
    expect(martinOn("5041939", "reb")).toEqual([]);
    const embiid = situations.filter(
      (situation) =>
        situation.beneficiaryPlayerIds.includes("3059318") &&
        situation.causePlayerIds.includes("3917376") &&
        (situation.markets ?? []).includes("ast")
    );
    expect(embiid.length).toBeGreaterThan(0);
    expect(embiid[0]!.headline).toMatch(/With Brown out/);
  });
});

describe("bettable prices", () => {
  it("names the bookie and the Sydney pull time", () => {
    expect(formatBettablePrice("Sportsbet", 7.5, "2026-12-05T06:03:00Z")).toBe(
      "Sportsbet $7.50 · 5:03pm"
    );
  });

  it("drops a rung the latest pull did not price", () => {
    const fresh = leg({
      id: "a-pts-20",
      playerId: "a",
      playerName: "Player A",
      market: "pts",
      line: 20,
      bookiePrices: { Sportsbet: 1.8 },
    });
    const stale = leg({
      id: "a-pts-25",
      playerId: "a",
      playerName: "Player A",
      market: "pts",
      line: 25,
      bookiePrices: { Sportsbet: 2.4 },
    });
    const latest = new Set(["player a|pts|20"]);
    expect(filterCardLegsToLatestPull([fresh, stale], latest).map((row) => row.line)).toEqual([20]);
    const prior = new Map<string, Record<string, number>>([
      ["player a|pts|20", { Sportsbet: 1.8 }],
      ["player a|pts|25", { Sportsbet: 2.4 }],
      ["other|reb|5", { TAB: 1.7 }],
    ]);
    const pulled = new Map<string, Record<string, number>>([["player a|pts|20", { Sportsbet: 1.85 }]]);
    const merged = pricesFromLatestPull(prior, pulled);
    expect(merged.has("player a|pts|25")).toBe(false);
    expect(merged.has("other|reb|5")).toBe(true);
  });

  it("records an R1-rate scorecard row", () => {
    const bet = r1RateScorecardBet({
      slateDate: "2026-12-04",
      playerName: "Jusuf Nurkic",
      sentence: "Per-minute: Nurkic 0.56 ast/min",
      market: "ast",
      line: 7,
      bookie: "Sportsbet",
      price: 1.9,
      fair: 1.7,
    });
    expect(bet.type).toBe("R1-rate");
  });
});
