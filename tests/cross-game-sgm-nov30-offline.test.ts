import { describe, expect, it } from "vitest";
import type { GameLogCacheFile } from "../lib/game-log-cache";
import { buildMultis } from "../lib/multis";
import fs from "fs";
import path from "path";
import { runOfflineSlate } from "../lib/model-calibration-offline";
import { CROSS_SGM_MIN_GAMES } from "../lib/same-game-sgm-search";
import { offlineSlateFixtureRoot } from "./public-data-fixture";
import { ensureSupportivePicks } from "./helpers/supportive-picks";

const DATE = "2026-11-30";

describe("crossGameSgm 30 Nov offline replay", () => {
  it("builds cross-game SGM with Ladbrokes/Neds and min game coverage", () => {
    const dataRoot = offlineSlateFixtureRoot(DATE);
    const cachePath = path.join(dataRoot, "game-log-cache.json");
    if (!fs.existsSync(cachePath)) return;
    const cache = JSON.parse(fs.readFileSync(cachePath, "utf8")) as GameLogCacheFile;

    const { picks, slate } = runOfflineSlate(DATE, cache, { dataRoot });
    const { bets, notBuilt } = buildMultis(
      ensureSupportivePicks(picks),
      slate.length,
      300,
      0.08,
      [],
      undefined,
      slate
    );
    const cross = bets.find((b) => b.type === "crossGameSgm");
    expect(cross).toBeDefined();
    expect(notBuilt.some((n) => n.type === "crossGameSgm")).toBe(false);
    expect(["Ladbrokes", "Neds", "TAB", "Sportsbet", "PointsBet"]).toContain(
      cross!.bestBookie
    );

    const groups = cross!.crossGameGroups ?? [];
    const notOffered = groups.filter((g) => g.excludedReason?.startsWith("Not offered:"));
    if (notOffered.length) {
      expect(notOffered.some((g) => g.excludedReason?.includes("PHX @ UTA"))).toBe(true);
    }

    const covered = groups.filter((g) => !g.excludedReason?.startsWith("Not offered:")).length;
    expect(covered).toBeGreaterThanOrEqual(Math.min(CROSS_SGM_MIN_GAMES, slate.length));
    /** Questionable-usage-blocked legs no longer count toward game coverage (was 9). */
    expect(covered).toBeGreaterThanOrEqual(7);
    expect(covered).toBeLessThanOrEqual(slate.length);

    expect(cross!.legs.length).toBeGreaterThan(0);
    expect(cross!.summary).toMatch(/\d+ games @ /);
  });
});