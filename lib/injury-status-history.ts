import fs from "fs";
import path from "path";
import { execFileSync } from "child_process";
import type { InjuryEntry, InjuryStatus } from "./types.js";
import { injuryEntryRecencyMs } from "./injury-report-time.js";
import {
  injuriesByStatusScope,
  loadPriorSlateInjuriesByScope,
  resolveBaselineInjuryStatus,
} from "./injury-status-scope.js";
import { resolveDataGitRef } from "./restore-data-branch.js";
import { SLATE_FOLDER_PATTERN } from "./slate-retention.js";
import type { InjuryStatusChange, InjuryStatusHistoryFile } from "./injury-status-history-ui.js";
import type { PlayerGameLog } from "./types.js";

export type { InjuryStatusChange, InjuryStatusHistoryFile } from "./injury-status-history-ui.js";
export {
  INJURY_STATUS_TRANSITION_WINDOW_MS,
  injuryStatusHealthyForTransition,
  recentActiveStatusTransition,
} from "./injury-status-history-ui.js";

import { INJURY_STATUS_HISTORY_FILE } from "./injury-status-history-ui.js";

export { INJURY_STATUS_HISTORY_FILE } from "./injury-status-history-ui.js";
export const INJURY_STATUS_HISTORY_REL = `public/data/${INJURY_STATUS_HISTORY_FILE}`;

export const INJURY_STATUS_HISTORY_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;
export const INJURY_STATUS_HISTORY_BACKFILL_DAYS = 3;

export function emptyInjuryStatusHistory(): InjuryStatusHistoryFile {
  return { version: 1, changes: [] };
}

export function loadInjuryStatusHistoryFile(filePath: string): InjuryStatusHistoryFile {
  if (!fs.existsSync(filePath)) return emptyInjuryStatusHistory();
  try {
    const raw = JSON.parse(fs.readFileSync(filePath, "utf8")) as InjuryStatusHistoryFile;
    if (raw?.version === 1 && Array.isArray(raw.changes)) return raw;
  } catch {
    /* corrupt */
  }
  return emptyInjuryStatusHistory();
}

