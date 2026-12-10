import { describe, expect, it } from "vitest";
import { buildLegsForPlayer } from "../lib/pricing";
import {
  applyModelToLastTenSanityBand,
  fairLadderViolations,
  probabilityLadderViolations,
} from "../lib/model-probability-ladder";
import { contingentPlaysForInjury } from "../lib/contingent-if-sits";
import type { InjuryEntry, PlayerGameLog, PickLeg } from "../lib/types";

const BRUNSON_PTS = [37, 13, 27, 20, 27, 19, 22, 30, 21, 31];

function brunsonLogs(): PlayerGameLog[] {
  return BRUNSON_PTS.map((pts, i) => ({
    gameId: `b${i}`,
    date: `2026-11-${String(20 + i).padStart(2, "0")}`,
    opponent: i % 2 ? "@CHA" : "CHA",
    minutes: 35,
    pts,
    reb: 3,
    ast: 7,
    threes: 2,
    started: true,
    source: "espn",
    teamId: "18",
  }));
}

const BRUNSON_QUOTED_LINES: [number, number][] = [
  [25, 1.45],
  [30, 2.1],
  [35, 4.5],
  [40, 9],
  [45, 17],
  [50, 51],
];

function brunsonBestOdds() {
  const prices = new Map<string, { price: number; bookie: string }>();
  for (const [line, price] of BRUNSON_QUOTED_LINES) {
    prices.set(`jalen brunson|pts|${line}`, { price, bookie: "Sportsbet" });
  }
  return prices;
}

function brunsonAllOdds() {
  const prices = new Map<string, Record<string, number>>();
  for (const [line, price] of BRUNSON_QUOTED_LINES) {
    prices.set(`jalen brunson|pts|${line}`, { Sportsbet: price });
  }
  return prices;
}

describe("L10 tail band — Jalen Brunson pts ladder", () => {
  it("high rungs stay below 5% model when L10 is 0/10; fairs rise with line", () => {
    const logs = brunsonLogs();
    const legs = buildLegsForPlayer({
      gameId: "g1",
      team: "Knicks",
      opponent: "Hornets",
      playerId: "3934672",
      playerName: "Jalen Brunson",
      headshotUrl: "",
      playerPosition: "G",
      stats: { pts: 25.7, reb: 3.2, ast: 6.8, threes: 2.1, minutes: 35 },
      logs,
      reasons: [
        "Anunoby out → Brunson projected +7.9 pts (1 game + role)",
        "Hornets rank #9 in allowing pts to guards (avg. 18.0)",
        "Last 10: 24.7 pts avg (season 25.7)",
      ],
      tags: [],
      flags: { starterEligible: true, projectedMinutes: 35 },
      bestOdds: brunsonBestOdds(),
      allOdds: brunsonAllOdds(),
      minEdge: 1.08,
    });
    const tail = (line: number) => legs.find((l) => l.market === "pts" && l.line === line);
    const l35 = tail(35);
    const l40 = tail(40);
    const l45 = tail(45);
    const l50 = tail(50);
    expect(l35).toBeTruthy();
    expect(l40).toBeTruthy();
    expect(l45).toBeTruthy();
    expect(l50).toBeTruthy();

    expect(l50!.probability).toBeLessThan(0.05);
    expect(l50!.fairPrice).toBeGreaterThan(51);
    expect(l35!.fairPrice).toBeLessThan(l40!.fairPrice);
    expect(l40!.fairPrice).toBeLessThan(l45!.fairPrice);
    expect(l45!.fairPrice).toBeLessThan(l50!.fairPrice);

    for (const leg of [l35!, l40!, l45!, l50!]) {
      expect(leg.tags).not.toContain("Value");
      expect(leg.l10BandClampDriven).not.toBe(true);
    }

    expect(probabilityLadderViolations(legs.filter((l) => l.playerName === "Jalen Brunson"))).toEqual(
      []
    );
    expect(
      fairLadderViolations(legs.filter((l) => l.market === "pts" && l.playerName === "Jalen Brunson"))
    ).toEqual([]);
  });

  it("applyModelToLastTenSanityBand never lifts sub-5% model on 0/10 tails", () => {
    const logs = brunsonLogs();
    for (const line of [35, 40, 45, 50]) {
      const low = 0.01 + line * 0.0003;
      const band = applyModelToLastTenSanityBand(low, "pts", line, logs);
      expect(band.p).toBeLessThan(0.05);
      expect(band.clampDriven).toBe(false);
    }
  });

  it("excludes 0/10 contingent rungs without a without-sample hit", () => {
    const logs = brunsonLogs();
    const picks: PickLeg[] = [
      {
        id: "br-pts-50",
        gameId: "g1",
        team: "Knicks",
        opponent: "Hornets",
        playerId: "3934672",
        playerName: "Jalen Brunson",
        headshotUrl: "",
        market: "pts",
        line: 50,
        probability: 0.025,
        preAbsenceProbability: 0.018,
        fairPrice: 40,
        takeAt: 43.2,
        bestPrice: 55,
        bestBookie: "Sportsbet",
        tags: [],
        reasons: [{ type: "injury", text: "Anunoby out → Brunson projected +7.9 pts (1 game + role)" }],
        recentTenVsLine: Array(10).fill("miss"),
        absenceAdjusted: true,
        withoutSampleGames: 1,
      },
    ];
    const injury: InjuryEntry = {
      playerId: "inj1",
      playerName: "OG Anunoby",
      teamId: "18",
      teamName: "Knicks",
      gameId: "g1",
      status: "Questionable",
      source: "test",
      updatedAt: "2026-12-11T00:00:00Z",
    };
    const rows = contingentPlaysForInjury(injury, {
      injuries: [injury],
      picks,
      logsByPlayer: new Map([["3934672", logs]]),
      teamPlayerIds: ["3934672", "inj1"],
      nameByPlayer: new Map([
        ["3934672", "Jalen Brunson"],
        ["inj1", "OG Anunoby"],
      ]),
    });
    expect(rows.find((r) => r.line === 50)).toBeUndefined();
  });
});