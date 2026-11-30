import { describe, expect, it } from "vitest";
import {
  absorbsAbsentMinutes,
  positionGroup,
  positionOverlapWeight,
} from "../lib/minutes-position";

describe("position groups", () => {
  it("does not absorb wing outs into centers", () => {
    expect(positionGroup("SF")).toBe("wing");
    expect(positionGroup("C")).toBe("big");
    expect(absorbsAbsentMinutes("C", "SF")).toBe(false);
    expect(positionOverlapWeight("C", "SF")).toBeLessThan(0.25);
  });

  it("allows same-bucket absorption", () => {
    expect(absorbsAbsentMinutes("SF", "F")).toBe(true);
    expect(absorbsAbsentMinutes("PG", "SG")).toBe(true);
  });
});