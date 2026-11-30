import { describe, expect, it } from "vitest";
import {
  absorbsAbsentMinutes,
  positionGroup,
  positionOverlapWeight,
} from "../lib/minutes-position";

describe("position groups", () => {
  it("does not absorb pure wing outs into centers; bare F splits into big", () => {
    expect(positionGroup("SF")).toBe("wing");
    expect(positionGroup("C")).toBe("big");
    expect(absorbsAbsentMinutes("C", "SF")).toBe(false);
    expect(positionOverlapWeight("C", "SF")).toBeLessThan(0.25);
    expect(absorbsAbsentMinutes("C", "F")).toBe(true);
  });

  it("allows same-bucket absorption", () => {
    expect(absorbsAbsentMinutes("SF", "F")).toBe(true);
    expect(absorbsAbsentMinutes("PG", "SG")).toBe(true);
  });
});