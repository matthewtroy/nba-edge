import fs from "fs";
import path from "path";
import type { GameLogCacheFile } from "./game-log-cache.js";
import type { InjuryEntry, PickLeg, MultiBet, SlateGame } from "./types.js";
import { buildPitLogsMap } from "./point-in-time-audit.js";
import { applyLegRules } from "./leg-rules/index.js";
import { OPPONENT_SIZE_TAG } from "./leg-rules/opponent-size.js";

export function loadSlateRepairBundle(
  rootDir: string,
  slateDate: string
): {
  slate: SlateGame[];
  injuries: InjuryEntry[];
  picks: PickLeg[];
  multis: MultiBet[];
  cache: GameLogCacheFile;
  logsByPlayer: Map<string, import("./types.js").PlayerGameLog[]>;
} {
  const dir = path.join(rootDir, "public/data", slateDate);
  const slate = JSON.parse(fs.readFileSync(path.join(dir, "slate.json"), "utf8")) as SlateGame[];
  const injuries = JSON.parse(
    fs.readFileSync(path.join(dir, "injuries.json"), "utf8")
  ) as InjuryEntry[];
  const picks = JSON.parse(fs.readFileSync(path.join(dir, "picks.json"), "utf8")) as PickLeg[];
  const multisRaw = JSON.parse(fs.readFileSync(path.join(dir, "multis.json"), "utf8")) as {
    bets?: MultiBet[];
  };
  const cache = JSON.parse(
    fs.readFileSync(path.join(rootDir, "public/data/game-log-cache.json"), "utf8")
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