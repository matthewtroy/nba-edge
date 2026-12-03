import { describe, expect, it } from "vitest";
import type { PickLeg, PlayerGameLog } from "../lib/types";
import { perMinuteRates, projectBaseline, projectedMinutes } from "../lib/baseline";
import { probMarketOver, probPointsOver, REB_DISPERSION } from "../lib/distributions";
import {
  observedCoefficientOfVariation,
  effectivePointsSd,
  effectiveNbDispersion,
} from "../lib/observed-dispersion";
import { WINSOR_PERCENTILE, winsorizedModelLogs } from "../lib/rate-window";
import { measuredSplitEffect } from "../lib/injury-combine-measured";
import { recentFormAlreadyWithout } from "../lib/injury-measured-window";
import { capModelProbability, MODEL_CAP_GAP_PP } from "../lib/probability-ceiling";
import {
  PLAYBOOK_MAIN_COMBINED_MAX,
  PLAYBOOK_MAIN_COMBINED_MIN,
  PLAYBOOK_MAIN_LEGS_MIN,
} from "../lib/playbook-official-eligibility";
import { legTierEv } from "../lib/leg-tier";

function syntheticLogs(ptsSeries: number[]): PlayerGameLog[] {
  return ptsSeries.map((pts, i) => ({
    gameId: `g${i}`,
    date: `2026-11-${String(10 + i).padStart(2, "0")}`,
    minutes: 32,
    pts,
    reb: 4,
    ast: 4,
    threes: 2,
    source: "espn",
  }));
}

describe("model calibration", () => {
  it("dispersion width is at least observed game-to-game", () => {
    const logs = syntheticLogs([12, 18, 9, 22, 15, 11, 20, 14, 16, 13]);
    const cv = observedCoefficientOfVariation(logs, "pts")!;
    const mean = 15;
    const narrow = probPointsOver(mean, 12, 0.27 * mean);
    const wide = probPointsOver(mean, 12, Math.max(0.27 * mean, cv * mean));
    expect(wide).toBeLessThanOrEqual(narrow + 1e-9);
    expect(effectivePointsSd(mean, logs)).toBeGreaterThanOrEqual(0.27 * mean);
  });

  it("47-pt outlier moves pts centre under 1.5", () => {
    const base = [14, 15, 16, 14, 15, 16, 14, 15, 16, 47];
    const before = projectBaseline(perMinuteRates(syntheticLogs(base))!, projectedMinutes(syntheticLogs(base)));
    const trimmed = projectBaseline(
      perMinuteRates(winsorizedModelLogs(syntheticLogs(base)))!,
      projectedMinutes(winsorizedModelLogs(syntheticLogs(base)))
    );
    expect(Math.abs(trimmed.pts - before.pts)).toBeLessThan(1.5);
    const cap = [...base].sort((a, b) => a - b)[Math.floor(WINSOR_PERCENTILE * (base.length - 1))]!;
    expect(cap).toBeLessThan(47);
  });

  it("injury measured boost ~0 when ≥3 of last 5 without injured", () => {
    const injuredId = "inj";
    const teammateId = "tm";
    const injuredGameIds = new Set(["g0", "g1"]);
    const tmLogs: PlayerGameLog[] = [
      { gameId: "g9", date: "2026-11-29", minutes: 30, pts: 18, reb: 4, ast: 3, threes: 2 },
      { gameId: "g8", date: "2026-11-28", minutes: 30, pts: 17, reb: 4, ast: 3, threes: 2 },
      { gameId: "g7", date: "2026-11-27", minutes: 30, pts: 16, reb: 4, ast: 3, threes: 2 },
      { gameId: "g6", date: "2026-11-26", minutes: 30, pts: 20, reb: 4, ast: 3, threes: 2 },
      { gameId: "g5", date: "2026-11-25", minutes: 30, pts: 19, reb: 4, ast: 3, threes: 2 },
      { gameId: "g0", date: "2026-11-20", minutes: 30, pts: 10, reb: 4, ast: 3, threes: 2 },
    ];
    const logs = new Map<string, PlayerGameLog[]>([
      [teammateId, tmLogs],
      [injuredId, [{ gameId: "g0", date: "2026-11-20", minutes: 30, pts: 12, reb: 2, ast: 2, threes: 1 }]],
    ]);
    expect(recentFormAlreadyWithout(tmLogs, injuredId, injuredGameIds, logs)).toBe(true);
    const cur = { pts: 16, reb: 4, ast: 3, threes: 2, minutes: 30 };
    const m = measuredSplitEffect(tmLogs, injuredGameIds, cur, "pts", 0.5, injuredId, logs);
    expect(m.effect).toBe(0);
  });

  it("model cap applies only when gap exceeds 0.25", () => {
    const leg: PickLeg = {
      id: "x",
      gameId: "g",
      team: "A",
      opponent: "B",
      playerId: "p",
      playerName: "Test",
      headshotUrl: "",
      market: "pts",
      line: 15,
      probability: 0.85,
      modelProbability: 0.85,
      marketProbability: 0.55,
      fairPrice: 1.2,
      takeAt: 1.3,
      tags: [],
      reasons: [],
      recentTenVsLine: ["hit", "miss", "hit", "hit", "miss", "hit", "hit", "miss", "hit", "hit"],
    };
    const anchor = 0.7;
    const uncapped = capModelProbability(anchor + MODEL_CAP_GAP_PP + 0.01, leg);
    expect(uncapped.capped).toBe(true);
    const ok = capModelProbability(anchor + 0.1, leg);
    expect(ok.capped).toBe(false);
  });

  it("main play has no $8 floor and caps the three-leg total at $25", () => {
    expect(PLAYBOOK_MAIN_LEGS_MIN).toBe(3);
    expect(PLAYBOOK_MAIN_COMBINED_MIN).toBe(0);
    expect(PLAYBOOK_MAIN_COMBINED_MAX).toBe(25);
  });

  it("Poole 2+ 3PM Nov 30 fixture stays +EV at listed bookie", () => {
    const leg: PickLeg = {
      id: "1629673-3pm-2",
      gameId: "401909999",
      team: "Washington Wizards",
      opponent: "Boston Celtics",
      playerId: "1629673",
      playerName: "Jordan Poole",
      headshotUrl: "",
      market: "3pm",
      line: 2,
      probability: 0.62,
      modelProbability: 0.65,
      marketProbability: 0.58,
      fairPrice: 1.61,
      takeAt: 1.75,
      bestPrice: 1.85,
      bestBookie: "SportsBet",
      bookiePrices: { SportsBet: 1.85 },
      tags: ["Value"],
      reasons: [{ type: "form", text: "6/10 at this line" }],
      recentTenVsLine: ["hit", "hit", "miss", "hit", "hit", "miss", "hit", "hit", "miss", "hit"],
    };
    const ev = legTierEv(leg, "SportsBet");
    expect(ev).not.toBeNull();
    expect(ev!).toBeGreaterThan(0);
    const disp = effectiveNbDispersion("3pm", syntheticLogs([2, 3, 1, 4, 2, 3, 2, 1, 3, 2]));
    const p = probMarketOver("3pm", 2.8, 2, { dispersion: disp });
    expect(p).toBeGreaterThan(0.35);
    expect(p).toBeLessThan(0.85);
    expect(REB_DISPERSION).toBeGreaterThan(1);
  });
});