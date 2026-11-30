import type { OfficialBetRow } from "./official-bet-settle.js";
import type { PickLeg } from "./types.js";
import type { CardLegResult } from "./settle-core.js";
import type { GradedProjectionLeg } from "./graded-leg.js";
import type { ValueLegRow } from "./value-leg-track.js";
import { pickLegForBetId } from "./manual-leg-resolve.js";

export function normalizeResultsMarketKey(market: string): string {
  if (market === "triple_double") return "td";
  if (market === "double_double") return "dd";
  return market;
}

/** Single-leg official extras (e.g. bet365 TD longshot) count in Singles by market. */
export function valueLegRowsFromExtraSingleLegBets(
  bets: OfficialBetRow[],
  gradedById: Map<string, GradedProjectionLeg>,
  legResults: Map<string, CardLegResult>,
  picks: PickLeg[]
): ValueLegRow[] {
  const out: ValueLegRow[] = [];
  for (const bet of bets) {
    if (bet.legIds.length !== 1 || bet.result === "pending") continue;
    const legId = bet.legIds[0]!;
    const graded = gradedById.get(legId);
    const pick = pickLegForBetId(legId, picks);
    if (!pick) continue;
    const result = (graded?.result ?? legResults.get(legId) ?? "pending") as CardLegResult;
    if (result === "pending" || result === "void") continue;
    const price = bet.publishedCombinedPrice ?? pick.bestPrice ?? pick.fairPrice;
    if (price == null || price <= 1) continue;
    out.push({
      id: legId,
      slateDate: bet.slateDate,
      playerName: pick.playerName,
      market: normalizeResultsMarketKey(pick.market),
      line: pick.line,
      result,
      price,
      bookie: bet.bookie ?? pick.bestBookie ?? "bet365",
      fairPrice: pick.fairPrice,
      edgeVsFair: price / Math.max(pick.fairPrice, 1.01) - 1,
      probability: pick.probability,
      stakeUnits: bet.stakeUnits > 0 ? bet.stakeUnits : undefined,
    });
  }
  return out;
}