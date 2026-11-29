import { describe, expect, it } from "vitest";
import {
  EVENING_BACKUP_CRONS,
  EVENING_PRIMARY_WAKE_CRONS,
  applyEveningSydneyWallClockGuard,
  cronToSydneyLabels,
  isEveningPublishSlotSydney,
  resolveCiRunMode,
} from "../lib/ci-run-mode";
import {
  assertExistingBetsUnchanged,
  dedupeMultisByType,
  fillMissingMultisFromCache,
} from "../lib/fill-missing-multis";
import type { MultiBet, PickLeg, SlateGame } from "../lib/types";

function leg(id: string, gameId: string): PickLeg {
  return {
    id,
    gameId,
    team: "T",
    opponent: "O",
    playerId: id,
    playerName: id,
    headshotUrl: "",
    market: "pts",
    line: 20,
    probability: 0.72,
    fairPrice: 1.45,
    takeAt: 1.56,
    starter: true,
    starterEligible: true,
    tags: [],
    reasons: [],
    recentTenVsLine: Array(10).fill("hit"),
    bookiePrices: { Ladbrokes: 1.55 },
    bestBookie: "Ladbrokes",
    bestPrice: 1.55,
  };
}

describe("fill_missing preserve + dedupe", () => {
  it("rejects duplicate core types on merge", () => {
    const bets: MultiBet[] = [
      {
        type: "crossGameSgm",
        label: "A",
        legs: ["a", "b"],
        combinedProbability: 0.2,
        combinedFairPrice: 5,
        combinedTakeAt: 5.5,
        summary: "1",
      },
      {
        type: "crossGameSgm",
        label: "B",
        legs: ["c", "d"],
        combinedProbability: 0.2,
        combinedFairPrice: 5,
        combinedTakeAt: 5.5,
        summary: "2",
      },
    ];
    expect(dedupeMultisByType(bets)).toHaveLength(1);
  });

  it("assertExistingBetsUnchanged throws on tamper", () => {
    const a: MultiBet[] = [
      {
        type: "mainPlay",
        label: "M",
        legs: ["a"],
        combinedProbability: 0.5,
        combinedFairPrice: 2,
        combinedTakeAt: 2.2,
        summary: "x",
      },
    ];
    const b = [{ ...a[0], summary: "y" }];
    expect(() => assertExistingBetsUnchanged(a, b, "test")).toThrow(/changed/);
  });
});

describe("evening Sydney wall-clock guard", () => {
  it("35 10 cron is 21:35 AEDT / 20:35 AEST on reference days", () => {
    const labels = cronToSydneyLabels("35 10 * * *");
    expect(labels.aedt).toBe("21:35 AEDT");
    expect(labels.aest).toBe("20:35 AEST");
  });

  it("rejects evening-primary at 05:49 Sydney (queued 35 10 run)", () => {
    const mode = resolveCiRunMode({ event_name: "schedule", schedule: "35 10 * * *" });
    expect(mode.evening_primary).toBe("1");
    const nov30Early = new Date("2026-11-29T18:49:35.000Z");
    expect(isEveningPublishSlotSydney(nov30Early)).toBe(false);
    const { mode: guarded, rejected } = applyEveningSydneyWallClockGuard(mode, nov30Early);
    expect(rejected).toBe(true);
    expect(guarded.evening_primary).toBe("0");
    expect(guarded.run_pipeline).toBe("0");
  });

  it("accepts evening slot at 21:50 Sydney", () => {
    const at950 = new Date("2026-11-30T10:50:00.000Z");
    expect(isEveningPublishSlotSydney(at950)).toBe(true);
    const mode = resolveCiRunMode({ event_name: "schedule", schedule: "35 10 * * *" });
    const { rejected } = applyEveningSydneyWallClockGuard(mode, at950);
    expect(rejected).toBe(false);
  });

  it("AEDT evening crons (10h UTC) land 21:20–23:59 Sydney", () => {
    const aedtCrons = [...EVENING_PRIMARY_WAKE_CRONS, ...EVENING_BACKUP_CRONS].filter((c) =>
      /^(\d+)\s+10\s/.test(c)
    );
    for (const cron of aedtCrons) {
      const { aedt } = cronToSydneyLabels(cron);
      const [h, m] = aedt.replace(" AEDT", "").split(":").map(Number);
      const mins = h * 60 + m;
      expect(mins).toBeGreaterThanOrEqual(21 * 60 + 20);
      expect(mins).toBeLessThanOrEqual(23 * 60 + 59);
    }
  });

  it("AEST mirror 35 11 UTC is 22:35 AEDT / 21:35 AEST", () => {
    expect(cronToSydneyLabels("35 11 * * *")).toEqual({
      aedt: "22:35 AEDT",
      aest: "21:35 AEST",
    });
  });

  it("5 11 UTC backup is 22:05 AEDT but 21:05 AEST (guard blocks outside 21:20)", () => {
    const labels = cronToSydneyLabels("5 11 * * *");
    expect(labels.aedt).toBe("22:05 AEDT");
    expect(labels.aest).toBe("21:05 AEST");
    const julyBackup = new Date("2026-07-01T11:05:00.000Z");
    expect(isEveningPublishSlotSydney(julyBackup)).toBe(false);
  });
});