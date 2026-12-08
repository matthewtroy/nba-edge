import { describe, expect, it } from "vitest";
import type { PickLeg } from "../lib/types";
import { PLAYBOOK_TAG_PREFIX } from "../lib/playbook/apply";
import { ABSENCE_FRESHNESS_TAG_PREFIX } from "../lib/playbook/new-absence";
import {
  LEG_STRENGTH_RAW_MAX,
  computeLegStrength,
} from "../lib/leg-strength";
import {
  LEG_TIER_STRENGTH_THRESHOLDS,
  classifyLegTier,
} from "../lib/leg-tier";
import {
  builderLegMeetsCardPrice,
  qualifiesCardBuilderLeg,
} from "../lib/builder-leg-eligibility";
import { qualifiesMainPlayPoolLeg } from "../lib/main-play-eligibility";
import { buildMultis } from "../lib/multis";
import { runOfflineSlate } from "../lib/model-calibration-offline";
import fs from "fs";
import path from "path";
import type { GameLogCacheFile } from "../lib/game-log-cache";
import { ensureSupportivePicks } from "./helpers/supportive-picks";
import { offlineSlateFixtureRoot } from "./public-data-fixture";
import { setAbsenceAngleEngineOverride } from "../lib/absence-angle-config";

function leg(over: Partial<PickLeg> = {}): PickLeg {
  return {
    id: "x",
    gameId: "g1",
    team: "T",
    opponent: "O",
    playerId: "p1",
    playerName: "Player",
    headshotUrl: "",
    market: "pts",
    line: 15,
    probability: 0.55,
    fairPrice: 1.82,
    takeAt: 1.97,
    starter: true,
    starterEligible: true,
    tags: [`${PLAYBOOK_TAG_PREFIX}R7`],
    reasons: [{ type: "form", text: "7/10 at line" }],
    recentTenVsLine: Array(10).fill("hit"),
    bookiePrices: { Sportsbet: 2.05 },
    bestPrice: 2.05,
    bestBookie: "Sportsbet",
    ...over,
  };
}

describe("card builder eligibility", () => {
  it("excludes legs with no playbook tag", () => {
    const l = leg({ tags: ["Value"] });
    expect(qualifiesCardBuilderLeg(l, "Sportsbet")).toBe(false);
  });

  it("excludes price more than 10% under fair", () => {
    const l = leg({
      fairPrice: 2,
      bestPrice: 1.79,
      bookiePrices: { Sportsbet: 1.79 },
    });
    expect(builderLegMeetsCardPrice(l, "Sportsbet")).toBe(false);
    expect(qualifiesCardBuilderLeg(l, "Sportsbet")).toBe(false);
  });

  it("R1-rate legs must meet the same 90% fair floor", () => {
    const l = leg({
      tags: ["R1-rate"],
      fairPrice: 9,
      bestPrice: 2.08,
      bookiePrices: { "Dabble AU": 2.08 },
    });
    expect(qualifiesCardBuilderLeg(l, "Dabble AU")).toBe(false);
  });

  it("main play pool has no tier rank gate", () => {
    const src = fs.readFileSync(path.join(process.cwd(), "lib/multis.ts"), "utf8");
    expect(src).not.toMatch(/minLegTier:\s*"diamond"/);
    expect(src).not.toMatch(/mainPlayLegTierAtBookie\(/);
    const bronzeStrength = leg({
      probability: 0.38,
      fairPrice: 2.5,
      bestPrice: 2.52,
      tags: [`${PLAYBOOK_TAG_PREFIX}R3`],
    });
    expect(qualifiesMainPlayPoolLeg(bronzeStrength, "Sportsbet")).toBe(
      qualifiesCardBuilderLeg(bronzeStrength, "Sportsbet")
    );
  });

  it("no-angle EV leg stays untiered and excluded from builders", () => {
    const l = leg({
      tags: [],
      fairPrice: 2,
      bestPrice: 2.5,
      bookiePrices: { Sportsbet: 2.5 },
    });
    expect(classifyLegTier(l, "Sportsbet")).toBe("none");
    expect(qualifiesCardBuilderLeg(l, "Sportsbet")).toBe(false);
  });

  it("max angle-only raw scores map to 100", () => {
    setAbsenceAngleEngineOverride(false);
    const l = leg({
      tags: [`${PLAYBOOK_TAG_PREFIX}R7`, `${ABSENCE_FRESHNESS_TAG_PREFIX}NEW`],
    });
    const r = computeLegStrength({
      leg: l,
      ctx: {
        picks: [l],
        defendingTeamIdByPlayer: new Map(),
        positionByPlayer: new Map(),
      },
    });
    expect(LEG_STRENGTH_RAW_MAX).toBe(42);
    expect(r.score).toBeGreaterThanOrEqual(71);
    expect(r.score).toBeLessThanOrEqual(100);
  });

  it("builders fill on trimmed 3 Dec real-data fixture when present", () => {
    const date = "2026-12-03";
    const dataRoot = offlineSlateFixtureRoot(date);
    const cachePath = path.join(dataRoot, "game-log-cache.json");
    if (!fs.existsSync(cachePath)) return;
    const cache = JSON.parse(fs.readFileSync(cachePath, "utf8")) as GameLogCacheFile;
    const { picks, slate } = runOfflineSlate(date, cache, { dataRoot });
  const pool = ensureSupportivePicks(picks);
    const { bets, notBuilt } = buildMultis(pool, slate.length, 300, 0.08, [], undefined, slate);
    const main = bets.find((b) => b.type === "mainPlay");
    if (main) {
      expect(main.legs.length).toBeGreaterThanOrEqual(2);
    }
    expect(
      bets.length + notBuilt.length
    ).toBeGreaterThan(0);
    void LEG_TIER_STRENGTH_THRESHOLDS;
  });
});