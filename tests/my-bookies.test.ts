import { describe, expect, it } from "vitest";
import {
  bestPriceAtMyBookie,
  loadMyBookieConfig,
  myFeedBookies,
} from "../lib/my-bookies";

describe("my bookies", () => {
  it("merges Ladbrokes and Neds", () => {
    const p = bestPriceAtMyBookie(
      { Ladbrokes: 2.1, Neds: 2.3, TABtouch: 2.5 },
      "Ladbrokes/Neds"
    );
    expect(p).toBe(2.3);
  });

  it("excludes TABtouch from my feed list", () => {
    const cfg = loadMyBookieConfig();
    expect(cfg.excludeFromMyBookies).toContain("TABtouch");
    expect(myFeedBookies()).not.toContain("TABtouch");
    expect(myFeedBookies()).toContain("TAB");
  });
});