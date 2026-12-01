import type { PickLeg } from "./types.js";
import { edgeFairTakeAt } from "./leg-edge-fair.js";
import { FEED_BOOKIES } from "./card-bookie.js";
import { playForPick } from "./playbook/detect.js";

export const SCOUT_ALERT_MIN_PRICE_ABOVE_FAIR = 0.2;
export const SCOUT_ALERT_MIN_EDGE = 0.08;

export type ScoutAlertCandidate = {
  legId: string;
  playerName: string;
  market: string;
  line: number;
  playbookTag?: string;
  price: number;
  fairPrice: number;
  edgePct: number;
  reason: "price_above_fair" | "edge_new_angle";
};

export type PriorScoutLeg = {
  price: number;
  edgePct: number;
  angleKey: string;
};

function bestAuPrice(leg: PickLeg): number | undefined {
  const prices = leg.bookiePrices ?? {};
  let best = 0;
  for (const book of FEED_BOOKIES) {
    const v = prices[book];
    if (v != null && v > best) best = v;
  }
  if (best > 0) return best;
  return leg.bestPrice;
}

export function legAngleKey(leg: PickLeg): string {
  return `${leg.playerId}|${leg.market}|${leg.line}|${(leg.tags ?? []).join(",")}`;
}

export function scoutAlertCandidates(
  picks: PickLeg[],
  situations: import("./playbook/types.js").PlaybookSituation[],
  priorByLeg: Map<string, PriorScoutLeg>
): ScoutAlertCandidate[] {
  const out: ScoutAlertCandidate[] = [];
  for (const leg of picks) {
    const price = bestAuPrice(leg);
    if (price == null || price <= 1) continue;
    const fair = edgeFairTakeAt(leg);
    if (fair <= 1) continue;
    const edgePct = (price - fair) / fair;
    const playbookTag = playForPick(leg, situations) ?? undefined;
    const prior = priorByLeg.get(leg.id);
    const angleKey = legAngleKey(leg);
    const priceAboveFair = price >= fair * (1 + SCOUT_ALERT_MIN_PRICE_ABOVE_FAIR);
    const edgeHit = edgePct >= SCOUT_ALERT_MIN_EDGE;
    const newAngle = !prior || prior.angleKey !== angleKey;
    const edgeImproved = prior ? edgePct > prior.edgePct + 0.02 : true;
    const unchanged =
      prior &&
      prior.angleKey === angleKey &&
      Math.abs(prior.price - price) < 0.001 &&
      edgePct <= prior.edgePct + 0.001;
    if (unchanged) continue;
    if (priceAboveFair && (playbookTag || edgeHit)) {
      out.push({
        legId: leg.id,
        playerName: leg.playerName,
        market: leg.market,
        line: leg.line,
        playbookTag,
        price,
        fairPrice: fair,
        edgePct,
        reason: priceAboveFair ? "price_above_fair" : "edge_new_angle",
      });
    } else if (edgeHit && newAngle && edgeImproved) {
      out.push({
        legId: leg.id,
        playerName: leg.playerName,
        market: leg.market,
        line: leg.line,
        playbookTag,
        price,
        fairPrice: fair,
        edgePct,
        reason: "edge_new_angle",
      });
    }
  }
  return out;
}

/** Example push copy for admin early-value alerts. */
export function formatScoutAlertBody(c: ScoutAlertCandidate): string {
  const tag = c.playbookTag ? `${c.playbookTag} · ` : "";
  const edge = `${Math.round(c.edgePct * 100)}% edge`;
  return `${tag}${c.playerName} ${c.market} ${c.line} @ ${c.price.toFixed(2)} — ${edge} vs fair ${c.fairPrice.toFixed(2)}`;
}

export function scoutAlertRunId(legId: string, dayYmd: string): string {
  return `${dayYmd}:${legId}`;
}