import type { PickLeg } from "./types.js";
import type { OfficialCardFile } from "./official-card-time.js";
import type { OfficialBetRow } from "./official-bet-settle.js";
import { combinedExactLineAtBookie } from "./best-line-bookie.js";
import { pickLegFromSnapshot } from "./official-leg-snapshot.js";
import { profitUnitsForBet } from "./official-bet-settle.js";

function multiForBet(card: OfficialCardFile, bet: OfficialBetRow) {
  return (
    card.multis.find(
      (m) =>
        m.type === bet.betType &&
        m.legs.length === bet.legIds.length &&
        m.legs.every((id, i) => id === bet.legIds[i])
    ) ?? null
  );
}

/** Exact-line combined price for a settled Main Play when a card exists; else published price. */
export function mainPlayExactCombinedPrice(
  bet: OfficialBetRow,
  card: OfficialCardFile | null,
  picksById: Map<string, PickLeg>
): number | undefined {
  if (!bet.legIds.length) {
    return bet.publishedCombinedPrice;
  }
  if (!card) return bet.publishedCombinedPrice;
  const multi = multiForBet(card, bet);
  if (!multi) return bet.publishedCombinedPrice;
  const bookie = multi.bestBookie ?? bet.bookie ?? card.bookie;
  if (!bookie) return bet.publishedCombinedPrice;
  const legs = multi.legs
    .map((id) => picksById.get(id) ?? (card.legSnapshots?.[id] ? pickLegFromSnapshot(card.legSnapshots![id]) : null))
    .filter((l): l is PickLeg => l != null);
  if (legs.length !== multi.legs.length) return bet.publishedCombinedPrice;
  const exact = combinedExactLineAtBookie(legs, bookie);
  return exact ?? bet.publishedCombinedPrice;
}

export function mainPlayExactLineProfitUnits(
  bet: OfficialBetRow,
  card: OfficialCardFile | null,
  picksById: Map<string, PickLeg>
): number | null {
  if (bet.result === "pending" || bet.profitUnits == null) return null;
  const price = mainPlayExactCombinedPrice(bet, card, picksById);
  return profitUnitsForBet(bet.result, bet.stakeUnits, price);
}

export type MainPlayRecordMeta = {
  earlierSystemBets: number;
  recordedProfit: number;
  exactLineProfit: number;
};

export function summarizeMainPlayExactLine(
  bets: OfficialBetRow[],
  cardForSlate: (ymd: string) => OfficialCardFile | null,
  picksForSlate: (ymd: string) => PickLeg[]
): { earlierSystemBets: number; recordedProfit: number; exactLineProfit: number } {
  let earlierSystemBets = 0;
  let recordedProfit = 0;
  let exactLineProfit = 0;
  for (const bet of bets) {
    if (bet.betType !== "mainPlay" || bet.result === "pending" || bet.profitUnits == null) continue;
    if (bet.recordSystem === "earlier-system") earlierSystemBets += 1;
    recordedProfit += bet.profitUnits;
    const picks = picksForSlate(bet.slateDate);
    const byId = new Map(picks.map((p) => [p.id, p]));
    const exact = mainPlayExactLineProfitUnits(bet, cardForSlate(bet.slateDate), byId);
    exactLineProfit += exact ?? bet.profitUnits;
  }
  return {
    earlierSystemBets,
    recordedProfit: Math.round(recordedProfit * 100) / 100,
    exactLineProfit: Math.round(exactLineProfit * 100) / 100,
  };
}