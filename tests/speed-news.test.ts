import { describe, expect, it } from "vitest";
import type { InjuryEntry, PickLeg, PlayerGameLog, SlateGame } from "../lib/types";
import { diffNewsEvents } from "../lib/news-events";
import { rankNewsBeneficiaries } from "../lib/absence-angle-engine";
import { executeNewsOddsPull, NEWS_ODDS_COUNTS_AGAINST_SCOUT } from "../lib/news-odds-budget";
import { likelyAbsences } from "../lib/likely-absences";
import { returnFromInjuryRamp, RAMP_TAG } from "../lib/return-ramp";
import { sortLegsForSelection } from "../lib/multis";
import { alertScorecardBet, betCloseMath, rampScorecardBet } from "../lib/bet-scorecard";
import { notifyBreakingAngles } from "../lib/breaking-notify";
import { breakingAnglesFromPicks } from "../lib/breaking-angles";
import { myFeedBookies } from "../lib/my-bookies";

function game(id: string, date: string, minutes: number, extra: Partial<PlayerGameLog> = {}): PlayerGameLog {
  return {
    gameId: id,
    date,
    minutes,
    pts: 18,
    reb: 6,
    ast: 4,
    threes: 1,
    fga: 14,
    fta: 4,
    fg3a: 5,
    started: true,
    ...extra,
  };
}

function injury(playerId: string, status: InjuryEntry["status"], name = playerId): InjuryEntry {
  return {
    playerId,
    playerName: name,
    teamId: "PHI",
    teamName: "PHI",
    gameId: "g",
    status,
    source: "official",
    updatedAt: "2026-12-03T21:45:00.000Z",
  };
}

function rotationLogs(n: number): PlayerGameLog[] {
  return Array.from({ length: n }, (_, i) =>
    game(`s${i}`, `2026-11-${String(20 + i).padStart(2, "0")}`, 32)
  );
}

describe("news events", () => {
  it("creates one event when a gate-passing player goes Available to Out", () => {
    const logs = new Map<string, PlayerGameLog[]>([["embiid", rotationLogs(6)]]);
    const events = diffNewsEvents({
      previous: [injury("embiid", "Available", "Joel Embiid")],
      next: [injury("embiid", "Out", "Joel Embiid")],
      hadPrevious: true,
      at: "2026-12-03T21:45:00.000Z",
      logsByPlayer: logs,
    });
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      playerName: "Joel Embiid",
      teamName: "PHI",
      fromStatus: "Available",
      toStatus: "Out",
      source: "official",
    });
    expect(events[0]!.seasonUsageShare).toBeGreaterThan(0);
  });

  it("creates no event for a fringe player", () => {
    const logs = new Map<string, PlayerGameLog[]>([["fringe", rotationLogs(2)]]);
    const events = diffNewsEvents({
      previous: [injury("fringe", "Available")],
      next: [injury("fringe", "Out")],
      hadPrevious: true,
      at: "2026-12-03T21:45:00.000Z",
      logsByPlayer: logs,
    });
    expect(events).toHaveLength(0);
  });
});

describe("news beneficiaries", () => {
  it("keeps a starter with 3+ games with and without, and drops a short sample", () => {
    const absentId = "out";
    const absentLogs = ["w1", "w2", "w3", "w4"].map((id, i) =>
      game(id, `2026-11-${String(10 + i).padStart(2, "0")}`, 34)
    );
    const withGames = absentLogs.map((g) => game(g.gameId, g.date, 30));
    const withoutGames = ["o1", "o2", "o3", "o4"].map((id, i) =>
      game(id, `2026-11-${String(20 + i).padStart(2, "0")}`, 32, { pts: 28, ast: 8, fg3a: 7 })
    );
    const shortWithout = ["o1", "o2"].map((id, i) => game(id, `2026-11-${22 + i}`, 30));
    const shortWith = ["w1", "w2", "w3"].map((id, i) => game(id, `2026-11-${10 + i}`, 30));
    const logsByPlayer = new Map<string, PlayerGameLog[]>([
      [absentId, absentLogs],
      ["starter", [...withGames, ...withoutGames]],
      ["fringe", [...shortWith, ...shortWithout]],
    ]);
    const ranked = rankNewsBeneficiaries({
      absentId,
      absentName: "Embiid",
      logsByPlayer,
      teammates: [
        {
          playerId: "starter",
          playerName: "Maxey",
          logs: logsByPlayer.get("starter")!,
          projectedMinutes: 34,
          projectedStarter: true,
        },
        {
          playerId: "fringe",
          playerName: "Fringe",
          logs: logsByPlayer.get("fringe")!,
          projectedMinutes: 30,
          projectedStarter: true,
        },
        {
          playerId: "bench",
          playerName: "Bench",
          logs: logsByPlayer.get("starter")!,
          projectedMinutes: 20,
          projectedStarter: false,
        },
      ],
    });
    expect(ranked.map((r) => r.playerId)).toEqual(["starter"]);
    expect(ranked[0]!.withoutGames).toBeGreaterThanOrEqual(3);
    expect(ranked[0]!.withGames).toBeGreaterThanOrEqual(3);
    expect(ranked[0]!.minutes).toBeGreaterThan(18);
    expect(ranked[0]!.pts).toBeGreaterThan(0);
    expect(ranked[0]!.ast).toBeGreaterThan(0);
    expect(ranked[0]!.reb).toBeGreaterThan(0);
    expect(ranked[0]!.fg3a).toBeGreaterThan(0);
  });
});

