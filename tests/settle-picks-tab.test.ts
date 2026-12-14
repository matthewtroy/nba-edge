import { describe, expect, it } from "vitest";
import type { ResultsSlice } from "../lib/results-types";
import {
  freezePicksTabLegs,
  picksTabLegRowsFromFreeze,
  slateNeedsPicksTabGrading,
} from "../lib/picks-tab-freeze";
import type { PickLeg } from "../lib/types";
import { buildResultsSlice } from "../lib/results-aggregate";
import { slateResultsFrozen } from "../lib/settle-slate-freeze";

function leg(partial: Partial<PickLeg> & { id: string }): PickLeg {
  return {
    gameId: "g1",
    team: "A",
    playerId: "p1",
    playerName: "Player",
    market: "pts",
    line: 10,
    probability: 0.5,
    fairPrice: 1.8,
    tags: ["Value"],
    reasons: [{ type: "form", text: "Hit this line in 8 of last 10" }],
    bookiePrices: { Sportsbet: 2 },
    ...partial,
  } as PickLeg;
}

describe("settle picksTabLegs", () => {
  it("grades void DNP legs in the frozen picksTab set", () => {
    const frozen = freezePicksTabLegs({
      picks: [leg({ id: "v" }), leg({ id: "w", playerId: "p2", playerName: "W" })],
      multis: [],
    });
    const rows = picksTabLegRowsFromFreeze("2026-12-06", frozen, [
      {
        id: "v",
        slateDate: "2026-12-06",
        playerId: "p1",
        gameId: "g1",
        market: "pts",
        line: 10,
        result: "void",
        probability: 0.5,
        tags: [],
      },
      {
        id: "w",
        slateDate: "2026-12-06",
        playerId: "p2",
        gameId: "g1",
        market: "pts",
        line: 10,
        result: "won",
        probability: 0.5,
        tags: [],
      },
    ] as import("../lib/graded-leg").GradedProjectionLeg[]);
    expect(rows).toHaveLength(2);
    expect(rows.find((r) => r.id === "v")?.result).toBe("void");
  });

  it("backfills picksTab only once when slate is otherwise frozen", () => {
    const card = {
      picksTabLegs: freezePicksTabLegs({ picks: [leg({ id: "a" })], multis: [] }),
    };
    const graded = [
      {
        id: "a",
        slateDate: "2026-12-06",
        playerId: "p1",
        gameId: "g1",
        market: "pts",
        line: 10,
        result: "won" as const,
        probability: 0.5,
        tags: [],
      },
    ];
    const frozenSlice: ResultsSlice = buildResultsSlice({
      officialLegs: [],
      officialBets: [
        {
          slateDate: "2026-12-06",
          betType: "mainPlay",
          label: "Main Play",
          variant: "multi",
          result: "won",
          profitUnits: 1,
          stakeUnits: 1,
          legIds: [],
        },
      ],
      valueLegRows: [],
      gradedLegs: graded,
    });
    expect(slateResultsFrozen(frozenSlice)).toBe(true);
    expect(slateNeedsPicksTabGrading(card, frozenSlice)).toBe(true);

    const rows = picksTabLegRowsFromFreeze("2026-12-06", card.picksTabLegs, graded);
    const after = buildResultsSlice({
      officialLegs: frozenSlice.official.legs,
      officialBets: frozenSlice.official.bets,
      valueLegRows: frozenSlice.valueLegs.legs,
      gradedLegs: frozenSlice.gradedLegs,
      picksTabLegRows: rows,
    });
    expect(slateNeedsPicksTabGrading(card, after)).toBe(false);
    expect(after.picksTab?.record).toMatchObject({ legs: 1, won: 1 });
  });
});