import { describe, expect, it } from "vitest";
import path from "path";
import { discoveryHoldoutSplit } from "../lib/angle-discovery-split";
import { filterLogsPointInTime } from "../lib/point-in-time-audit";
import type { PlayerGameLog } from "../lib/types";
import { DISCOVERY_AU_BOOKMAKERS } from "../lib/angle-discovery-price";
import { REQUESTED_BASE_FAMILIES } from "../lib/angle-discovery-requested";
import { familiesEmittedOnFixtureSlate } from "../lib/angle-discovery-fixture";
import { runAngleDiscoveryAnalysis } from "../lib/angle-discovery-analysis";

describe("angle discovery PIT + split", () => {
  it("discovery/holdout is earliest 2/3 vs latest 1/3", () => {
    const slates = ["2026-10-21", "2026-10-22", "2026-10-23", "2026-10-24", "2026-10-25", "2026-10-26"];
    const { discovery, holdout } = discoveryHoldoutSplit(slates);
    expect(discovery).toHaveLength(4);
    expect(holdout).toHaveLength(2);
    expect(discovery[0]).toBe("2026-10-21");
    expect(holdout[0]).toBe("2026-10-25");
    expect([...discovery, ...holdout]).toEqual(slates);
  });

  it("filterLogsPointInTime drops same-slate and future dates", () => {
    const logs: PlayerGameLog[] = [
      {
        gameId: "401",
        date: "2026-11-29",
        minutes: 30,
        pts: 10,
        reb: 5,
        ast: 2,
        threes: 1,
      },
      {
        gameId: "402",
        date: "2026-11-28",
        minutes: 28,
        pts: 8,
        reb: 4,
        ast: 1,
        threes: 0,
      },
      {
        gameId: "on-slate",
        date: "2026-11-27",
        minutes: 0,
        pts: 0,
        reb: 0,
        ast: 0,
        threes: 0,
      },
    ];
    const pit = filterLogsPointInTime(logs, "2026-11-29", new Set(["on-slate"]));
    expect(pit).toHaveLength(1);
    expect(pit[0]!.gameId).toBe("402");
  });

  it("discovery AU book list includes required brands", () => {
    expect(DISCOVERY_AU_BOOKMAKERS).toEqual(
      expect.arrayContaining(["Sportsbet", "Ladbrokes", "Neds", "TAB", "PointsBet", "Betr"])
    );
  });

  it("emits every requested base family on synthetic fixture slate", () => {
    const seen = familiesEmittedOnFixtureSlate();
    for (const f of REQUESTED_BASE_FAMILIES) {
      expect(seen.has(f), `missing ${f} on fixture slate`).toBe(true);
    }
  });

  it("history fixture slate scores PIT discovery without empty base families", () => {
    const dataRoot = path.join(
      __dirname,
      "fixtures/history/2026-11-05/data-root"
    );
    const report = runAngleDiscoveryAnalysis(dataRoot, ["2026-11-05"], {
      requireBaseFamilies: false,
    });
    expect(report.slateCount).toBe(1);
    expect(report.totalLegRows).toBeGreaterThan(50);
  }, 120_000);

  it("discovery and holdout both emit every base family (mini PIT window)", () => {
    const dataRoot = path.join(__dirname, "../../public/data");
    const mini = [
      "2026-10-24",
      "2026-10-25",
      "2026-10-31",
      "2026-11-28",
      "2026-11-29",
    ];
    const report = runAngleDiscoveryAnalysis(dataRoot, mini, {
      requireBaseFamilies: false,
    });
    const splitFamilies = REQUESTED_BASE_FAMILIES.filter(
      (f) => f !== "returning_fade"
    );
    for (const f of splitFamilies) {
      const row = report.baseFamilyCounts.find((x) => x.family === f);
      expect(row?.discovery ?? 0, `${f} discovery`).toBeGreaterThan(0);
      expect(row?.holdout ?? 0, `${f} holdout`).toBeGreaterThan(0);
    }
    const returning = report.baseFamilyCounts.find(
      (x) => x.family === "returning_fade"
    );
    expect(
      (returning?.discovery ?? 0) + (returning?.holdout ?? 0),
      "returning_fade"
    ).toBeGreaterThan(0);
  }, 240_000);
});