import { describe, expect, it } from "vitest";
import type { MultiBet, PickLeg } from "../lib/types";
import {
  eligiblePicksTabLegs,
  freezePicksTabLegs,
  picksTabLegRowsFromFreeze,
  picksTabPriceBandLabel,
  aggregatePicksTabStats,
  PICKS_TAB_RECORD_MIN_PRICE,
} from "../lib/picks-tab-freeze";
import fs from "fs";
import path from "path";
import { buildResultsSlice } from "../lib/results-aggregate";
import { filterAndSortPicks } from "../src/lib/picks-list";
import { PLAYBOOK_TAG_PREFIX } from "../lib/playbook/apply";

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
    ...partial,
  } as PickLeg;
}

describe("picks tab freeze", () => {
  const multis: MultiBet[] = [
    {
      type: "crossGameSgm",
      label: "Cross",
      legs: ["cross-pts-15"],
      combinedProbability: 0.1,
      combinedFairPrice: 10,
      combinedTakeAt: 11,
      summary: "",
    },
  ];

  it("includes $1.50+ legs and excludes sub-$1.50, priceless, and cross-game SGM legs", () => {
    const picks: PickLeg[] = [
      leg({
        id: "ok",
        bookiePrices: { Sportsbet: 2.1 },
        reasons: [{ type: "form", text: "Hit this line in 8 of last 10" }],
      }),
      leg({
        id: "low",
        line: 20,
        bookiePrices: { Sportsbet: 1.4 },
      }),
      leg({
        id: "noprice",
        line: 25,
        bestPrice: 2.5,
        bestBookie: "TAB",
      }),
      leg({
        id: "cross-pts-15",
        line: 15,
        bookiePrices: { Sportsbet: 3 },
      }),
      leg({
        id: "neg",
        bookiePrices: { Sportsbet: 2 },
        negativeRuleExcluded: true,
      }),
    ];
    const frozen = freezePicksTabLegs({ picks, multis });
    expect(frozen.map((f) => f.id)).toEqual(["ok"]);
    expect(frozen[0]!.price).toBeGreaterThanOrEqual(PICKS_TAB_RECORD_MIN_PRICE);
  });

  it("matches default Picks list minus price floor", () => {
    const picks: PickLeg[] = [
      leg({ id: "a", bookiePrices: { Sportsbet: 1.55 }, line: 8 }),
      leg({ id: "b", bookiePrices: { Sportsbet: 1.9 }, line: 12, playerId: "p2", playerName: "B" }),
    ];
    const shown = filterAndSortPicks({
      picks,
      slate: [],
      multis,
      myBookie: "Sportsbet",
      filters: { multi: "all", market: "all", show: "all", sort: "prob", sortAsc: false },
      pricesPending: false,
    });
    const eligible = eligiblePicksTabLegs({ picks, multis });
    expect(eligible.map((l) => l.id).sort()).toEqual(
      shown
        .filter((l) => (l.bookiePrices?.Sportsbet ?? 0) + 1e-9 >= PICKS_TAB_RECORD_MIN_PRICE)
        .map((l) => l.id)
        .sort()
    );
  });
});

describe("picks tab settle + results", () => {
  it("grades frozen legs at 1u flat and renders results breakdown bands", () => {
    const frozen = freezePicksTabLegs({
      picks: [
        leg({
          id: "w",
          playerId: "w",
          playerName: "W",
          line: 10,
          bookiePrices: { Sportsbet: 1.95 },
          tags: [`${PLAYBOOK_TAG_PREFIX}R2`],
          market: "pts",
        }),
        leg({
          id: "l",
          playerId: "l",
          playerName: "L",
          line: 5,
          bookiePrices: { Sportsbet: 4.5 },
          market: "reb",
          tags: [],
        }),
      ],
      multis: [],
    });
    const rows = picksTabLegRowsFromFreeze("2026-12-06", frozen, [
      {
        id: "w",
        slateDate: "2026-12-06",
        playerId: "w",
        gameId: "g1",
        market: "pts",
        line: 10,
        result: "won",
        probability: 0.5,
        tags: ["R2"],
      },
      {
        id: "l",
        slateDate: "2026-12-06",
        playerId: "l",
        gameId: "g1",
        market: "reb",
        line: 5,
        result: "lost",
        probability: 0.4,
        tags: [],
      },
    ] as import("../lib/graded-leg").GradedProjectionLeg[]);
    expect(rows).toHaveLength(2);
    const agg = aggregatePicksTabStats(rows);
    expect(agg.record.staked).toBe(2);
    expect(agg.record.profit).toBeCloseTo(-0.05, 2);
    expect(picksTabPriceBandLabel(1.95)).toBe("$1.50–2");
    expect(picksTabPriceBandLabel(2)).toBe("$2–3");
    expect(picksTabPriceBandLabel(4.5)).toBe("$4+");
    expect(agg.byAngleKind.Angle?.legs).toBe(1);
    expect(agg.byAngleKind["Non-angle"]?.legs).toBe(1);
    expect(agg.byRung["Lowest $1.50+ rung"]?.legs).toBe(2);

    const slice = buildResultsSlice({
      officialLegs: [],
      officialBets: [],
      valueLegRows: [],
      gradedLegs: [],
      picksTabLegRows: rows,
    });
    expect(slice.picksTab?.record.legs).toBe(2);
    expect(slice.picksTab?.byPriceBand["$1.50–2"]?.legs).toBe(1);
    expect(slice.picksTab?.byPriceBand["$4+"]?.legs).toBe(1);
    expect(slice.picksTab?.byRung["Higher rung"]).toBeUndefined();
  });

  it("Results Singles section renders W-L and units from picksTab record", async () => {
    const src = fs.readFileSync(
      path.join(process.cwd(), "src/screens/ResultsScreen.tsx"),
      "utf8"
    );
    expect(src).toContain('data-results="singles"');
    expect(src).not.toContain('data-results="picks-tab"');
    expect(src).toContain('testId="singles-by-price-band"');
    expect(src).toContain("<SinglesSection picksTab={results.picksTab}");
  });
});