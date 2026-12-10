import path from "path";
import { describe, expect, it } from "vitest";
import type { PlayerGameLog } from "../lib/types";
import {
  loadPlaybookFixture,
  applyPlaybookFixture,
} from "../lib/playbook-fixture-harness";
import {
  angleRotationGapAlertLine,
  gamesMissingAngleTags,
} from "../lib/angle-coverage-alert";
import {
  detectEngineAbsenceSituations,
  formatHeadlineAbsence,
  meanStat,
  withGamesForSingleAbsent,
  withoutGamesForSingleAbsent,
} from "../lib/absence-angle-engine";
import { logsForAbsenceSplits, logsForModelRates } from "../lib/baseline";
import { normalizeLogsForPlayer } from "../lib/game-log-normalize";
import { PLAYBOOK_TAG_PREFIX } from "../lib/playbook/apply";

const FIX_MAIN = path.join(import.meta.dirname, "..", "tests/fixtures/main-play-2026-12-11");
const FIX_ABS = path.join(import.meta.dirname, "..", "tests/fixtures/absence-angle-2026-12-11");

function poisonSuspectPtsOnly(logs: PlayerGameLog[], gameId: string): PlayerGameLog[] {
  return normalizeLogsForPlayer(
    logs.map((g) => {
      if (g.gameId !== gameId) return g;
      return {
        ...g,
        pts: null,
        reb: 0,
        ast: 0,
        threes: 0,
        minutes: 34,
        fga: 8,
        fta: 0,
        source: "boxscore" as const,
      };
    })
  );
}

describe("absence splits — suspect pts keeps game in sample", () => {
  it("logsForAbsenceSplits keeps minutes-only rows that model rates drop", () => {
    const logs: PlayerGameLog[] = Array.from({ length: 4 }, (_, i) => ({
      gameId: `b${i}`,
      date: `2026-11-${String(24 - i).padStart(2, "0")}`,
      minutes: 32,
      pts: i === 0 ? null : 11,
      reb: i === 0 ? 0 : 5,
      ast: i === 0 ? 0 : 4,
      threes: i === 0 ? 0 : 1,
      fga: 8,
      source: "boxscore" as const,
      ...(i === 0 ? { suspectStats: ["pts"] as const } : {}),
    }));
    expect(logsForModelRates(logs).some((g) => g.gameId === "b0")).toBe(false);
    expect(logsForAbsenceSplits(logs).some((g) => g.gameId === "b0")).toBe(true);
  });

  it("meanStat excludes suspect pts from pts mean but not ast on same games", () => {
    const games: PlayerGameLog[] = [
      {
        gameId: "a",
        date: "2026-11-22",
        minutes: 30,
        pts: null,
        reb: 6,
        ast: 9,
        threes: 1,
        fga: 7,
        source: "boxscore",
        suspectStats: ["pts"],
      },
      {
        gameId: "b",
        date: "2026-11-20",
        minutes: 30,
        pts: 12,
        reb: 5,
        ast: 3,
        threes: 1,
      },
    ];
    expect(meanStat(games, "pts")).toBeCloseTo(12, 5);
    expect(meanStat(games, "ast")).toBeCloseTo(6, 5);
  });
});

describe("absence angle regression — 2026-12-11 fixture slice", () => {
  const bundleMain = loadPlaybookFixture(FIX_MAIN, "2026-12-11");
  const bundle = loadPlaybookFixture(FIX_ABS, "2026-12-11");

  it("Hart ast vs Anunoby out keeps R4 headline sample after suspect pts on one without game", () => {
    const logsByPlayer = new Map(bundle.logsByPlayer);
    const hartId = "3062679";
    const anunobyId = "3934719";
    const hart = logsByPlayer.get(hartId) ?? [];
    const withoutBefore = withoutGamesForSingleAbsent(hart, anunobyId, logsByPlayer);
    expect(withoutBefore.length).toBeGreaterThanOrEqual(5);
    const target = withoutBefore[0]!;
    logsByPlayer.set(hartId, poisonSuspectPtsOnly(hart, target.gameId));
    const withoutAfter = withoutGamesForSingleAbsent(
      logsByPlayer.get(hartId)!,
      anunobyId,
      logsByPlayer
    );
    expect(withoutAfter.length).toBe(withoutBefore.length);
    const mateLogs = logsByPlayer.get(hartId)!;
    const withG = withGamesForSingleAbsent(mateLogs, anunobyId, logsByPlayer);
    const headline = formatHeadlineAbsence({
      absentName: "OG Anunoby",
      beneficiaryName: "Josh Hart",
      without: withoutAfter,
      baseline: withG,
      stat: "ast",
    });
    expect(headline).toMatch(/Anunoby out → Hart 7\.\d ast in 5 games without him \(vs 3\.\d avg\)/);
    const situations = detectEngineAbsenceSituations({
      injuries: bundleMain.injuries,
      picks: bundleMain.picks,
      logsByPlayer,
      slate: bundleMain.slate,
      slateDate: bundleMain.slateDate,
    });
    expect(
      situations.some(
        (s) => s.play === "R4" && s.headline.includes("Hart") && s.headline.includes("ast")
      )
    ).toBe(true);
  });

  it("angle_rotation_gap is empty after playbook apply on fixture cache slice", () => {
    const picks = applyPlaybookFixture(bundle, FIX_ABS);
    const gap = angleRotationGapAlertLine({
      tipDate: bundle.slateDate,
      slate: bundle.slate,
      picks,
      injuries: bundle.injuries,
      logsByPlayer: bundle.logsByPlayer,
    });
    expect(gap).toBeNull();
    expect(
      gamesMissingAngleTags({
        slate: bundle.slate,
        picks,
        injuries: bundle.injuries,
        logsByPlayer: bundle.logsByPlayer,
      })
    ).toHaveLength(0);
    const r14 = picks.filter((p) =>
      (p.tags ?? []).some((t) => /^playbook:R[1-4]$/.test(t))
    );
    const names = new Set(r14.map((p) => p.playerName));
    expect(names.has("Josh Hart")).toBe(true);
    expect(names.has("Joel Embiid")).toBe(true);
    expect(names.has("Isaiah Hartenstein")).toBe(true);
    const hartAst = r14.find((p) => p.playerName === "Josh Hart" && p.market === "ast");
    expect(hartAst?.tags?.some((t) => t.startsWith(PLAYBOOK_TAG_PREFIX))).toBe(true);
  });
});