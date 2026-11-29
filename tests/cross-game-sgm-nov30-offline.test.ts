import { describe, expect, it } from "vitest";
import type { GameLogCacheFile } from "../lib/game-log-cache";
import { buildMultis } from "../lib/multis";
import { runOfflineSlate, fromDataBranch } from "../lib/model-calibration-offline";
import { CROSS_SGM_MIN_GAMES } from "../lib/same-game-sgm-search";

const DATE = "2026-11-30";

describe("crossGameSgm 30 Nov offline replay", () => {
  it("builds cross-game SGM with Ladbrokes/Neds and min game coverage", () => {
    let cache: GameLogCacheFile;
    try {
      cache = JSON.parse(fromDataBranch("public/data/game-log-cache.json")) as GameLogCacheFile;
    } catch {
      return;
    }

    const { picks, slate } = runOfflineSlate(DATE, cache);
    const { bets, notBuilt } = buildMultis(picks, slate.length, 300, 0.08, [], undefined, slate);
    const cross = bets.find((b) => b.type === "crossGameSgm");
    expect(cross).toBeDefined();
    expect(notBuilt.some((n) => n.type === "crossGameSgm")).toBe(false);
    expect(["Ladbrokes", "Neds"]).toContain(cross!.bestBookie);

    const groups = cross!.crossGameGroups ?? [];
    const notOffered = groups.filter((g) => g.excludedReason?.startsWith("Not offered:"));
    if (notOffered.length) {
      expect(notOffered.some((g) => g.excludedReason?.includes("PHX @ UTA"))).toBe(true);
    }

    const covered = groups.filter((g) => !g.excludedReason?.startsWith("Not offered:")).length;
    expect(covered).toBeGreaterThanOrEqual(Math.min(CROSS_SGM_MIN_GAMES, slate.length));
    expect(covered).toBeGreaterThanOrEqual(9);
    expect(covered).toBeLessThanOrEqual(slate.length);

    expect(cross!.legs.length).toBeGreaterThan(0);
    expect(cross!.summary).toMatch(/\d+ games @ (Ladbrokes|Neds)/);
  });
});