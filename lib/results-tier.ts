import { normalizeCardTier } from "./card-tier.js";
import { normalizeLegTier, type LegTier } from "./leg-tier.js";
import type { CardTier } from "./card-tier.js";
import { CARD_TIER_LABEL } from "./card-tier.js";
import type { StatRow } from "./results-types.js";
import type { OfficialBetRow } from "./official-bet-settle.js";
import type { ValueLegRow } from "./value-leg-track.js";
import type { GamesSgmBetRow } from "./games-sgm-freeze.js";

export type ResultsTierKey = CardTier | "none";

const SHOW_TIERS: ResultsTierKey[] = ["radiant", "diamond", "bronze", "none"];

const SHOW_TIER_LABEL: Record<ResultsTierKey, string> = {
  radiant: CARD_TIER_LABEL.radiant,
  diamond: CARD_TIER_LABEL.diamond,
  bronze: CARD_TIER_LABEL.bronze,
  none: "No tier",
};

function emptyStat(): StatRow {
  return { won: 0, lost: 0, void: 0, staked: 0, profit: 0, roi: null };
}

function finish(row: StatRow): StatRow {
  row.staked = Math.round(row.staked * 100) / 100;
  row.profit = Math.round(row.profit * 100) / 100;
  row.roi = row.staked > 0 ? row.profit / row.staked : null;
  return row;
}

export interface TierResultsRow {
  tier: ResultsTierKey;
  label: string;
  singles: StatRow & { legs: number; hitRate: number | null };
  bets: StatRow & { bets: number; hitRate: number | null };
}

export function summarizeResultsByTier(input: {
  officialBets: OfficialBetRow[];
  valueSingles: ValueLegRow[];
  gamesSgms: GamesSgmBetRow[];
}): TierResultsRow[] {
  return SHOW_TIERS.map((tier) => {
    const singles = { ...emptyStat(), legs: 0, hitRate: null as number | null };
    for (const leg of input.valueSingles) {
      const legTier: LegTier = normalizeLegTier(leg.legTier ?? "none");
      const matches = tier === "none" ? legTier === "none" : legTier === tier;
      if (!matches) continue;
      if (leg.result === "pending" || leg.result === "void") continue;
      singles.legs += 1;
      if (leg.result === "won") {
        singles.won += 1;
        singles.staked += 1;
        singles.profit += leg.price - 1;
      } else {
        singles.lost += 1;
        singles.staked += 1;
        singles.profit -= 1;
      }
    }
    finish(singles);
    const decidedSingles = singles.won + singles.lost;
    singles.hitRate = decidedSingles ? singles.won / decidedSingles : null;

    const bets = { ...emptyStat(), bets: 0, hitRate: null as number | null };
    const allBets: Array<{ result: string; stakeUnits: number; profitUnits: number | null; cardTier?: CardTier | "gold" | "silver" }> = [
      ...input.officialBets,
      ...input.gamesSgms,
    ];
    for (const bet of allBets) {
      const betTier = normalizeCardTier(bet.cardTier);
      const matches = tier === "none" ? !betTier : betTier === tier;
      if (!matches) continue;
      if (bet.result === "pending") continue;
      bets.bets += 1;
      if (bet.result === "won") bets.won += 1;
      else if (bet.result === "lost") bets.lost += 1;
      else bets.void += 1;
      if (bet.profitUnits != null) {
        bets.staked += bet.stakeUnits;
        bets.profit += bet.profitUnits;
      }
    }
    finish(bets);
    const decidedBets = bets.won + bets.lost;
    bets.hitRate = decidedBets ? bets.won / decidedBets : null;

    return { tier, label: SHOW_TIER_LABEL[tier], singles, bets };
  });
}