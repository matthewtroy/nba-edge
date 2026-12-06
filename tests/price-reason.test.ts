import { describe, expect, it } from "vitest";
import type { PickLeg } from "../lib/types";
import { priceReasonLine, priceReasonBetterPct, attachPriceReasons } from "../lib/price-reason";
import { isSupportiveReason } from "../lib/leg-reason-supportive";
import { freezeLegTier } from "../lib/leg-tier";
import { legRowReasonLines } from "../lib/leg-row-reasons";

function baseLeg(overrides: Partial<PickLeg> = {}): PickLeg {
  return {
    id: "p-pts-10",
    gameId: "g",
    team: "T",
    opponent: "O",
    playerId: "p",
    playerName: "Player",
    headshotUrl: "",
    market: "pts",
    line: 10,
    probability: 0.65,
    fairPrice: 1.54,
    takeAt: 1.66,
    tags: [],
    reasons: [{ type: "form", text: "7/10 at this line" }],
    ...overrides,
  };
}

describe("price reason", () => {
  it("emits 20% line at $11.50 vs next-best $9.50", () => {
    const leg = baseLeg({
      bookiePrices: {
        Sportsbet: 11.5,
        TAB: 9.5,
        Neds: 9.0,
        Ladbrokes: 8.8,
      },
    });
    expect(priceReasonBetterPct(11.5, 9.5)).toBe(20);
    const reason = priceReasonLine(leg, "Sportsbet");
    expect(reason?.text).toBe("20% better price than any other bookie");
  });

  it("skips below 15% gap", () => {
    expect(priceReasonBetterPct(2.0, 1.85)).toBeNull();
    const leg = baseLeg({
      bookiePrices: { TAB: 2.0, Neds: 1.85, Ladbrokes: 1.82 },
    });
    expect(priceReasonLine(leg, "TAB")).toBeNull();
  });

  it("does not affect tier or supportive pool", () => {
    const before = baseLeg({
      probability: 0.62,
      bestBookie: "Sportsbet",
      bestPrice: 2.1,
      bookiePrices: {
        Sportsbet: 2.1,
        TAB: 1.65,
        Neds: 1.6,
        Ladbrokes: 1.62,
      },
    });
    attachPriceReasons([before], "Sportsbet");
    const reason = before.reasons?.find((r) => typeof r !== "string" && r.type === "price");
    expect(reason).toBeDefined();
    expect(isSupportiveReason(reason!, before)).toBe(false);
    const after = { ...before };
    expect(freezeLegTier(before, "Sportsbet")).toBe(freezeLegTier(after, "Sportsbet"));
    expect(after.probability).toBe(before.probability);
  });

  it("omits price reason from leg row (edge badge under odds only)", () => {
    const leg = baseLeg({
      bookiePrices: {
        Sportsbet: 11.5,
        TAB: 9.5,
        Neds: 9.0,
        Ladbrokes: 8.8,
      },
      reasons: [
        { type: "form", text: "7/10 at this line" },
        { type: "avg", text: "Avg 12.4 pts last 10" },
        { type: "price", text: "20% better price than any other bookie" },
        { type: "price", text: "-15.6% vs fair" },
      ],
    });
    const joined = legRowReasonLines(leg)
      .map((l) => l.text)
      .join(" ");
    expect(joined).not.toMatch(/better price than any other bookie/);
    expect(joined).not.toMatch(/vs fair/i);
  });
});