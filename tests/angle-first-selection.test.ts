import { describe, expect, it } from "vitest";
import type { PickLeg, PlayerGameLog } from "../lib/types";
import {
  buildLegAngles,
  isPlayingMoreOnlyAngle,
  legHasAngleForMarket,
  modelMarketGapP,
  unexplainedModelGap,
} from "../lib/leg-angle";
import {
  buildAngleFirstContext,
  qualifiesOfficialAngleLeg,
  sortLegsAngleFirst,
} from "../lib/angle-first-official";
import { peckingVerdictForLeg } from "../lib/pecking-order";
import { sortLegsForSelection } from "../lib/multis";
import { qualifiesCrossGameSgmLeg } from "../lib/cross-game-sgm-leg";
import { setAngleFirstContext } from "../lib/angle-first-official";

function leg(partial: Partial<PickLeg> & Pick<PickLeg, "id">): PickLeg {
  return {
    gameId: "g1",
    team: "Atlanta Hawks",
    opponent: "Boston Celtics",
    playerId: partial.id.split("-")[0] ?? partial.id,
    playerName: partial.playerName ?? "Player",
    headshotUrl: "",
    market: "reb",
    line: 10,
    probability: 0.2,
    fairPrice: 5,
    takeAt: 5.5,
    tags: [],
    reasons: [],
    ...partial,
    id: partial.id,
  };
}

function logsRebPerGame(reb: number, n = 15): PlayerGameLog[] {
  return Array.from({ length: n }, (_, i) => ({
    gameId: `g-${i}`,
    date: `2026-11-${String(20 - i).padStart(2, "0")}`,
    minutes: 32,
    pts: 10,
    reb,
    ast: 4,
    threes: 1,
    opponentTeamId: "2",
    teamId: "1",
  }));
}

describe("leg angles", () => {
  it("treats playing more alone as not an angle", () => {
    const reasons = [{ type: "min" as const, text: "Playing more: 32 min last 5 (28 season)" }];
    expect(isPlayingMoreOnlyAngle(reasons)).toBe(true);
    expect(buildLegAngles({ leg: leg({ id: "x-reb-5" }), reasons }).length).toBe(0);
  });

  it("recognises absence redistribution", () => {
    const l = leg({
      id: "daniels-reb-10",
      playerName: "Dyson Daniels",
      reasons: [{ type: "injury", text: "Okongwu out → +2.1 reb" }],
    });
    expect(legHasAngleForMarket(l)).toBe(true);
  });
});

describe("pecking order", () => {
  const gameId = "40199001";
  const team = "Atlanta Hawks";
  const okongwuLogs = logsRebPerGame(9);
  const johnsonLogs = logsRebPerGame(8);
  const danielsLogs = logsRebPerGame(4);
  const picks = [
    leg({
      id: "4431774-reb-10",
      playerId: "4431774",
      playerName: "Onyeka Okongwu",
      gameId,
      team,
      market: "reb",
      line: 8,
    }),
    leg({
      id: "4591234-reb-5",
      playerId: "4591234",
      playerName: "Jalen Johnson",
      gameId,
      team,
      market: "reb",
      line: 5,
    }),
    leg({
      id: "4431680-reb-10",
      playerId: "4431680",
      playerName: "Dyson Daniels",
      gameId,
      team,
      market: "reb",
      line: 10,
      probability: 0.18,
      modelProbability: 0.18,
      marketProbability: 0.08,
      bestPrice: 12,
    }),
  ];
  const logsByPlayer = new Map<string, PlayerGameLog[]>([
    ["4431774", okongwuLogs],
    ["4591234", johnsonLogs],
    ["4431680", danielsLogs],
  ]);
  const ctx = buildAngleFirstContext({ picks, logsByPlayer });

  it("blocks Daniels 10+ reb as 3rd rebounder without angle", () => {
    const daniels = picks[2]!;
    const v = peckingVerdictForLeg(daniels, ctx);
    expect(v.blocked).toBe(true);
    expect(v.label).toMatch(/3rd rebounder/i);
    expect(qualifiesOfficialAngleLeg(daniels, ctx)).toBe(false);
  });

  it("relieves Daniels when Okongwu out absence angle applies", () => {
    const daniels = {
      ...picks[2]!,
      reasons: [{ type: "injury" as const, text: "Okongwu out → +2.1 reb" }],
    };
    expect(qualifiesOfficialAngleLeg(daniels, ctx)).toBe(true);
  });

  it("blocks 3rd-option pts when top scorers play", () => {
    const ptsPicks = [
      leg({
        id: "a-pts-25",
        playerId: "a",
        playerName: "Star A",
        gameId,
        team,
        market: "pts",
        line: 25,
      }),
      leg({
        id: "b-pts-20",
        playerId: "b",
        playerName: "Star B",
        gameId,
        team,
        market: "pts",
        line: 20,
      }),
      leg({
        id: "c-pts-15",
        playerId: "c",
        playerName: "Third C",
        gameId,
        team,
        market: "pts",
        line: 15,
      }),
    ];
    const ptsLogs = new Map([
      ["a", logsRebPerGame(0).map((g) => ({ ...g, pts: 28, fga: 20, fta: 6 }))],
      ["b", logsRebPerGame(0).map((g) => ({ ...g, pts: 24, fga: 18, fta: 4 }))],
      ["c", logsRebPerGame(0).map((g) => ({ ...g, pts: 12, fga: 10, fta: 2 }))],
    ]);
    const ptsCtx = buildAngleFirstContext({ picks: ptsPicks, logsByPlayer: ptsLogs });
    const third = ptsPicks[2]!;
    expect(peckingVerdictForLeg(third, ptsCtx).blocked).toBe(true);
    const relieved = {
      ...third,
      reasons: [{ type: "injury" as const, text: "Star A out → +4.0 pts" }],
    };
    expect(peckingVerdictForLeg(relieved, ptsCtx).blocked).toBe(false);
  });

  it("blocks third ast option when top two creators play", () => {
    const astPicks = [
      leg({
        id: "p1-ast-8",
        playerId: "p1",
        playerName: "Primary",
        gameId,
        team,
        market: "ast",
        line: 8,
      }),
      leg({
        id: "p2-ast-5",
        playerId: "p2",
        playerName: "Secondary",
        gameId,
        team,
        market: "ast",
        line: 5,
      }),
      leg({
        id: "p3-ast-4",
        playerId: "p3",
        playerName: "Tertiary",
        gameId,
        team,
        market: "ast",
        line: 4,
      }),
    ];
    const astLogs = new Map([
      ["p1", logsRebPerGame(0).map((g) => ({ ...g, ast: 9 }))],
      ["p2", logsRebPerGame(0).map((g) => ({ ...g, ast: 5 }))],
      ["p3", logsRebPerGame(0).map((g) => ({ ...g, ast: 3 }))],
    ]);
    const astCtx = buildAngleFirstContext({ picks: astPicks, logsByPlayer: astLogs });
    expect(peckingVerdictForLeg(astPicks[2]!, astCtx).blocked).toBe(true);
  });
});

