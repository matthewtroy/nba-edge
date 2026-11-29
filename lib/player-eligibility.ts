import type { InjuryEntry } from "./types.js";
import { injuryEntryRecencyMs } from "./injury-report-time.js";
import type { PlayerGameLog } from "./types.js";
import { isOutOrDoubtful } from "./injury-match.js";
import { normalizePlayerName } from "./player-names.js";
import { isReturningWithHistory } from "./returning-teammate.js";

export interface EligibilityInput {
  playerId: string;
  playerName: string;
  teamId: string;
  gameLogs: PlayerGameLog[];
  injuriesByPlayer: Map<string, InjuryEntry>;
  rosterIds: Set<string>;
  returningPlayerIds: Set<string>;
}

/** Players who must not appear in any leg or multi */
export function isPlayerExcluded(input: EligibilityInput): boolean {
  const inj = input.injuriesByPlayer.get(input.playerId);
  if (inj && isOutOrDoubtful(inj.status)) return true;

  if (!input.rosterIds.has(input.playerId)) return true;

  const last3 = input.gameLogs
    .filter((g) => g.minutes >= 0)
    .slice(0, 3);
  if (
    last3.length >= 3 &&
    last3.every((g) => g.minutes <= 0) &&
    !input.returningPlayerIds.has(input.playerId)
  ) {
    return true;
  }

  return false;
}

export function injuriesByPlayerId(injuries: InjuryEntry[]): Map<string, InjuryEntry> {
  const map = new Map<string, InjuryEntry>();
  for (const i of injuries) {
    const prev = map.get(i.playerId);
    if (!prev || injuryEntryRecencyMs(i) >= injuryEntryRecencyMs(prev)) {
      map.set(i.playerId, i);
    }
  }
  return map;
}

export function detectReturningFromNotes(
  injuries: InjuryEntry[],
  logsByPlayer?: Map<string, PlayerGameLog[]>,
  teamIdByPlayer?: Map<string, string>
): Set<string> {
  const ids = new Set<string>();
  if (!logsByPlayer) return ids;

  const byTeam = new Map<string, string[]>();
  for (const playerId of logsByPlayer.keys()) {
    const teamId = teamIdByPlayer?.get(playerId);
    if (!teamId) continue;
    const arr = byTeam.get(teamId) ?? [];
    arr.push(playerId);
    byTeam.set(teamId, arr);
  }

  for (const [playerId, logs] of logsByPlayer) {
    const teamId = teamIdByPlayer?.get(playerId);
    const teamPlayerIds = teamId ? byTeam.get(teamId) ?? [] : [];
    const teamLogs =
      teamPlayerIds.length > 1
        ? { gameLogsByPlayer: logsByPlayer, teamPlayerIds }
        : undefined;
    const { active } = isReturningWithHistory(
      {
        id: playerId,
        name: "",
        teamId: teamId ?? "",
        teamName: "",
        position: "G",
        headshotUrl: "",
        seasonAvgMinutes: 0,
        gameLogs: logs,
      },
      injuries,
      teamLogs
    );
    if (!active) continue;
    ids.add(playerId);
  }
  return ids;
}

export function matchInjuryToExcludedByName(
  injuries: InjuryEntry[],
  rosterIdByName: Map<string, string>
): Map<string, InjuryEntry> {
  const map = new Map<string, InjuryEntry>();
  for (const inj of injuries) {
    let id = inj.playerId;
    if (!rosterIdByName.has(normalizePlayerName(inj.playerName))) {
      const byName = rosterIdByName.get(normalizePlayerName(inj.playerName));
      if (byName) id = byName;
    }
    if (!id) continue;
    inj.playerId = id;
    map.set(id, inj);
  }
  return map;
}