import fs from "fs";
import path from "path";
import type { InjuryEntry, InjuryStatus } from "./types.js";
import { injuryEntryRecencyMs } from "./injury-report-time.js";
import { injurySlateMergeKey } from "./injury-slate-merge.js";
import type { InjuryStatusChange, InjuryStatusHistoryFile } from "./injury-status-history-ui.js";
import { SLATE_FOLDER_PATTERN } from "./slate-retention.js";

/** Game-scoped key: same player on a different upcoming game is a different injury context. */
export function injuryStatusScopeKey(
  entry: Pick<InjuryEntry, "playerId" | "gameId" | "teamId" | "playerName">
): string {
  const id = entry.playerId?.trim();
  const gameId = entry.gameId?.trim();
  if (id && gameId) return `${id}:${gameId}`;
  return `${injurySlateMergeKey(entry)}:${gameId ?? "?"}`;
}

export function injuriesByStatusScope(entries: InjuryEntry[]): Map<string, InjuryEntry> {
  const map = new Map<string, InjuryEntry>();
  for (const entry of entries) {
    const key = injuryStatusScopeKey(entry);
    const prev = map.get(key);
    if (!prev || injuryEntryRecencyMs(entry) >= injuryEntryRecencyMs(prev)) {
      map.set(key, entry);
    }
  }
  return map;
}

/** Latest `toStatus` from history for this player + game (any slate). */
export function latestHistoryStatusForScope(
  history: InjuryStatusHistoryFile | null | undefined,
  playerId: string,
  gameId: string
): InjuryStatus | null {
  if (!history?.changes?.length || !playerId || !gameId) return null;
  let best: InjuryStatusChange | null = null;
  let bestMs = -1;
  for (const c of history.changes) {
    if (c.playerId !== playerId || c.gameId !== gameId) continue;
    const ms = Date.parse(c.observedAt);
    if (!Number.isFinite(ms) || ms <= bestMs) continue;
    bestMs = ms;
    best = c;
  }
  return best?.toStatus ?? null;
}

/**
 * Baseline status before this write — same game scope only. Prior-slate rows for
 * other games do not apply (B2B prior-night report must not affect next slate).
 */
export function resolveBaselineInjuryStatus(
  entry: InjuryEntry,
  opts: {
    previousOnSlate: Map<string, InjuryEntry>;
    priorSlatesByScope?: Map<string, InjuryEntry>;
    history?: InjuryStatusHistoryFile | null;
  }
): InjuryStatus | null {
  const key = injuryStatusScopeKey(entry);
  const onSlate = opts.previousOnSlate.get(key);
  if (onSlate) return onSlate.status;

  const priorSameGame = opts.priorSlatesByScope?.get(key);
  if (priorSameGame) return priorSameGame.status;

  const fromHistory = latestHistoryStatusForScope(
    opts.history,
    entry.playerId,
    entry.gameId
  );
  if (fromHistory) return fromHistory;

  if (
    opts.priorSlatesByScope &&
    (entry.status === "Out" || entry.status === "Doubtful")
  ) {
    const longTerm = [...opts.priorSlatesByScope.values()].find(
      (r) =>
        r.playerId === entry.playerId &&
        r.gameId !== entry.gameId &&
        (r.status === "Out" || r.status === "Doubtful")
    );
    if (longTerm) return longTerm.status;
  }

  return null;
}

/** Long-term Out/Doubtful: no Active→* transition in window for this game scope. */
export function injuryStatusShowsActiveTransition(
  history: InjuryStatusHistoryFile | null | undefined,
  entry: Pick<InjuryEntry, "playerId" | "gameId" | "status">,
  now: Date,
  windowMs: number
): boolean {
  if (!history?.changes?.length) return false;
  const minMs = now.getTime() - windowMs;
  for (const c of history.changes) {
    if (c.playerId !== entry.playerId) continue;
    if (entry.gameId && c.gameId && c.gameId !== entry.gameId) continue;
    if (c.fromStatus !== "Available") continue;
    const ms = Date.parse(c.observedAt);
    if (!Number.isFinite(ms) || ms < minMs) continue;
    if (c.toStatus === entry.status) return true;
  }
  return false;
}

/** Load `injuries.json` from slate folders before `slateDate` (same gameId keys only). */
export function loadPriorSlateInjuriesByScope(
  rootOutDir: string,
  slateDate: string
): Map<string, InjuryEntry> {
  const out = new Map<string, InjuryEntry>();
  let names: string[] = [];
  try {
    names = fs
      .readdirSync(rootOutDir, { withFileTypes: true })
      .filter((d) => d.isDirectory() && SLATE_FOLDER_PATTERN.test(d.name))
      .map((d) => d.name)
      .filter((d) => d < slateDate)
      .sort();
  } catch {
    return out;
  }
  for (const date of names) {
    const p = path.join(rootOutDir, date, "injuries.json");
    if (!fs.existsSync(p)) continue;
    try {
      const rows = JSON.parse(fs.readFileSync(p, "utf8")) as InjuryEntry[];
      const scoped = injuriesByStatusScope(rows);
      for (const [key, row] of scoped) out.set(key, row);
    } catch {
      /* skip corrupt */
    }
  }
  return out;
}