describe("targeted news odds", () => {
  it("stops at 20 credits per event and 150 per day, and ignores the scout cap", async () => {
    const markets = Array.from({ length: 25 }, (_, i) => `m${i}`);
    const capped = await executeNewsOddsPull({
      eventIds: ["evt"],
      markets,
      spentToday: 0,
      creditsRemaining: 8_000,
      fetchMarket: async () => [],
    });
    expect(capped.credits).toBe(20);
    expect(capped.countsAgainstScout).toBe(NEWS_ODDS_COUNTS_AGAINST_SCOUT);
    expect(capped.countsAgainstScout).toBe(false);

    const day = await executeNewsOddsPull({
      eventIds: ["evt"],
      markets,
      spentToday: 140,
      creditsRemaining: 8_000,
      fetchMarket: async () => [],
    });
    expect(day.credits).toBe(10);

    let called = false;
    const floor = await executeNewsOddsPull({
      eventIds: ["evt"],
      markets: ["player_points"],
      spentToday: 0,
      creditsRemaining: 2_999,
      fetchMarket: async () => {
        called = true;
        return [];
      },
    });
    expect(floor.credits).toBe(0);
    expect(called).toBe(false);
  });
});

describe("before the news", () => {
  it("includes a back-to-back star who has rested one this season", () => {
    const slate: SlateGame[] = [
      {
        id: "g",
        startTime: "2026-12-04T00:00:00.000Z",
        startTimeSydney: "11:00 am",
        homeTeam: "ATL",
        awayTeam: "IND",
        homeTeamId: "atl",
        awayTeamId: "ind",
        homeB2B: false,
        awayB2B: true,
        status: "scheduled",
      },
    ];
    const rows = likelyAbsences({
      slate,
      injuries: [],
      players: [
        {
          playerId: "star",
          playerName: "Star",
          teamId: "ind",
          teamName: "IND",
          star: true,
          restedPriorB2B: true,
        },
      ],
    });
    expect(rows).toHaveLength(1);
    expect(rows[0]!.reasons).toContain("b2b-rest");
    const restedNone = likelyAbsences({
      slate,
      injuries: [],
      players: [
        {
          playerId: "star",
          playerName: "Star",
          teamId: "ind",
          teamName: "IND",
          star: true,
          restedPriorB2B: false,
        },
      ],
    });
    expect(restedNone).toHaveLength(0);
  });
});

describe("minutes ramp", () => {
  it("steps a player 3 games back toward the pre-injury average and tags R1-ramp", () => {
    const teamGames = [
      { gameId: "r3", date: "2026-11-26" },
      { gameId: "r2", date: "2026-11-24" },
      { gameId: "r1", date: "2026-11-22" },
      { gameId: "m5", date: "2026-11-20" },
      { gameId: "m4", date: "2026-11-18" },
      { gameId: "m3", date: "2026-11-16" },
      { gameId: "m2", date: "2026-11-14" },
      { gameId: "m1", date: "2026-11-12" },
      { gameId: "p1", date: "2026-11-10" },
      { gameId: "p2", date: "2026-11-08" },
      { gameId: "p3", date: "2026-11-06" },
      { gameId: "p4", date: "2026-11-04" },
      { gameId: "p5", date: "2026-11-02" },
    ];
    const logs: PlayerGameLog[] = [
      game("r3", "2026-11-26", 20),
      game("r2", "2026-11-24", 21),
      game("r1", "2026-11-22", 18),
      game("p1", "2026-11-10", 26),
      game("p2", "2026-11-08", 26),
      game("p3", "2026-11-06", 26),
      game("p4", "2026-11-04", 26),
      game("p5", "2026-11-02", 26),
    ];
    const ramp = returnFromInjuryRamp(logs, teamGames);
    expect(ramp).not.toBeNull();
    expect(ramp!.gamesBack).toBe(3);
    expect(ramp!.tag).toBe(RAMP_TAG);
    expect(ramp!.reasonLine).toBe(
      "Minutes ramp: game 3 back (18 → 21 → 20 min, pre-injury 26)"
    );
    expect(ramp!.shrunkMinutes).toBeGreaterThan((18 + 21 + 20) / 3);
    expect(ramp!.shrunkMinutes).toBeLessThan(26);
  });
});

