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
  evaluateAngleRotationGap,
  gamesMissingAngleTags,
} from "../lib/angle-coverage-alert";
import { applyQuestionableUsageRiskRules } from "../lib/questionable-usage-risk";
import { crossGameStructuralLeg } from "../lib/cross-game-sgm-leg";
import {
  attachThinWithoutRedistributionReasons,
  sanitizeZeroLiftAbsenceAngles,
} from "../lib/absence-angle-leg-sanitize";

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
  sanitizeZeroLiftAbsenceAngles(cloned);
  attachThinWithoutRedistributionReasons({
    picks: cloned,
    injuries: bundle.injuries,
    logsByPlayer: bundle.logsByPlayer,
    slate: bundle.slate,
  });
  return cloned;
}

describe("2026-12-09 absence angles and cards", () => {
  it("drops zero-lift Boozer angles on MEM; rotation-gap audit unchanged", () => {
    const bundle = loadDec9Bundle();
    const tagged = tagPlaybook(bundle.picks, bundle);
    const spencer = tagged.filter((l) => l.playerName === "Cam Spencer");
    const stewart = tagged.filter((l) => l.playerName === "Isaiah Stewart");
    for (const group of [spencer, stewart]) {
      expect(
        group.some(
          (l) =>
            (l.reasonLine ?? "").match(/Boozer out →/) &&
            (l.tags ?? []).some((t) => /^playbook:R[1-4]$/.test(t))
        )
      ).toBe(false);
      expect(
        group.some((l) =>
          (l.reasons ?? []).some((r) =>
            String(typeof r === "string" ? r : r.text).includes(
              "Boozer out →"
            )
          )
        )
      ).toBe(false);
    }

    const gap = evaluateAngleRotationGap({
      tipDate: SLATE_DATE,
      slate: bundle.slate,
      picks: tagged,
      injuries: bundle.injuries,
      logsByPlayer: bundle.logsByPlayer,
    });
    if (gamesMissingAngleTags({
      slate: bundle.slate,
      picks: tagged,
      injuries: bundle.injuries,
      logsByPlayer: bundle.logsByPlayer,
    }).some((g) => g.id === "401937079")) {
      expect(gap).toBeTruthy();
      expect(gap?.detail).toMatch(/R1–R4|rotation/i);
      expect(gap?.detail).toMatch(/Atlanta Hawks/);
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
    if (main) {
      expect(main.legs.length).toBeGreaterThanOrEqual(3);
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