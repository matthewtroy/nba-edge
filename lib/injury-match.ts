import type { InjuryEntry, InjuryStatus } from "./types.js";
import { normalizePlayerName } from "./player-names.js";

export interface RosterIndex {
  byId: Set<string>;
  idByName: Map<string, string>;
  idByTeamName: Map<string, string>;
}

export function buildRosterIndex(
  rosters: { teamId: string; athletes: { id: string; name: string }[] }[]
): RosterIndex {
  const byId = new Set<string>();
  const idByName = new Map<string, string>();
  const idByTeamName = new Map<string, string>();
  for (const team of rosters) {
    for (const a of team.athletes) {
      byId.add(a.id);
      const norm = normalizePlayerName(a.name);
      idByName.set(norm, a.id);
      idByTeamName.set(`${team.teamId}|${norm}`, a.id);
    }
  }
  return { byId, idByName, idByTeamName };
}

export function resolveInjuryPlayerId(
  inj: { playerId?: string; playerName: string; teamId?: string },
  roster: RosterIndex
): string | undefined {
  if (inj.playerId && roster.byId.has(inj.playerId)) return inj.playerId;
  const norm = normalizePlayerName(inj.playerName);
  if (inj.teamId) {
    const scoped = roster.idByTeamName.get(`${inj.teamId}|${norm}`);
    if (scoped) return scoped;
  }
  return roster.idByName.get(norm);
}

export function mergeInjuryEntry(
  entry: InjuryEntry,
  roster: RosterIndex,
  unmatchedLog: string[]
): InjuryEntry | null {
  const resolvedId = resolveInjuryPlayerId(entry, roster);
  if (!resolvedId) {
    unmatchedLog.push(`injury: unmatched ${entry.playerName} (${entry.source})`);
    return null;
  }
  return { ...entry, playerId: resolvedId };
}

export function isOutOrDoubtful(status: InjuryStatus): boolean {
  return status === "Out" || status === "Doubtful";
}

export function findInjuryForPlayer(
  injuries: InjuryEntry[],
  player: { id: string; name: string; teamId?: string }
): InjuryEntry | undefined {
  const byId = injuries.find((i) => i.playerId && i.playerId === player.id);
  if (byId) return byId;
  const norm = normalizePlayerName(player.name);
  for (const inj of injuries) {
    if (player.teamId && inj.teamId && inj.teamId !== player.teamId) continue;
    if (inj.playerId && inj.playerId === player.id) return inj;
    if (normalizePlayerName(inj.playerName) === norm) return inj;
  }
  return undefined;
}