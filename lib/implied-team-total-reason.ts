import type { LegReason } from "./leg-reason-types.js";
import { impliedTeamTotals } from "./game-lines-consensus.js";
import type { SlateGame } from "./types.js";

const MIN_GAP = 3;

export function impliedPointsReasonPhrase(
  teamName: string,
  game: SlateGame | undefined,
  seasonAvgPts: number | undefined,
  isHome: boolean
): LegReason | null {
  if (!game || seasonAvgPts == null || !Number.isFinite(seasonAvgPts)) return null;
  const total = game.consensusTotal ?? game.total;
  const spread = game.consensusSpread ?? game.spread;
  if (total == null || spread == null) return null;
  const implied = impliedTeamTotals(total, spread);
  const teamImplied = isHome ? implied.home : implied.away;
  if (!Number.isFinite(teamImplied)) return null;
  const delta = Math.round(teamImplied - seasonAvgPts);
  if (Math.abs(delta) < MIN_GAP) return null;
  const sign = delta >= 0 ? `+${delta}` : `${delta}`;
  return {
    type: "context",
    text: `${teamName} projected ${Math.round(teamImplied)} (${sign} on avg)`,
  };
}