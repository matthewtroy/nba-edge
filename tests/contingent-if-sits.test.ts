import { describe, expect, it } from "vitest";
import {
  blendedSitProbability,
  pOutWeightForStatus,
} from "../lib/injury-status-out-weight";
import { contingentPlaysForInjury } from "../lib/contingent-if-sits";
import type { InjuryEntry, PickLeg } from "../lib/types";

describe("pOut weights", () => {
  it("matches spec for Q/D", () => {
    expect(pOutWeightForStatus("Probable")).toBe(0.1);
    expect(pOutWeightForStatus("Questionable")).toBe(0.5);
    expect(pOutWeightForStatus("Doubtful")).toBe(0.8);
    expect(pOutWeightForStatus("Out")).toBe(1);
  });
});

describe("blended pricing", () => {
  it("blends out and plays paths", () => {
    const p = blendedSitProbability(0.5, 0.2, 0.08);
    expect(p).toBeCloseTo(0.14, 5);
  });
});

describe("contingentPlaysForInjury", () => {
  const inj: InjuryEntry = {
    playerId: "star",
    playerName: "Giannis Antetokounmpo",
    teamId: "t1",
    teamName: "Heat",
    gameId: "g1",
    status: "Doubtful",
    source: "NBA",
    updatedAt: "2026-12-08",
    teammateEffects: [
      { playerId: "bam", playerName: "Bam Adebayo", stat: "usage", delta: 2 },
    ],
  };
  const picks: PickLeg[] = [
    {
      id: "bam-td",
      gameId: "g1",
      team: "Heat",
      opponent: "Bucks",
      playerId: "bam",
      playerName: "Bam Adebayo",
      market: "td",
      line: 0,
      probability: 0.35,
      preAbsenceProbability: 0.12,
      absenceAdjusted: true,
      fairPrice: 2.86,
      takeAt: 3,
      reasons: [{ type: "injury", text: "Antetokounmpo out → usage" }],
    } as PickLeg,
  ];

  it("returns blended TD row for beneficiary", () => {
    const logs = new Map([
      [
        "star",
        Array.from({ length: 12 }, (_, i) => ({
          gameId: `s${i}`,
          date: `2026-11-${String(i + 1).padStart(2, "0")}`,
          minutes: 34,
          pts: 30,
          reb: 10,
          ast: 5,
          threes: 2,
          teamId: "t1",
          fga: 22,
          fta: 8,
        })),
      ],
      [
        "bam",
        Array.from({ length: 12 }, (_, i) => ({
          gameId: `b${i}`,
          date: `2026-11-${String(i + 1).padStart(2, "0")}`,
          minutes: 33,
          pts: 18,
          reb: 9,
          ast: 4,
          threes: 1,
          teamId: "t1",
          fga: 14,
          fta: 4,
        })),
      ],
    ]);
    const rows = contingentPlaysForInjury(inj, {
      injuries: [inj],
      picks,
      logsByPlayer: logs,
      teamPlayerIds: ["star", "bam"],
      nameByPlayer: new Map([
        ["star", inj.playerName],
        ["bam", "Bam Adebayo"],
      ]),
      positionByPlayer: new Map([
        ["star", "F"],
        ["bam", "C"],
      ]),
    });
    expect(rows.length).toBeGreaterThan(0);
    expect(rows[0]!.market).toBe("td");
    expect(rows[0]!.blendedFair).toBeGreaterThan(1);
  });
});