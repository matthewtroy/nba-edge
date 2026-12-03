import type { InjuryEntry, InjuryStatus, PlayerGameLog } from "./types.js";
import {
  passesAbsenceRotationGate,
  seasonUsageShare,
  type AbsenceRotationContext,
} from "./starter-eligibility.js";

/** A rotation player whose report status just worsened. */
export type NewsEvent = {
  at: string;
  source: string;
  playerId: string;
  playerName: string;
  teamId: string;
  teamName: string;
  gameId: string;
  fromStatus: InjuryStatus | "Available";
  toStatus: "Out" | "Doubtful" | "Questionable";
  seasonUsageShare: number;
};

export function newsStatusTransition(
  from: string | undefined,
  to: string
): to is NewsEvent["toStatus"] {
  const prev = from && from.length ? from : "Available";
  if (prev === to) return false;
  if (to === "Out" || to === "Doubtful") return true;
  return to === "Questionable" && prev === "Available";
}

function teammateLogsFor(
  logsByPlayer: Map<string, PlayerGameLog[]>,
  teamId: string,
  playerId: string,
  teamIdByPlayer?: Map<string, string>
): PlayerGameLog[][] {
  if (!teamIdByPlayer) return [];
  const mates: PlayerGameLog[][] = [];
  for (const [id, tid] of teamIdByPlayer) {
    if (id === playerId || tid !== teamId) continue;
    const logs = logsByPlayer.get(id);
    if (logs?.length) mates.push(logs);
  }
  return mates;
}

/**
 * Diff this tick's injury rows against the previous tick.
 * A news event is a gate-passing player moving to Out or Doubtful, or to
 * Questionable from Available. The first tick (no previous file) seeds nothing.
 */
export function diffNewsEvents(input: {
  previous: InjuryEntry[];
  next: InjuryEntry[];
  hadPrevious: boolean;
  at: string;
  logsByPlayer: Map<string, PlayerGameLog[]>;
  teamIdByPlayer?: Map<string, string>;
}): NewsEvent[] {
  if (!input.hadPrevious) return [];
  const prev = new Map(input.previous.map((row) => [row.playerId, row]));
  const events: NewsEvent[] = [];
  for (const row of input.next) {
    const from = prev.get(row.playerId)?.status ?? "Available";
    if (!newsStatusTransition(from, row.status)) continue;
    const logs = input.logsByPlayer.get(row.playerId) ?? [];
    const ctx: AbsenceRotationContext = {
      teamId: row.teamId,
      teammateLogs: teammateLogsFor(
        input.logsByPlayer,
        row.teamId,
        row.playerId,
        input.teamIdByPlayer
      ),
    };
    if (!passesAbsenceRotationGate(logs, ctx)) continue;
    events.push({
      at: input.at,
      source: row.source,
      playerId: row.playerId,
      playerName: row.playerName,
      teamId: row.teamId,
      teamName: row.teamName,
      gameId: row.gameId,
      fromStatus: from,
      toStatus: row.status,
      seasonUsageShare: seasonUsageShare(logs, ctx),
    });
  }
  return events;
}

export function mergeNewsEvents(existing: NewsEvent[], fresh: NewsEvent[]): NewsEvent[] {
  const seen = new Set(existing.map((e) => `${e.playerId}|${e.fromStatus}|${e.toStatus}`));
  const out = [...existing];
  for (const event of fresh) {
    const key = `${event.playerId}|${event.fromStatus}|${event.toStatus}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(event);
  }
  return out;
}
