import fs from "fs";
import path from "path";
import type { InjuryEntry, PickLeg, SlateGame } from "./types.js";
import type { GameLogCacheFile } from "./game-log-cache.js";
import { applyPlaybookToPicks } from "./playbook/apply.js";
import { buildPitLogsMap } from "./point-in-time-audit.js";
import { applyLegRules, sanitizePlaybookTagsAfterRules } from "./leg-rules/index.js";
import { enforceMonotonicModelProbabilities } from "./model-probability-ladder.js";
import { buildAngleFirstContext } from "./angle-first-official.js";
import { enrichLegStrengthOnPicks } from "./leg-strength.js";

const FIXTURE_ROOT = path.join(import.meta.dirname, "..", "tests/fixtures/playbook-2026-12-01");

export type PlaybookFixtureBundle = {
  slateDate: string;
  slate: SlateGame[];
  injuries: InjuryEntry[];
  picks: PickLeg[];
  logsByPlayer: Map<string, import("./types.js").PlayerGameLog[]>;
};

export function loadPlaybookFixture(
  subdir = FIXTURE_ROOT,
  slateDate = "2026-12-01"
): PlaybookFixtureBundle {
  const slate = JSON.parse(fs.readFileSync(path.join(subdir, "slate.json"), "utf8")) as SlateGame[];
  const injuries = JSON.parse(
    fs.readFileSync(path.join(subdir, "injuries.json"), "utf8")
  ) as InjuryEntry[];
  const picks = JSON.parse(fs.readFileSync(path.join(subdir, "picks.json"), "utf8")) as PickLeg[];
  const cache = JSON.parse(
    fs.readFileSync(path.join(subdir, "game-log-cache.json"), "utf8")
  ) as GameLogCacheFile;
  const logsFromCache = new Map<string, import("./types.js").PlayerGameLog[]>();
  for (const [id, row] of Object.entries(cache)) {
    if (row?.logs?.length) logsFromCache.set(id, row.logs);
  }
  const logsByPlayer = buildPitLogsMap(
    logsFromCache,
    slateDate,
    new Set(slate.map((g) => g.id))
  );
  return { slateDate, slate, injuries, picks, logsByPlayer };
}

export function loadPlaybookFixtureCache(
  subdir = FIXTURE_ROOT
): GameLogCacheFile {
  return JSON.parse(
    fs.readFileSync(path.join(subdir, "game-log-cache.json"), "utf8")
  ) as GameLogCacheFile;
}

export function applyPlaybookFixture(
  bundle: PlaybookFixtureBundle,
  fixtureSubdir = FIXTURE_ROOT
): PickLeg[] {
  const picks = structuredClone(bundle.picks);
  const cache = loadPlaybookFixtureCache(fixtureSubdir);
  applyLegRules({
    picks,
    injuries: bundle.injuries,
    logsByPlayer: bundle.logsByPlayer,
    slate: bundle.slate,
    slateDate: bundle.slateDate,
    cache,
  });
  applyPlaybookToPicks({
    picks,
    injuries: bundle.injuries,
    logsByPlayer: bundle.logsByPlayer,
    slate: bundle.slate,
    slateDate: bundle.slateDate,
    rootDir: path.dirname(path.dirname(fixtureSubdir)),
  });
  sanitizePlaybookTagsAfterRules(picks, bundle.logsByPlayer);
  enrichLegStrengthOnPicks({
    picks,
    injuries: bundle.injuries,
    logsByPlayer: bundle.logsByPlayer,
    ctx: buildAngleFirstContext({
      picks,
      injuries: bundle.injuries,
      logsByPlayer: bundle.logsByPlayer,
    }),
    slateDate: bundle.slateDate,
  });
  enforceMonotonicModelProbabilities(picks);
  return picks;
}

export function playbookFixtureRoot(): string {
  return FIXTURE_ROOT;
}