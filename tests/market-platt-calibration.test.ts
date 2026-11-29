import { describe, expect, it } from "vitest";
import type { HistoryLeg } from "../lib/types";
import {
  calibratedProbability,
  effectivePlattSampleSize,
  fitPlattForMarket,
  fitPlattLogisticMle,
  historyLegHit,
} from "../lib/market-platt-calibration";

function leg(
  p: number,
  result: HistoryLeg["result"],
  date = "2026-11-26",
  market = "pts"
): HistoryLeg {
  return {
    id: `x-${p}-${result}-${date}`,
    date,
    playerId: "p",
    market,
    line: 10,
    result,
    probability: p,
  };
}

describe("market Platt calibration", () => {
  it("maps won/lost/void for fitting", () => {
    expect(historyLegHit(leg(0.6, "hit"))).toBe(1);
    expect(historyLegHit(leg(0.6, "won"))).toBe(1);
    expect(historyLegHit(leg(0.6, "miss"))).toBe(0);
    expect(historyLegHit(leg(0.6, "lost"))).toBe(0);
    expect(historyLegHit(leg(0.6, "void"))).toBeNull();
    expect(historyLegHit(leg(0.6, "pending"))).toBeNull();
  });

  it("MLE logistic fit stays within clamp band on graded history shape", () => {
    const legs: HistoryLeg[] = [];
    for (let i = 0; i < 40; i++) {
      legs.push(leg(0.72, i % 3 === 0 ? "miss" : "hit"));
      legs.push(leg(0.48, i % 2 === 0 ? "hit" : "miss"));
    }
    const fit = fitPlattForMarket(legs, "pts");
    expect(fit).not.toBeNull();
    expect(fit!.slope).toBeGreaterThanOrEqual(0.7);
    expect(fit!.slope).toBeLessThanOrEqual(1.3);
    const direct = fitPlattLogisticMle(
      legs.map((l) => Math.log(l.probability / (1 - l.probability))),
      legs.map((l) => (historyLegHit(l) === 1 ? 1 : 0))
    );
    expect(direct).not.toBeNull();
  });

  it("shrink weight uses per-slate capped nEff", () => {
    const legs: HistoryLeg[] = [];
    for (let d = 0; d < 4; d++) {
      for (let i = 0; i < 30; i++) {
        legs.push(leg(0.55 + (i % 5) * 0.05, i % 2 ? "hit" : "miss", `2026-11-${10 + d}`));
      }
    }
    const nEff = effectivePlattSampleSize(legs);
    expect(nEff).toBe(4 * 30);
    const fit = fitPlattForMarket(legs, "pts");
    expect(fit).not.toBeNull();
    expect(fit!.shrink).toBeCloseTo(nEff / (nEff + 600), 4);
    expect(fit!.shrink).toBeLessThan(1);
  });

  it("clamps extreme slopes and intercepts", () => {
    const legs = [
      ...Array.from({ length: 20 }, () => leg(0.85, "hit")),
      ...Array.from({ length: 20 }, () => leg(0.25, "miss")),
    ];
    const fit = fitPlattForMarket(legs, "pts");
    expect(fit).not.toBeNull();
    expect(fit!.slope).toBeGreaterThanOrEqual(0.7);
    expect(fit!.slope).toBeLessThanOrEqual(1.3);
    expect(fit!.intercept).toBeGreaterThanOrEqual(-0.4);
    expect(fit!.intercept).toBeLessThanOrEqual(0.4);
  });

  it("gentle calibration caps delta in mid-probability band", () => {
    const legs = [
      ...Array.from({ length: 10 }, () => leg(0.75, "miss")),
      ...Array.from({ length: 10 }, () => leg(0.45, "hit")),
    ];
    const fit = fitPlattForMarket(legs, "pts");
    expect(fit).not.toBeNull();
    const p = 0.55;
    const adj = calibratedProbability(fit, p);
    expect(Math.abs(adj - p)).toBeLessThanOrEqual(0.08 + 1e-9);
  });

  it("identity when fit thin or missing", () => {
    const few = Array.from({ length: 5 }, () => leg(0.6, "hit"));
    expect(fitPlattForMarket(few, "pts")).toBeNull();
    expect(calibratedProbability(null, 0.62)).toBe(0.62);
  });
});