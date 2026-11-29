import type { LegReason } from "./leg-reason-types.js";
import { impliedTeamTotals } from "./game-lines-consensus.js";
import type { SlateGame } from "./types.js";

const MIN_GAP = 3;
const MIN_TEAM_GAMES = 5;
const MAX_ABS_DELTA = 25;

export function impliedPointsReasonPhrase(
  teamName: string,
  game: SlateGame | undefined,
  teamSeasonPpg: number | undefined,
  isHome: boolean,
  log = console.log
): LegReason | null {
  if (!game || teamSeasonPpg == null || !Number.isFinite(teamSeasonPpg)) return null;
  const total = game.consensusTotal ?? game.total;
  const spread = game.consensusSpread ?? game.spread;
  if (total == null || spread == null) return null;
  const implied = impliedTeamTotals(total, spread);
  const teamImplied = isHome ? implied.home : implied.away;
  if (!Number.isFinite(teamImplied)) return null;
  const delta = Math.round(teamImplied - teamSeasonPpg);
  if (Math.abs(delta) < MIN_GAP) return null;
  if (Math.abs(delta) > MAX_ABS_DELTA) {
    log(
      `implied-team-total: hide ${teamName} Δ${delta} (>${MAX_ABS_DELTA}); check team PPG source`
    );
    return null;
  }
  const sign = delta >= 0 ? `+${delta}` : `${delta}`;
  return {
    type: "context",
    text: `${teamName} projected ${Math.round(teamImplied)} (${sign} on avg)`,
  };
}

export { MIN_TEAM_GAMES, MAX_ABS_DELTA };