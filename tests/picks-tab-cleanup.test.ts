import fs from "fs";
import path from "path";
import { describe, expect, it } from "vitest";
import type { DataIndexFile, PickLeg } from "../lib/types";
import {
  legPassesPicksNegativeGate,
  markLegNegativeRuleExcluded,
  scrubNegativeRuleReasons,
} from "../lib/leg-rules/negative-exclusions";
import {
  loadSlateRepairBundle,
  picksForPicksTabFreeze,
} from "../lib/picks-tab-repair-context";
import { filterAndSortPicks } from "../src/lib/picks-list";
import { shouldShowSlateBuildingScreen } from "../lib/slate-building-mode";

const PICKS_TAB_REPAIR_FIXTURE = path.join(
  import.meta.dirname,
  "fixtures/picks-tab-repair-2026-12-06"
);

describe("picks tab cleanup — negative exclusions", () => {
  it("opponent size marks exclusion and does not add reason copy", () => {
    const bundle = loadSlateRepairBundle(PICKS_TAB_REPAIR_FIXTURE, "2026-12-06");
    const picks = picksForPicksTabFreeze(bundle);
    const leg = picks.find((p) => p.id === "3078576-reb-3")!;
    expect(leg.negativeRuleExcluded).toBe(true);
    expect(leg.reasons?.some((r) => /opponent still has size/i.test(r.text))).not.toBe(true);
    expect(legPassesPicksNegativeGate(leg)).toBe(false);
  });

  it("scrubs legacy negative reason strings from stored legs", () => {
    const leg = {
      reasons: [
        { type: "context" as const, text: "Opponent still has size (Sengun)" },
        { type: "context" as const, text: "Injury angle" },
      ],
    } as PickLeg;
    scrubNegativeRuleReasons([leg]);
    expect(leg.reasons?.map((r) => r.text)).toEqual(["Injury angle"]);
    markLegNegativeRuleExcluded(leg);
    expect(legPassesPicksNegativeGate(leg)).toBe(false);
  });
});

describe("picks tab cleanup — one sorted list", () => {
  it("filterAndSortPicks drops priceless legs when prices are live", () => {
    const picks: PickLeg[] = [
      {
        id: "priced",
        gameId: "g",
        probability: 0.55,
        fairPrice: 1.8,
        market: "pts",
        line: 5,
        playerName: "A",
        tags: [],
        reasons: [{ type: "form", text: "Hit this line in 8 of last 10" }],
        bookiePrices: { sportsbet: 1.95 },
      } as PickLeg,
      {
        id: "noprice",
        gameId: "g",
        probability: 0.6,
        fairPrice: 1.7,
        market: "pts",
        line: 6,
        playerName: "B",
        tags: [],
        reasons: [{ type: "form", text: "Hit this line in 8 of last 10" }],
        bestPrice: 2.0,
        bestBookie: "Tab",
      } as PickLeg,
    ];
    const out = filterAndSortPicks({
      picks,
      slate: [],
      multis: [],
      myBookie: "Sportsbet",
      filters: { multi: "all", market: "all", show: "all", sort: "prob", sortAsc: false },
      pricesPending: false,
    });
    expect(out.map((l) => l.id)).toEqual(["priced"]);
  });

  it("keeps model legs without bookie prices while pricesPending", () => {
    const picks: PickLeg[] = [
      {
        id: "m1",
        gameId: "g",
        probability: 0.5,
        fairPrice: 2,
        market: "pts",
        line: 4,
        playerName: "Zed",
        tags: [],
        reasons: [{ type: "form", text: "Hit this line in 8 of last 10" }],
      } as PickLeg,
    ];
    const out = filterAndSortPicks({
      picks,
      slate: [],
      multis: [],
      myBookie: "Sportsbet",
      filters: { multi: "all", market: "all", show: "all", sort: "prob", sortAsc: false },
      pricesPending: true,
    });
    expect(out).toHaveLength(1);
  });
});

describe("picks tab cleanup — unpublished next tab", () => {
  it("shows building when next tab date is draft even with legs on disk", () => {
    const index = {
      dates: [
        { date: "2026-12-05", status: "official" },
        { date: "2026-12-06", status: "draft", gameCount: 8, legCount: 40 },
      ],
    } as DataIndexFile;
    expect(
      shouldShowSlateBuildingScreen({
        index,
        slateDate: "2026-12-06",
        todayDate: "2026-12-05",
        slateEmpty: false,
        officialCard: null,
        officialInUse: false,
        nextSlateDate: "2026-12-06",
      })
    ).toBe(true);
  });
});

describe("picks tab cleanup — PicksScreen markup", () => {
  it("single picks list only (no AngleBoard duplicate)", () => {
    const src = fs.readFileSync(
      path.join(process.cwd(), "src/screens/PicksScreen.tsx"),
      "utf8"
    );
    expect(src).not.toMatch(/AngleBoard/);
    expect(src).toMatch(/shouldShowSlateBuildingScreen/);
    expect(src).toMatch(/nextSlateDate:\s*tomorrowDate/);
    expect(src).toMatch(/!building/);
  });
});