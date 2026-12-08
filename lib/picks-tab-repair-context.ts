import { execFileSync } from "child_process";
import fs from "fs";
import path from "path";
import type { GameLogCacheFile } from "./game-log-cache.js";
import type { InjuryEntry, PickLeg, MultiBet, SlateGame } from "./types.js";
import { buildPitLogsMap } from "./point-in-time-audit.js";
import { applyLegRules } from "./leg-rules/index.js";
import { OPPONENT_SIZE_TAG } from "./leg-rules/opponent-size.js";

const DEFAULT_DATA_GIT_REF = "origin/data";

function readJsonFromDataPath(
  rootDir: string,
  relFromRepoRoot: string,
  dataGitRef = DEFAULT_DATA_GIT_REF
): string {
  const disk = path.join(rootDir, relFromRepoRoot);
  if (fs.existsSync(disk)) return fs.readFileSync(disk, "utf8");
  return execFileSync("git", ["show", `${dataGitRef}:${relFromRepoRoot}`], {
    cwd: rootDir,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
}

export function loadSlateRepairBundle(
  rootDir: string,
  slateDate: string,
  opts?: { dataGitRef?: string }
): {
  slate: SlateGame[];
  injuries: InjuryEntry[];
  picks: PickLeg[];
  multis: MultiBet[];
  cache: GameLogCacheFile;
  logsByPlayer: Map<string, import("./types.js").PlayerGameLog[]>;
} {
  const ref = opts?.dataGitRef ?? DEFAULT_DATA_GIT_REF;
  const read = (rel: string) => readJsonFromDataPath(rootDir, rel, ref);
  const slate = JSON.parse(read(`public/data/${slateDate}/slate.json`)) as SlateGame[];
  const injuries = JSON.parse(read(`public/data/${slateDate}/injuries.json`)) as InjuryEntry[];
  const picks = JSON.parse(read(`public/data/${slateDate}/picks.json`)) as PickLeg[];
  const multisRaw = JSON.parse(read(`public/data/${slateDate}/multis.json`)) as {
    bets?: MultiBet[];
  };
  const cache = JSON.parse(read("public/data/game-log-cache.json")) as GameLogCacheFile;
  const logsFromCache = new Map<string, import("./types.js").PlayerGameLog[]>();
  for (const [id, row] of Object.entries(cache)) {
    if (row?.logs?.length) logsFromCache.set(id, row.logs);
  }
  const logsByPlayer = buildPitLogsMap(
    logsFromCache,
    slateDate,
    new Set(slate.map((g) => g.id))
  );
  return {
    slate,
    injuries,
    picks,
    multis: multisRaw.bets ?? [],
    cache,
    logsByPlayer,
  };
}

/** Recompute Picks-tab negative gates from frozen picks without mutating stored catalog flags. */
export function picksForPicksTabFreeze(input: {
  picks: PickLeg[];
  injuries: InjuryEntry[];
  logsByPlayer: Map<string, import("./types.js").PlayerGameLog[]>;
  slate: SlateGame[];
  cache: GameLogCacheFile;
}): PickLeg[] {
  const clone = structuredClone(input.picks);
  for (const leg of clone) {
    delete leg.negativeRuleExcluded;
    leg.tags = (leg.tags ?? []).filter((t) => t !== OPPONENT_SIZE_TAG);
  }
  applyLegRules({
    picks: clone,
    injuries: input.injuries,
    logsByPlayer: input.logsByPlayer,
    slate: input.slate,
    slateDate: "",
    cache: input.cache,
  });
  return clone;
}