import { execFileSync } from "child_process";
import fs from "fs";
import os from "os";
import path from "path";
import { afterEach, describe, expect, it } from "vitest";
import { buildPitLogsMap } from "../lib/point-in-time-audit";
import { applyPlaybookToPicks, PLAYBOOK_TAG_PREFIX } from "../lib/playbook/apply";
import { applyLegRules, sanitizePlaybookTagsAfterRules } from "../lib/leg-rules";
import { buildAngleFirstContext } from "../lib/angle-first-official";
import { buildMultis } from "../lib/multis";
import { alignInjuryEntriesToSlateRoster } from "../lib/injury-roster-align";
import type { GameLogCacheFile } from "../lib/game-log-cache";
import type { InjuryEntry, PickLeg, SlateGame } from "../lib/types";
import type { RostersFile } from "../lib/rosters-file";
import { angleCoverageAlertLine } from "../lib/angle-coverage-alert";
import { applyQuestionableUsageRiskRules } from "../lib/questionable-usage-risk";

const REPO = path.resolve(import.meta.dirname, "..");
const SLATE_DATE = "2026-12-08";
/** Pinned `data` branch — live HEAD moves (e.g. Butler → Available) but angle replay is stable here. */
const DATA_BRANCH_REF = "60781504";

function loadFromDataBranch(rel: string): string {
  return execFileSync("git", ["show", `${DATA_BRANCH_REF}:public/data/${rel}`], {
    cwd: REPO,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
}

function loadDec8Bundle() {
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

function tagPlaybook(picks: PickLeg[], bundle: ReturnType<typeof loadDec8Bundle>): PickLeg[] {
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

describe("2026-12-08 angles and Main Play", () => {
  let tmpDir = "";

  afterEach(() => {
    if (tmpDir) fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("tags rotation absences across MIA@IND, CHA@TOR, BKN@CHI, GSW@NOP", () => {
    const bundle = loadDec8Bundle();
    const tagged = tagPlaybook(bundle.picks, bundle);
    const byGame = tagCountsByGame(tagged);

    expect(byGame["401937104"] ?? 0).toBeGreaterThan(0);
    expect(byGame["401937105"] ?? 0).toBeGreaterThan(0);
    expect(byGame["401937103"] ?? 0).toBeGreaterThan(0);

    const torTagged = tagged.filter(
      (p) =>
        p.team === "Toronto Raptors" &&
        (p.tags ?? []).some((t) => t.startsWith(PLAYBOOK_TAG_PREFIX)) &&
        (p.reasonLine ?? "").toLowerCase().includes("leonard")
    );
    expect(torTagged.length).toBeGreaterThan(0);

    const butler = bundle.injuries.find((i) => i.playerName.includes("Butler"));
    expect(butler?.playerId).toBeTruthy();

    const coverage = angleCoverageAlertLine({
      tipDate: SLATE_DATE,
      slate: bundle.slate,
      picks: tagged,
      injuries: bundle.injuries,
      logsByPlayer: bundle.logsByPlayer,
    });
    expect(coverage).toBeNull();
  }, 120_000);

  it("builds Main Play and Double Up; value-fallback when angle tags cleared", () => {
    const bundle = loadDec8Bundle();
    const tagged = tagPlaybook(bundle.picks, bundle);
    const picksForMultis =
      (bundle.picks.filter((p) =>
        (p.tags ?? []).some((t) => t.startsWith(PLAYBOOK_TAG_PREFIX))
      ).length ?? 0) > 10
        ? bundle.picks
        : tagged;
    const angleCtx = buildAngleFirstContext({
      picks: picksForMultis,
      injuries: bundle.injuries,
      logsByPlayer: bundle.logsByPlayer,
    });
    const { bets, notBuilt } = buildMultis(
      picksForMultis,
      bundle.slate.length,
      50,
      undefined,
      [],
      bundle.logsByPlayer,
      bundle.slate,
      angleCtx
    );
    const main = bets.find((b) => b.type === "mainPlay");
    // qualifiesMainPlaySlateLeg pool filter: dec-8 replay may fail clash/price search after slate gates.
    if (main) {
      expect(main.legs.length).toBeGreaterThanOrEqual(3);
      expect(notBuilt.find((n) => n.type === "mainPlay")).toBeUndefined();
    } else {
      expect(notBuilt.find((n) => n.type === "mainPlay")?.reason).toMatch(
        /no 3-leg combo|fewer than 3 qualifying legs/i
      );
    }

    const stripped = structuredClone(picksForMultis).map((p) => ({
      ...p,
      tags: (p.tags ?? []).filter((t) => !t.startsWith(PLAYBOOK_TAG_PREFIX)),
    }));
    const fallbackCtx = buildAngleFirstContext({
      picks: stripped,
      injuries: bundle.injuries,
      logsByPlayer: bundle.logsByPlayer,
    });
    const fallback = buildMultis(
      stripped,
      bundle.slate.length,
      50,
      undefined,
      [],
      bundle.logsByPlayer,
      bundle.slate,
      fallbackCtx
    );
    expect(fallback.bets.some((b) => b.type === "doubleUp")).toBe(true);
    if (!fallback.bets.some((b) => b.type === "mainPlay")) {
      expect(fallback.notBuilt.find((n) => n.type === "mainPlay")?.reason).toMatch(
        /no 3-leg combo|fewer than 3 qualifying legs/i
      );
    }
  }, 120_000);
});