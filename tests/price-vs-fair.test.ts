import { describe, expect, it } from "vitest";
import { formatPriceVsFair, priceVsFairClass, priceVsFairTone } from "../lib/price-vs-fair";

describe("price vs fair", () => {
  it("shows the gap under fair in amber", () => {
    const text = formatPriceVsFair(1.9, 2.31);
    expect(text).toBe("$1.90 · fair $2.31 · 18% under fair");
    expect(priceVsFairTone(1.9, 2.31)).toBe("under");
    expect(priceVsFairClass("under")).toBe("text-amber-400");
  });

  it("shows the gap over fair in green", () => {
    const text = formatPriceVsFair(2.2, 1.9);
    expect(text).toContain("over fair");
    expect(priceVsFairTone(2.2, 1.9)).toBe("over");
    expect(priceVsFairClass("over")).toBe("text-price-green");
  });
});
