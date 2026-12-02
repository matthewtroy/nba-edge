import { describe, expect, it } from "vitest";
import {
  ABSENCE_ANGLE_ENGINE_DEFAULT,
  ABSENCE_ANGLE_ENGINE_ROLLOUT,
} from "../lib/absence-angle-config.js";
import {
  aggregateStep11Legs,
  findRolloutThreshold,
  STEP11_ROLLOUT_MIN_LEGS,
} from "../lib/absence-angle-step11-calibration.js";
import type { Step11ScoredLeg } from "../lib/absence-angle-step11-scored-legs.js";

function mockLeg(roiSign: number, strength: number, withoutN: number): Step11ScoredLeg {
  const hit = roiSign > 0;
  const price = 2;
  return {
    play: "R2",
    market: "reb",
    price,
    hit,
    profit: hit ? price - 1 : -1,
    strength,
    withoutN,
  };
}

describe("step-11 rollout gate", () => {
  it("aggregateStep11Legs computes ROI from profit units", () => {
    const legs = [mockLeg(1, 50, 3), mockLeg(-1, 40, 4)];
    const m = aggregateStep11Legs(legs, "test");
    expect(m.legs).toBe(2);
    expect(m.hits).toBe(1);
    expect(m.roi).toBeCloseTo(0, 5);
  });

  it("findRolloutThreshold passes when enough high-strength legs beat legacy", () => {
    const engine: Step11ScoredLeg[] = [];
    for (let i = 0; i < STEP11_ROLLOUT_MIN_LEGS + 10; i++) {
      engine.push(mockLeg(1, 60, 4));
    }
    const gate = findRolloutThreshold({ engineLegs: engine, legacyRoi: 0.004 });
    expect(gate.passed).toBe(true);
    expect(gate.minStrength).not.toBeNull();
  });

  it("config stays off when rollout thresholds are unset", () => {
    if (!ABSENCE_ANGLE_ENGINE_ROLLOUT) {
      expect(ABSENCE_ANGLE_ENGINE_DEFAULT).toBe(false);
    }
  });
});