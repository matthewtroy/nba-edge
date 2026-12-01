import type { InjuryStatus } from "./types.js";

export const INJURY_STATUS_HISTORY_FILE = "injury-status-history.json";
export const INJURY_STATUS_TRANSITION_WINDOW_MS = 48 * 60 * 60 * 1000;

export interface InjuryStatusChange {
  playerId: string;
  playerName: string;
  teamId?: string;
  gameId?: string;
  slateDate: string;
  fromStatus: InjuryStatus;
  toStatus: InjuryStatus;
  observedAt: string;
  source?: string;
}

export interface InjuryStatusHistoryFile {
  version: 1;
  changes: InjuryStatusChange[];
}

export function injuryStatusHealthyForTransition(status: InjuryStatus): boolean {
  return status === "Available";
}

/** Latest transition within `windowMs` from a healthy (Available) status. */
const REPORT_TIME_TOLERANCE_MS = 2 * 60 * 1000;

/** Status change on this game's latest report (statusChangedAt aligns with history). */
export function statusTransitionOnLatestReport(
  history: InjuryStatusHistoryFile | null | undefined,
  entry: {
    playerId: string;
    gameId?: string;
    status?: InjuryStatus;
    statusChangedAt?: string;
  },
  now: Date,
  windowMs = INJURY_STATUS_TRANSITION_WINDOW_MS
): InjuryStatusChange | null {
  if (!history?.changes?.length || !entry.status || !entry.statusChangedAt) return null;
  const changedMs = Date.parse(entry.statusChangedAt);
  if (!Number.isFinite(changedMs)) return null;
  if (now.getTime() - changedMs > windowMs) return null;

  let best: InjuryStatusChange | null = null;
  let bestObs = -1;
  for (const c of history.changes) {
    if (c.playerId !== entry.playerId) continue;
    if (entry.gameId && c.gameId && c.gameId !== entry.gameId) continue;
    if (c.toStatus !== entry.status) continue;
    if (c.fromStatus === c.toStatus) continue;
    const obs = Date.parse(c.observedAt);
    if (!Number.isFinite(obs) || Math.abs(obs - changedMs) > REPORT_TIME_TOLERANCE_MS) continue;
    if (obs > bestObs) {
      bestObs = obs;
      best = c;
    }
  }
  return best;
}

export function recentActiveStatusTransition(
  history: InjuryStatusHistoryFile | null | undefined,
  playerId: string,
  now: Date,
  windowMs = INJURY_STATUS_TRANSITION_WINDOW_MS,
  opts?: { gameId?: string; slateDate?: string }
): InjuryStatusChange | null {
  if (!history?.changes?.length) return null;
  const minMs = now.getTime() - windowMs;
  let best: InjuryStatusChange | null = null;
  let bestMs = -1;
  for (const c of history.changes) {
    if (c.playerId !== playerId) continue;
    if (opts?.gameId && c.gameId && c.gameId !== opts.gameId) continue;
    if (opts?.slateDate && c.slateDate !== opts.slateDate) continue;
    if (!injuryStatusHealthyForTransition(c.fromStatus)) continue;
    const ms = Date.parse(c.observedAt);
    if (!Number.isFinite(ms) || ms < minMs) continue;
    if (ms > bestMs) {
      bestMs = ms;
      best = c;
    }
  }
  return best;
}