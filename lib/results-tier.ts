import type { LegTier } from "./leg-tier.js";
import type { CardTier } from "./card-tier.js";
import { LEG_TIER_LABEL } from "./leg-tier.js";
import { CARD_TIER_LABEL } from "./card-tier.js";
import type { StatRow } from "./results-types.js";
import type { OfficialBetRow } from "./official-bet-settle.js";
import type { ValueLegRow } from "./value-leg-track.js";
import type { GamesSgmBetRow } from "./games-sgm-freeze.js";

const SHOW_TIERS: CardTier[] = ["radiant", "diamond", "gold", "bronze"];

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
  tier: CardTier;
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
      if (leg.legTier !== (tier as LegTier)) continue;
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
    const allBets: Array<{ result: string; stakeUnits: number; profitUnits: number | null }> = [
      ...input.officialBets.filter((b) => b.cardTier === tier),
      ...input.gamesSgms.filter((b) => b.cardTier === tier),
    ];
    for (const bet of allBets) {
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

    return { tier, label: CARD_TIER_LABEL[tier], singles, bets };
  });
}