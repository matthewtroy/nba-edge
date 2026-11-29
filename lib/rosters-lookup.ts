import type { SlateGame } from "./types.js";
import type { RostersFile } from "./rosters-file.js";
import { rosterPlayersForTeam } from "./rosters-file.js";

export function teamIdFromSlate(
  teamName: string,
  gameId: string,
  slate: SlateGame[]
): string | undefined {
  const game = slate.find((g) => g.id === gameId);
  if (!game) return undefined;
  if (game.homeTeam === teamName) return game.homeTeamId;
  if (game.awayTeam === teamName) return game.awayTeamId;
  return undefined;
}

export function playerMetaFromRosters(
  rosters: RostersFile | null | undefined,
  playerId: string,
  teamId?: string
): { name: string; position: string } | undefined {
  const direct = rosters?.players.find((p) => p.playerId === playerId);
  if (direct) return { name: direct.name, position: direct.position };
  if (teamId) {
    const scoped = rosterPlayersForTeam(rosters, teamId).find((p) => p.playerId === playerId);
    if (scoped) return { name: scoped.name, position: scoped.position };
  }
  return undefined;
}