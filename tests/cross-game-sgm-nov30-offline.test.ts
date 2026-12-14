import { describe, expect, it } from "vitest";
import type { GameLogCacheFile } from "../lib/game-log-cache";
import { buildMultis } from "../lib/multis";
import fs from "fs";
import path from "path";
import { runOfflineSlate } from "../lib/model-calibration-offline";
import { offlineSlateFixtureRoot } from "./public-data-fixture";
import { ensureSupportivePicks } from "./helpers/supportive-picks";

const DATE = "2026-11-30";

describe("crossGameSgm 30 Nov offline replay", () => {
  it("does not build retired Cross-Game SGM", () => {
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
    expect(bets.find((b) => b.type === "crossGameSgm")).toBeUndefined();
    expect(notBuilt.some((n) => n.type === "crossGameSgm")).toBe(false);
  });
});