export function writeInjuryStatusHistoryFile(
  filePath: string,
  file: InjuryStatusHistoryFile
): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(file, null, 2)}\n`);
}

/** Remove no-op transitions (including spurious Out→Out) before persist. */
export function sanitizeInjuryStatusHistory(
  file: InjuryStatusHistoryFile
): InjuryStatusHistoryFile {
  const changes = file.changes.filter(
    (c) => c.fromStatus !== c.toStatus && !(c.fromStatus === "Out" && c.toStatus === "Out")
  );
  if (changes.length === file.changes.length) return file;
  return { version: 1, changes };
}

export function injuryStatusHistoryEntryCount(
  file: InjuryStatusHistoryFile | null | undefined
): number {
  if (!file || !Array.isArray(file.changes)) {
    console.warn("injuryStatusHistoryEntryCount: unexpected shape — treating as 0 entries");
    return 0;
  }
  return file.changes.length;
}

function changeKey(c: InjuryStatusChange): string {
  const g = c.gameId ?? "";
  return `${c.playerId}:${g}:${c.slateDate}:${c.fromStatus}:${c.toStatus}:${c.observedAt.slice(0, 16)}`;
}

function observedAtForEntry(entry: InjuryEntry, fallbackIso: string): string {
  const ms = injuryEntryRecencyMs(entry);
  return Number.isFinite(ms) && ms > 0 ? new Date(ms).toISOString() : fallbackIso;
}

export interface RecordInjuryStatusChangeContext {
  playerLogsById?: Map<string, PlayerGameLog[]>;
  teamGamesByTeamId?: Map<string, { gameId: string; date: string }[]>;
  priorSlatesByScope?: Map<string, InjuryEntry>;
  rootOutDir?: string;
}

/** Append status transitions when a slate `injuries.json` is written. */
export function recordInjuryStatusChanges(
  history: InjuryStatusHistoryFile,
  opts: {
    slateDate: string;
    previous: InjuryEntry[];
    next: InjuryEntry[];
    observedAt: string;
    ctx?: RecordInjuryStatusChangeContext;
  }
): InjuryStatusHistoryFile {
  const prevMap = injuriesByStatusScope(opts.previous);
  const nextMap = injuriesByStatusScope(opts.next);
  const priorSlatesByScope =
    opts.ctx?.priorSlatesByScope ??
    (opts.ctx?.rootOutDir
      ? loadPriorSlateInjuriesByScope(opts.ctx.rootOutDir, opts.slateDate)
      : new Map<string, InjuryEntry>());
  const seen = new Set(history.changes.map(changeKey));
  const additions: InjuryStatusChange[] = [];

  for (const [, entry] of nextMap) {
    const baseline = resolveBaselineInjuryStatus(entry, {
      previousOnSlate: prevMap,
      priorSlatesByScope,
      history,
    });
    if (baseline == null) continue;
    const fromStatus: InjuryStatus = baseline;
    const toStatus = entry.status;
    if (fromStatus === toStatus) continue;
    if (fromStatus === "Out" && toStatus === "Out") continue;
    const row: InjuryStatusChange = {
      playerId: entry.playerId,
      playerName: entry.playerName,
      teamId: entry.teamId,
      gameId: entry.gameId,
      slateDate: opts.slateDate,
      fromStatus,
      toStatus,
      observedAt: entry.statusChangedAt ?? observedAtForEntry(entry, opts.observedAt),
      source: entry.source,
    };
    const key = changeKey(row);
    if (seen.has(key)) continue;
    seen.add(key);
    additions.push(row);
  }

  if (!additions.length) return history;
  return sanitizeInjuryStatusHistory({
    version: 1,
    changes: [...history.changes, ...additions],
  });
}

export function pruneInjuryStatusHistory(
  history: InjuryStatusHistoryFile,
  now: Date
): InjuryStatusHistoryFile {
  const minMs = now.getTime() - INJURY_STATUS_HISTORY_RETENTION_MS;
  const changes = history.changes.filter((c) => Date.parse(c.observedAt) >= minMs);
  if (changes.length === history.changes.length) return history;
  return { version: 1, changes };
}

export function mergeInjuryStatusHistory(
  base: InjuryStatusHistoryFile,
  incoming: InjuryStatusHistoryFile
): InjuryStatusHistoryFile {
  const seen = new Set(base.changes.map(changeKey));
  const merged = [...base.changes];
  for (const c of incoming.changes) {
    const key = changeKey(c);
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(c);
  }
  merged.sort((a, b) => Date.parse(a.observedAt) - Date.parse(b.observedAt));
  return { version: 1, changes: merged };
}

function gitShowJson<T>(rootDir: string, dataRef: string, relPath: string): T | null {
  try {
    const raw = execFileSync("git", ["show", `${dataRef}:${relPath}`], {
      cwd: rootDir,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
      maxBuffer: 32 * 1024 * 1024,
    });
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function gitLogInjuryCommits(
  rootDir: string,
  dataRef: string,
  relPath: string,
  sinceIso: string
): string[] {
  try {
    const raw = execFileSync(
      "git",
      [
        "log",
        dataRef,
        `--since=${sinceIso}`,
        "--format=%H",
        "--",
        relPath,
      ],
      { cwd: rootDir, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }
    );
    return raw
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);
  } catch {
    return [];
  }
}

function listSlateInjuryPathsOnRef(rootDir: string, dataRef: string): string[] {
  try {
    const raw = execFileSync(
      "git",
      ["ls-tree", "-r", "--name-only", dataRef, "public/data"],
      { cwd: rootDir, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }
    );
    return raw
      .split("\n")
      .map((l) => l.trim())
      .filter((p) => /\/injuries\.json$/.test(p))
      .filter((p) => SLATE_FOLDER_PATTERN.test(p.split("/")[2] ?? ""));
  } catch {
    return [];
  }
}

/** Rebuild recent changes from data-branch `injuries.json` git history (default 3 days). */
export function backfillInjuryStatusHistoryFromDataBranch(
  rootDir: string,
  now: Date,
  daysBack = INJURY_STATUS_HISTORY_BACKFILL_DAYS
): InjuryStatusHistoryFile {
  const dataRef = resolveDataGitRef(rootDir);
  if (!dataRef) return emptyInjuryStatusHistory();

  const since = new Date(now.getTime() - daysBack * 24 * 60 * 60 * 1000);
  const sinceIso = since.toISOString();
  const paths = listSlateInjuryPathsOnRef(rootDir, dataRef);
  let history = emptyInjuryStatusHistory();

  for (const relPath of paths) {
    const slateDate = relPath.split("/")[2] ?? "";
    if (!slateDate) continue;
    const commits = gitLogInjuryCommits(rootDir, dataRef, relPath, sinceIso);
    if (commits.length < 2) continue;
    const ordered = [...commits].reverse();
    let prev = gitShowJson<InjuryEntry[]>(rootDir, ordered[0]!, relPath) ?? [];
    for (let i = 1; i < ordered.length; i++) {
      const next = gitShowJson<InjuryEntry[]>(rootDir, ordered[i]!, relPath) ?? [];
      history = recordInjuryStatusChanges(history, {
        slateDate,
        previous: prev,
        next,
        observedAt: new Date(now.getTime()).toISOString(),
      });
      prev = next;
    }
  }
  return pruneInjuryStatusHistory(history, now);
}

export function refreshInjuryStatusHistoryFile(
  rootDir: string,
  now: Date
): InjuryStatusHistoryFile {
  const filePath = path.join(rootDir, "public/data", INJURY_STATUS_HISTORY_FILE);
  const onDisk = loadInjuryStatusHistoryFile(filePath);
  const backfilled = backfillInjuryStatusHistoryFromDataBranch(rootDir, now);
  let merged = mergeInjuryStatusHistory(onDisk, backfilled);
  merged = pruneInjuryStatusHistory(merged, now);
  writeInjuryStatusHistoryFile(filePath, merged);
  return merged;
}