describe("cross SGM", () => {
  it("excludes pecking-blocked legs", () => {
    const gameId = "g-x";
    const team = "Team";
    const picks = [
      leg({ id: "r1-reb-8", playerId: "r1", playerName: "Big1", gameId, team, market: "reb", line: 8 }),
      leg({ id: "r2-reb-7", playerId: "r2", playerName: "Big2", gameId, team, market: "reb", line: 7 }),
      leg({
        id: "r3-reb-10",
        playerId: "r3",
        playerName: "Wing",
        gameId,
        team,
        market: "reb",
        line: 10,
        probability: 0.75,
        tags: ["High probability"],
        fairPrice: 1.3,
        takeAt: 1.35,
        bestPrice: 1.4,
        bookiePrices: { Sportsbet: 1.4 },
      }),
    ];
    const logs = new Map([
      ["r1", logsRebPerGame(9)],
      ["r2", logsRebPerGame(8)],
      ["r3", logsRebPerGame(3)],
    ]);
    const ctx = buildAngleFirstContext({ picks, logsByPlayer: logs });
    setAngleFirstContext(ctx);
    const wing = picks[2]!;
    expect(qualifiesCrossGameSgmLeg(wing, "Sportsbet", picks)).toBe(false);
  });
});

describe("gap and ranking", () => {
  it("excludes unexplained >8pp gap without angle", () => {
    const l = leg({
      id: "gap-pts-20",
      market: "pts",
      line: 20,
      modelProbability: 0.5,
      marketProbability: 0.38,
      bestPrice: 2.2,
    });
    expect(modelMarketGapP(l)).toBeGreaterThan(0.08);
    const angles = buildLegAngles({ leg: l, reasons: [{ type: "avg", text: "Avg 22 pts last 10" }] });
    expect(unexplainedModelGap(l, angles)).toBe(true);
    const ctx = buildAngleFirstContext({ picks: [l] });
    expect(qualifiesOfficialAngleLeg(l, ctx)).toBe(false);
  });

  it("prefers more angles over raw EV in sort", () => {
    const injured = leg({
      id: "inj-pts-20",
      market: "pts",
      line: 20,
      probability: 0.55,
      bestPrice: 2.1,
      takeAt: 1.85,
      reasons: [{ type: "injury", text: "Star out → +3.0 pts" }],
    });
    const evOnly = leg({
      id: "ev-pts-20",
      market: "pts",
      line: 20,
      probability: 0.6,
      bestPrice: 2.4,
      takeAt: 1.85,
      reasons: [{ type: "avg", text: "Avg 24 pts last 10 (season 21)" }],
    });
    const ctx = buildAngleFirstContext({ picks: [injured, evOnly] });
    setAngleFirstContext(ctx);
    const sorted = [evOnly, injured].sort(sortLegsForSelection);
    expect(sorted[0]!.id).toBe("inj-pts-20");
    expect(sortLegsAngleFirst(injured, evOnly, ctx)).toBeLessThan(0);
  });
});