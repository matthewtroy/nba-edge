import { describe, expect, it } from "vitest";
import {
  DEFAULT_ODDS_MONTHLY_LIMIT,
  effectiveCreditsRemaining,
} from "../lib/odds-credits-resolve";

describe("effectiveCreditsRemaining", () => {
  it("default monthly limit is 20000", () => {
    expect(DEFAULT_ODDS_MONTHLY_LIMIT).toBe(20_000);
  });

  it("never lets stale Supabase row cap below API header", () => {
    expect(effectiveCreditsRemaining(17, 5)).toBe(17);
    expect(effectiveCreditsRemaining(10_000, 5)).toBe(10_000);
    expect(effectiveCreditsRemaining(undefined, 100)).toBe(100);
    expect(effectiveCreditsRemaining(50, undefined)).toBe(50);
  });
});