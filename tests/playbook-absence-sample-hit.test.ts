import { describe, expect, it } from "vitest";
import {
  playbookCoreMarketLineOk,
  meetsAbsenceSampleHitRate,
} from "../lib/playbook/absence-sample-hit";
import type { PickLeg } from "../lib/types";

describe("playbook absence sample hit", () => {
  it("blocks 5+ threes on Main-style legs", () => {
    expect(
      playbookCoreMarketLineOk({
        market: "3pm",
        line: 5,
      } as PickLeg)
    ).toBe(false);
    expect(
      playbookCoreMarketLineOk({
        market: "3pm",
        line: 4,
      } as PickLeg)
    ).toBe(true);
  });

  it("treats 60% absence-sample hit as qualifying", () => {
    expect(meetsAbsenceSampleHitRate(0.6)).toBe(true);
    expect(meetsAbsenceSampleHitRate(0.59)).toBe(false);
  });
});