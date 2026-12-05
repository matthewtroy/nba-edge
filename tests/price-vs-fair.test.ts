import { describe, expect, it } from "vitest";
import { formatPriceVsFair, priceVsFairClass, priceVsFairTone } from "../lib/price-vs-fair";

describe("price vs fair", () => {
  it("shows under-fair as negative edge badge", () => {
    const text = formatPriceVsFair(1.9, 2.31);
    expect(text).toBe("-17.7% vs fair");
    expect(text).not.toMatch(/fair \$/);
    expect(priceVsFairTone(1.9, 2.31)).toBe("under");
    expect(priceVsFairClass("under")).toBe("text-amber-400");
  });

  it("shows over-fair as positive edge badge", () => {
    const text = formatPriceVsFair(2.2, 1.9);
    expect(text).toBe("+15.8% vs fair");
    expect(priceVsFairTone(2.2, 1.9)).toBe("over");
    expect(priceVsFairClass("over")).toBe("text-price-green");
  });
});
