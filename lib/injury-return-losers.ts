import type { InjuryEntry, PlayerGameLog } from "./types.js";
import { detectReturningFromNotes } from "./player-eligibility.js";
import { logsForModelRates } from "./baseline.js";

/** When a star returns, rotation mates who gained minutes/stats may lose (e.g. Zion back → Queen). */
export function returningTeammateLosers(
  inj: InjuryEntry,
  injuries: InjuryEntry[],
  logsByPlayer: Map<string, PlayerGameLog[]>,
  teamPlayerIds: string[]
): string[] {
  const teamIdByPlayer = new Map<string, string>();
  for (const id of teamPlayerIds) teamIdByPlayer.set(id, inj.teamId);
  const returning = detectReturningFromNotes(injuries, logsByPlayer, teamIdByPlayer);
  if (!returning.size) return [];
  const losers: string[] = [];
  for (const id of teamPlayerIds) {
    if (id === inj.playerId) continue;
    const logs = logsForModelRates(logsByPlayer.get(id) ?? []);
    if (logs.length < 5) continue;
    const recent = logs.slice(0, 3);
    const before = logs.slice(3, 6);
    const minsRecent = recent.reduce((s, g) => s + g.minutes, 0) / recent.length;
    const minsBefore = before.reduce((s, g) => s + g.minutes, 0) / before.length;
    if (minsBefore - minsRecent >= 3) {
      const name = injuries.find((i) => i.playerId === id)?.playerName ?? id;
      losers.push(name.split(" ").pop() ?? name);
    }
  }
  return losers;
}