describe("speed legs rank first", () => {
  it("sorts a ramp leg ahead of an ordinary angle", () => {
    const ordinary = {
      id: "o",
      gameId: "g",
      team: "T",
      opponent: "O",
      playerId: "o",
      playerName: "Ordinary",
      headshotUrl: "",
      market: "pts",
      line: 20,
      probability: 0.7,
      fairPrice: 1.8,
      takeAt: 1.5,
      tags: ["playbook:R2"],
      reasons: [{ type: "form", text: "8/10 at this line" }],
    } as PickLeg;
    const ramp = {
      ...ordinary,
      id: "r",
      playerId: "r",
      playerName: "Ramp",
      probability: 0.4,
      tags: ["R1-ramp", "playbook:R1"],
      reasons: [
        {
          type: "min",
          text: "Minutes ramp: game 3 back (18 → 21 → 20 min, pre-injury 26)",
        },
      ],
    } as PickLeg;
    expect(sortLegsForSelection(ordinary, ramp)).toBeGreaterThan(0);
  });
});

describe("alert scorecard", () => {
  it("records the alert price as publish for CLV", () => {
    const bet = alertScorecardBet({
      slateDate: "2026-12-03",
      playerName: "Ben",
      market: "ast",
      line: 7,
      bookie: "Neds",
      alertPrice: 2.3,
      fair: 1.9,
      at: "2026-12-03T21:46:00.000Z",
      closePrice: 1.86,
    });
    expect(bet.type).toBe("alert");
    expect(bet.label).toBe("Alert");
    expect(bet.legs[0]!.publishPrice).toBe(2.3);
    expect(betCloseMath(bet).clv).toBeCloseTo(2.3 / 1.86 - 1, 5);
    const ramp = rampScorecardBet({
      slateDate: "2026-12-03",
      playerName: "Ben",
      sentence: "Minutes ramp: game 3 back (18 → 21 → 20 min, pre-injury 26)",
      market: "pts",
      line: 15,
      bookie: "Neds",
      price: 1.9,
      fair: 1.8,
    });
    expect(ramp.type).toBe("R1-ramp");
    expect(ramp.label).toContain("Minutes ramp:");
  });
});

describe("breaking angles and push", () => {
  it("flags a rung at or above fair and skips push when VAPID is unset", async () => {
    const bookie = myFeedBookies()[0]!;
    const angles = breakingAnglesFromPicks({
      at: "2026-12-03T21:46:00.000Z",
      events: [
        {
          at: "2026-12-03T21:45:00.000Z",
          source: "official",
          playerId: "out",
          playerName: "Embiid",
          teamId: "PHI",
          teamName: "PHI",
          gameId: "g",
          fromStatus: "Available",
          toStatus: "Out",
          seasonUsageShare: 0.3,
        },
      ],
      beneficiaries: [
        {
          absentPlayerId: "out",
          playerId: "ben",
          playerName: "Maxey",
          projectedStarter: true,
          projectedMinutes: 36,
          withoutGames: 6,
          withGames: 8,
          minutes: 34,
          usage: 20,
          pts: 28,
          ast: 6,
          reb: 4,
          fg3a: 8,
          rankScore: 1,
          evidence: "Embiid out: Maxey 28.0 pts, 34 min in 6 games without him",
        },
      ],
      picks: [
        {
          id: "p",
          gameId: "g",
          team: "PHI",
          opponent: "IND",
          playerId: "ben",
          playerName: "Maxey",
          headshotUrl: "",
          market: "pts",
          line: 30,
          probability: 0.45,
          fairPrice: 2,
          takeAt: 1.8,
          bookiePrices: { [bookie]: 2.1 },
          tags: ["breaking-angle"],
          reasons: [],
        } as PickLeg,
      ],
    });
    expect(angles).toHaveLength(1);
    expect(angles[0]!.price).toBeGreaterThanOrEqual(angles[0]!.fair);
    const sent = await notifyBreakingAngles(angles, { env: {} });
    expect(sent.sent).toBe(false);
  });
});
