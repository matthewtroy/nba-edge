import fs from "fs";
import path from "path";
import type { InjuryEntry } from "./types.js";
import { loadGameLogCache } from "./game-log-cache.js";
import {
  applyInjuryStatusMeta,
  backfillInjuryStatusFields,
  buildInjuryStatusMetaContext,
} from "./injury-status-meta.js";
import {
  INJURY_STATUS_HISTORY_FILE,
  loadInjuryStatusHistoryFile,
  recordInjuryStatusChanges,
  writeInjuryStatusHistoryFile,
} from "./injury-status-history.js";
import { dedupeInjurySlateRows } from "./injury-slate-merge.js";
import { applyInjuryStatusCarryForward } from "./injury-status-carry-forward.js";
import { readRostersFile, rosterIndexFromFile } from "./rosters-file.js";

export function prepareInjuriesForPersist(
  rootOutDir: string,
  slateDate: string,
  previous: InjuryEntry[],
  incoming: InjuryEntry[],
  teamPlayerIdsByTeam: Map<string, string[]>,
  sweepIso: string
): { injuries: InjuryEntry[]; history: ReturnType<typeof loadInjuryStatusHistoryFile> } {
  const cache = loadGameLogCache(rootOutDir);
  const ctx = buildInjuryStatusMetaContext(cache, teamPlayerIdsByTeam);
  ctx.sweepIso = sweepIso;
  const rosterIndex = rosterIndexFromFile(readRostersFile(rootOutDir));
  const dedupedIncoming = dedupeInjurySlateRows(incoming, rosterIndex);
  const carried = applyInjuryStatusCarryForward(previous, dedupedIncoming, sweepIso);
  const withMeta = applyInjuryStatusMeta(previous, carried, ctx);
  const injuries = dedupeInjurySlateRows(withMeta, rosterIndex);
  const historyPath = path.join(rootOutDir, INJURY_STATUS_HISTORY_FILE);
  let statusHistory = loadInjuryStatusHistoryFile(historyPath);
  statusHistory = recordInjuryStatusChanges(statusHistory, {
    slateDate,
    previous,
    next: injuries,
    observedAt: sweepIso,
    ctx: {
      playerLogsById: ctx.playerLogsById,
      teamGamesByTeamId: ctx.teamGamesByTeamId,
      rootOutDir,
    },
  });
  return { injuries, history: statusHistory };
}

export function backfillCurrentInjuryStatusFields(
  rootOutDir: string,
  slateDates: string[],
  teamPlayerIdsByTeam: Map<string, string[]>,
  now: Date
): number {
  const cache = loadGameLogCache(rootOutDir);
  const ctx = buildInjuryStatusMetaContext(cache, teamPlayerIdsByTeam);
  ctx.sweepIso = now.toISOString();
  let touched = 0;
  for (const date of slateDates) {
    const injPath = path.join(rootOutDir, date, "injuries.json");
    if (!fs.existsSync(injPath)) continue;
    let rows: InjuryEntry[];
    try {
      rows = JSON.parse(fs.readFileSync(injPath, "utf8")) as InjuryEntry[];
    } catch {
      continue;
    }
    const next = backfillInjuryStatusFields(rows, ctx);
    if (JSON.stringify(next) !== JSON.stringify(rows)) {
      fs.writeFileSync(injPath, `${JSON.stringify(next, null, 2)}\n`);
      touched++;
    }
  }
  return touched;
}

export function persistInjurySlateFiles(
  rootOutDir: string,
  slateDate: string,
  previous: InjuryEntry[],
  incoming: InjuryEntry[],
  teamPlayerIdsByTeam: Map<string, string[]>,
  sweepIso: string,
  slateDir: string
): InjuryEntry[] {
  const { injuries, history } = prepareInjuriesForPersist(
    rootOutDir,
    slateDate,
    previous,
    incoming,
    teamPlayerIdsByTeam,
    sweepIso
  );
  writeInjuryStatusHistoryFile(path.join(rootOutDir, INJURY_STATUS_HISTORY_FILE), history);
  fs.writeFileSync(path.join(slateDir, "injuries.json"), `${JSON.stringify(injuries, null, 2)}\n`);
  return injuries;
}