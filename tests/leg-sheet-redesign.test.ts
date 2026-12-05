import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import path from "path";
import type { PickLeg } from "../lib/types";
import {
  legSheetBookieOptions,
  legSheetDefaultBookie,
  legSheetPriceAboveFair,
} from "../lib/leg-sheet-quote";
import { formatSydneyDdMmFromYmd } from "../lib/leg-sheet-date";
import { lastTenGameLogDates } from "../lib/leg-history";
import type { PlayerGameLog } from "../lib/types";
import { rungStepIndex, siblingRungs } from "../lib/leg-rungs";

const legSheet = readFileSync(
  path.join(process.cwd(), "src/components/LegSheet.tsx"),
  "utf8"
);

function sampleLeg(overrides: Partial<PickLeg> = {}): PickLeg {
  return {
    id: "p1",
    gameId: "g1",
    team: "A",
    opponent: "B",
    playerId: "1",
    playerName: "Test",
    market: "pts",
    line: 10,
    probability: 0.6,
    fairPrice: 1.5,
    takeAt: 1.55,
    tags: [],
    reasons: [],
    bookiePrices: { Ladbrokes: 1.85, TAB: 1.8, Sportsbet: 1.72 },
    bestBookie: "Ladbrokes",
    bestPrice: 1.85,
    ...overrides,
  };
}

describe("leg sheet quote", () => {
  it("defaults to multi bookie when priced", () => {
    const leg = sampleLeg();
    const def = legSheetDefaultBookie(leg, "TAB");
    expect(def?.bookie).toBe("TAB");
    expect(def?.price).toBe(1.8);
  });

  it("defaults to best bookie from picks context", () => {
    const leg = sampleLeg();
    const def = legSheetDefaultBookie(leg);
    expect(def?.bookie).toBe("Ladbrokes");
    expect(def?.price).toBe(1.85);
  });

  it("sorts bookie dropdown best price first", () => {
    const opts = legSheetBookieOptions(sampleLeg());
    expect(opts[0]?.bookie).toBe("Ladbrokes");
    expect(opts.map((o) => o.price)).toEqual([1.85, 1.8, 1.72]);
  });

  it("green when price above fair, red when at or below", () => {
    expect(legSheetPriceAboveFair(1.6, 1.5)).toBe(true);
    expect(legSheetPriceAboveFair(1.5, 1.5)).toBe(false);
    expect(legSheetPriceAboveFair(1.4, 1.5)).toBe(false);
  });
});

describe("leg sheet rung nav", () => {
  it("sibling rungs step index for arrows", () => {
    const picks: PickLeg[] = [
      sampleLeg({ id: "a", line: 8 }),
      sampleLeg({ id: "b", line: 10 }),
      sampleLeg({ id: "c", line: 12 }),
    ];
    const rungs = siblingRungs(picks, picks[1]!);
    expect(rungs.map((r) => r.line)).toEqual([8, 10, 12]);
    expect(rungStepIndex(rungs, picks[1]!)).toBe(1);
  });
});

describe("leg sheet Sydney dd/mm", () => {
  it("formats game log dates for Sydney", () => {
    const logs: PlayerGameLog[] = [
      {
        gameId: "1",
        date: "2026-11-29",
        minutes: 30,
        pts: 20,
        reb: 5,
        ast: 3,
        threes: 1,
        opponent: "Boston Celtics",
        isHome: false,
      },
    ];
    expect(lastTenGameLogDates(logs)).toEqual(["2026-11-29"]);
    expect(formatSydneyDdMmFromYmd("2026-11-29")).toMatch(/^\d{2}\/\d{2}$/);
  });
});

describe("leg sheet UI source", () => {
  it("removes Take at and ladder chips", () => {
    expect(legSheet).not.toMatch(/Take at/);
    expect(legSheet).not.toContain("RungChips");
    expect(legSheet).toContain("leg-rung-nav");
    expect(legSheet).toContain("leg-rung-prev");
  });

  it("last 10 chart is on Stats tab; Overview sheet stays compact", () => {
    const stats = readFileSync(
      path.join(process.cwd(), "src/components/LegSheetStats.tsx"),
      "utf8"
    );
    expect(stats).toContain("leg-last10-line-marker");
    expect(stats).toContain("last10Dates");
    expect(stats).toContain("formatSydneyDdMmFromYmd");
    expect(stats).toContain("leg-sheet-last10");
    expect(legSheet).toContain("leg-sheet-panel-390");
    expect(legSheet).not.toContain('data-testid="leg-sheet-last10"');
  });
});