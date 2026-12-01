import { describe, expect, it } from "vitest";
import { buildInjuryBeneficiaryRows } from "../lib/injury-beneficiary-board";
import type { InjuryEntry, PickLeg, PlayerGameLog } from "../lib/types";

describe("injury beneficiary board", () => {
  it("with/without split maths", () => {
    const inj: InjuryEntry = {
      playerId: "out",
      playerName: "Star Out",
      teamId: "1",
      teamName: "MEM",
      gameId: "g",
      status: "Out",
      source: "t",
      updatedAt: "",
      teammateEffects: [
        { playerId: "ben", playerName: "Beneficiary", stat: "reb", delta: 2.1 },
      ],
    };
    const logs = new Map<string, PlayerGameLog[]>([
      [
        "out",
        [
          { gameId: "g1", date: "2026-12-01", minutes: 0, pts: 0, reb: 0, ast: 0, threes: 0 },
          { gameId: "g2", date: "2026-11-30", minutes: 32, pts: 12, reb: 5, ast: 2, threes: 1 },
          { gameId: "g0", date: "2026-11-28", minutes: 34, pts: 11, reb: 6, ast: 3, threes: 0 },
        ],
      ],
      [
        "ben",
        [
          { gameId: "g1", date: "2026-12-01", minutes: 28, pts: 8, reb: 9, ast: 1, threes: 0 },
          { gameId: "g2", date: "2026-11-30", minutes: 22, pts: 6, reb: 4, ast: 1, threes: 0 },
        ],
      ],
    ]);
    const picks: PickLeg[] = [];
    const rows = buildInjuryBeneficiaryRows({
      injuries: [inj],
      picks,
      logsByPlayer: logs,
      teamPlayerIdsByTeam: new Map([["1", ["out", "ben"]]]),
    });
    expect(rows.length).toBeGreaterThan(0);
    expect(rows[0]!.split?.without.played).toBe(1);
    expect(rows[0]!.split?.with.played).toBe(1);
  });
});