import { execFileSync } from "child_process";
import path from "path";
import { describe, expect, it } from "vitest";
import { buildPitLogsMap } from "../lib/point-in-time-audit";
import { alignInjuryEntriesToSlateRoster } from "../lib/injury-roster-align";
import { applyPlaybookToPicks, PLAYBOOK_TAG_PREFIX } from "../lib/playbook/apply";
import { applyLegRules, sanitizePlaybookTagsAfterRules } from "../lib/leg-rules";
import { buildMultis } from "../lib/multis";
import type { GameLogCacheFile } from "../lib/game-log-cache";
import type { InjuryEntry, PickLeg, SlateGame } from "../lib/types";
import type { RostersFile } from "../lib/rosters-file";
import {
  angleRotationGapAlertLine,
  gamesMissingAngleTags,
} from "../lib/angle-coverage-alert";
import { applyQuestionableUsageRiskRules } from "../lib/questionable-usage-risk";
import { crossGameStructuralLeg } from "../lib/cross-game-sgm-leg";

const REPO = path.resolve(import.meta.dirname, "..");
const SLATE_DATE = "2026-12-09";

function loadFromDataBranch(rel: string): string {
  return execFileSync("git", ["show", `origin/data:public/data/${rel}`], {
    cwd: REPO,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
}

function loadDec9Bundle() {
  const slate = JSON.parse(loadFromDataBranch(`${SLATE_DATE}/slate.json`)) as SlateGame[];
  let injuries = JSON.parse(loadFromDataBranch(`${SLATE_DATE}/injuries.json`)) as InjuryEntry[];
  const picks = JSON.parse(loadFromDataBranch(`${SLATE_DATE}/picks.json`)) as PickLeg[];
  const cache = JSON.parse(loadFromDataBranch("game-log-cache.json")) as GameLogCacheFile;
  const rosters = JSON.parse(loadFromDataBranch("rosters.json")) as RostersFile;
  injuries = alignInjuryEntriesToSlateRoster(injuries, slate, rosters);
  const logsFromCache = new Map<string, import("../lib/types").PlayerGameLog[]>();
  for (const [id, row] of Object.entries(cache)) {
    if (row?.logs?.length) logsFromCache.set(id, row.logs);
  }
  const logsByPlayer = buildPitLogsMap(
    logsFromCache,
    SLATE_DATE,
    new Set(slate.map((g) => g.id))
  );
  return { slate, injuries, picks, cache, logsByPlayer };
}

function tagPlaybook(picks: PickLeg[], bundle: ReturnType<typeof loadDec9Bundle>): PickLeg[] {
  const cloned = structuredClone(picks);
  applyLegRules({
    picks: cloned,
    injuries: bundle.injuries,
    logsByPlayer: bundle.logsByPlayer,
    slate: bundle.slate,
    slateDate: SLATE_DATE,
    cache: bundle.cache,
  });
  applyPlaybookToPicks({
    picks: cloned,
    injuries: bundle.injuries,
    logsByPlayer: bundle.logsByPlayer,
    slate: bundle.slate,
    slateDate: SLATE_DATE,
    rootDir: REPO,
  });
  sanitizePlaybookTagsAfterRules(cloned, bundle.logsByPlayer);
  applyQuestionableUsageRiskRules({
    picks: cloned,
    injuries: bundle.injuries,
    logsByPlayer: bundle.logsByPlayer,
    cache: bundle.cache,
  });
  return cloned;
}

function tagCountsByGame(picks: PickLeg[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const p of picks) {
    if (!(p.tags ?? []).some((t) => t.startsWith(PLAYBOOK_TAG_PREFIX))) continue;
    out[p.gameId] = (out[p.gameId] ?? 0) + 1;
  }
  return out;
}

function absenceTagged(picks: PickLeg[]): PickLeg[] {
  return picks.filter((p) =>
    (p.tags ?? []).some((t) => /^playbook:R[1-4]$/.test(t))
  );
}

describe("2026-12-09 absence angles and cards", () => {
  it("tags rotation absences on ATL and MEM", () => {
    const bundle = loadDec9Bundle();
    const tagged = tagPlaybook(bundle.picks, bundle);
    const byGame = tagCountsByGame(tagged);
    expect(byGame["401937080"] ?? 0).toBeGreaterThan(0);

    const absence = absenceTagged(tagged);
    expect(absence.length).toBeGreaterThan(0);
    const memAbsence = absence.filter((l) => l.gameId === "401937080");
    expect(memAbsence.length).toBeGreaterThan(0);
    expect(
      (memAbsence.map((l) => l.reasonLine ?? "").join(" ") || "").toLowerCase()
    ).toMatch(/boozer|out/);

    const missing = gamesMissingAngleTags({
      slate: bundle.slate,
      picks: tagged,
      injuries: bundle.injuries,
      logsByPlayer: bundle.logsByPlayer,
    });
    expect(missing.map((g) => g.id)).not.toContain("401937080");
    const gap = angleRotationGapAlertLine({
      tipDate: SLATE_DATE,
      slate: bundle.slate,
      picks: tagged,
      injuries: bundle.injuries,
      logsByPlayer: bundle.logsByPlayer,
    });
    if (missing.some((g) => g.id === "401937079")) {
      expect(gap).toBeTruthy();
      expect(String(gap)).toMatch(/rotation outs but zero angle tags.*Atlanta Hawks/);
    }
  }, 120_000);

  it("excludes Q-dependent legs from cross-game pool; Main Play max one scorer per team", () => {
    const bundle = loadDec9Bundle();
    const tagged = tagPlaybook(bundle.picks, bundle);
    const spencer = tagged.find((p) => p.playerName === "Cam Spencer");
    const hendricks = tagged.find((p) => p.playerName === "Taylor Hendricks");
    if (spencer?.questionableUsageBlocked) {
      expect(crossGameStructuralLeg(spencer)).toBe(false);
    }
    if (hendricks?.questionableUsageBlocked) {
      expect(crossGameStructuralLeg(hendricks)).toBe(false);
    }

    const { bets } = buildMultis(
      tagged,
      bundle.slate.length,
      50,
      undefined,
      [],
      undefined,
      bundle.slate
    );
    const main = bets.find((b) => b.type === "mainPlay");
    const cross = bets.find((b) => b.type === "crossGameSgm");
    expect(main?.legs.length).toBeGreaterThanOrEqual(3);
    if (main) {
      const byId = new Map(tagged.map((p) => [p.id, p]));
      const legs = main.legs.map((id) => byId.get(id)!);
      const spursScorers = legs.filter(
        (l) =>
          l.team === "San Antonio Spurs" &&
          (l.market === "pts" || l.market === "3pm")
      );
      expect(spursScorers.length).toBeLessThanOrEqual(1);
    }
    if (cross) {
      const byId = new Map(tagged.map((p) => [p.id, p]));
      for (const id of cross.legs) {
        const leg = byId.get(id);
        expect(leg?.questionableUsageBlocked).not.toBe(true);
      }
    }
  }, 120_000);
});