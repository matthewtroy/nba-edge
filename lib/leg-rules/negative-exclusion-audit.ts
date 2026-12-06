import type { InjuryEntry, PickLeg, SlateGame } from "../types.js";
import type { PlayerGameLog } from "../types.js";
import type { GameLogCacheFile } from "../game-log-cache.js";
import { applyOpponentSizeRules, OPPONENT_SIZE_TAG } from "./opponent-size.js";
import { applyPeckingDiscountRules } from "./pecking-discount.js";
import { applyReturningTeammateExclusions } from "./negative-exclusions.js";

export type NegativeRuleAuditRow = {
  rule: string;
  market: string;
  tagged: number;
  total: number;
};

function marketTotals(picks: PickLeg[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const p of picks) {
    m.set(p.market, (m.get(p.market) ?? 0) + 1);
  }
  return m;
}

/** Re-apply downside rules on a clone and count exclusions per market. */
export function auditNegativeExclusionRules(input: {
  picks: PickLeg[];
  injuries: InjuryEntry[];
  logsByPlayer: Map<string, PlayerGameLog[]>;
  slate: SlateGame[];
  cache?: GameLogCacheFile;
}): NegativeRuleAuditRow[] {
  const totals = marketTotals(input.picks);
  const rows: NegativeRuleAuditRow[] = [];

  const oppClone = structuredClone(input.picks);
  for (const leg of oppClone) {
    delete leg.negativeRuleExcluded;
    leg.tags = (leg.tags ?? []).filter((t) => t !== OPPONENT_SIZE_TAG);
  }
  applyOpponentSizeRules({ ...input, picks: oppClone });
  const oppByMarket = new Map<string, number>();
  for (const p of oppClone) {
    if (!p.tags.includes(OPPONENT_SIZE_TAG)) continue;
    oppByMarket.set(p.market, (oppByMarket.get(p.market) ?? 0) + 1);
  }
  for (const [market, total] of totals) {
    rows.push({
      rule: OPPONENT_SIZE_TAG,
      market,
      tagged: oppByMarket.get(market) ?? 0,
      total,
    });
  }

  const peckClone = structuredClone(input.picks);
  for (const leg of peckClone) {
    delete leg.negativeRuleExcluded;
  }
  applyPeckingDiscountRules({
    picks: peckClone,
    injuries: input.injuries,
    logsByPlayer: input.logsByPlayer,
  });
  const peckByMarket = new Map<string, number>();
  for (const p of peckClone) {
    if (p.negativeRuleExcluded !== true) continue;
    peckByMarket.set(p.market, (peckByMarket.get(p.market) ?? 0) + 1);
  }
  for (const [market, total] of totals) {
    if (market !== "reb" && market !== "q1reb") continue;
    rows.push({
      rule: "Pecking discount",
      market,
      tagged: peckByMarket.get(market) ?? 0,
      total,
    });
  }

  const retClone = structuredClone(input.picks);
  for (const leg of retClone) {
    delete leg.negativeRuleExcluded;
  }
  applyReturningTeammateExclusions(retClone);
  const retByMarket = new Map<string, number>();
  for (const p of retClone) {
    if (p.negativeRuleExcluded !== true) continue;
    retByMarket.set(p.market, (retByMarket.get(p.market) ?? 0) + 1);
  }
  for (const [market, total] of totals) {
    rows.push({
      rule: "Returning teammate",
      market,
      tagged: retByMarket.get(market) ?? 0,
      total,
    });
  }

  return rows;
}