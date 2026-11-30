import { describe, expect, it } from "vitest";
import fs from "fs";
import path from "path";
import type { PickLeg } from "../lib/types";
import { bestExactLineAuPriceExBet365 } from "../lib/best-line-bookie";
import { freezeValueSingles, isValueSingle } from "../lib/value-leg-track";

const fx = JSON.parse(
  fs.readFileSync(
    path.join(process.cwd(), "tests/fixtures/value-singles/2026-12-01-exact-line.json"),
    "utf8"
  )
) as { picks: PickLeg[] };

describe("value singles use exact-line bookiePrices, not stale bestPrice", () => {
  it("Isaiah Joe pts 15 — Sportsbet $1.67, not a value single", () => {
    const leg = fx.picks.find((p) => p.id === "4395702-pts-15")!;
    expect(bestExactLineAuPriceExBet365(leg)).toEqual({ bookie: "Sportsbet", price: 1.67 });
    expect(isValueSingle(leg)).toBe(false);
    const ids = freezeValueSingles(fx.picks).map((s) => s.id);
    expect(ids).not.toContain("4395702-pts-15");
  });

  it("Austin Reaves pts 20 — Sportsbet $1.73, not a value single", () => {
    const leg = fx.picks.find((p) => p.id === "4066457-pts-20")!;
    expect(bestExactLineAuPriceExBet365(leg)).toEqual({ bookie: "Sportsbet", price: 1.73 });
    expect(isValueSingle(leg)).toBe(false);
    const ids = freezeValueSingles(fx.picks).map((s) => s.id);
    expect(ids).not.toContain("4066457-pts-20");
  });

  it("ignores inflated leg.bestPrice when bookiePrices exist at the line", () => {
    const leg = fx.picks[0]!;
    expect(leg.bestPrice).toBe(3.9);
    expect(bestExactLineAuPriceExBet365(leg)!.price).toBeLessThan(2);
  });
});