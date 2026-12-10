import type { InjuryEntry, PickLeg, PlayerGameLog } from "./types.js";
import { usageRedistributionForInjury } from "./absence-angle-engine.js";
import { legBestMyBookieQuote } from "./my-bookies.js";
import {
  blendedSitProbability,
  fairPriceFromProbability,
  pOutWeightForStatus,
} from "./injury-status-out-weight.js";
import { playerLastName } from "./player-last-name.js";
import { contingentIfSitRungEligible } from "./l10-band-clamp.js";

export type ContingentPlay = {
  playerId: string;
  playerName: string;
  market: string;
  line: number;
  price: number | null;
  blendedProbability: number;
  blendedFair: number;
  edgePct: number | null;
  valueFlag: boolean;
  legId?: string;
};

const CONTINGENT_MARKETS = new Set(["dd", "td", "pts", "reb", "ast", "3pm"]);

function marketShort(market: string): string {
  if (market === "dd") return "DD";
  if (market === "td") return "TD";
  if (market === "3pm") return "3pm";
  return market;
}

function formatRung(leg: PickLeg): string {
  if (leg.market === "dd") return "DD";
  if (leg.market === "td") return "TD";
  const m = leg.market === "3pm" ? "3pm" : leg.market;
  return `${leg.line}+ ${m}`;
}

function injuryWatchesContingent(status: string): boolean {
  return status === "Questionable" || status === "Doubtful" || status === "Probable";
}

function probabilitiesForLeg(
  leg: PickLeg,
  injury: InjuryEntry
): { pIfOut: number; pIfPlays: number } | null {
  const pIfOut = leg.probability;
  const pIfPlays = leg.preAbsenceProbability ?? leg.probability;
  if (!Number.isFinite(pIfOut) || !Number.isFinite(pIfPlays)) return null;
  const last = playerLastName(injury.playerName).toLowerCase();
  const absenceNamed = (leg.reasons ?? []).some((r) =>
    (r.text ?? "").toLowerCase().includes(last)
  );
  if (!leg.absenceAdjusted && !absenceNamed && pIfPlays === pIfOut) return null;
  return { pIfOut, pIfPlays };
}

export function contingentPlaysForInjury(
  injury: InjuryEntry,
  input: {
    injuries: InjuryEntry[];
    picks: PickLeg[];
    logsByPlayer: Map<string, PlayerGameLog[]>;
    teamPlayerIds: string[];
    nameByPlayer: Map<string, string>;
    positionByPlayer?: Map<string, string>;
    max?: number;
  }
): ContingentPlay[] {
  if (!injuryWatchesContingent(injury.status)) return [];
  const pOut = pOutWeightForStatus(injury.status);
  if (pOut <= 0) return [];

  const redistribution = usageRedistributionForInjury(injury, {
    injuries: input.injuries,
    logsByPlayer: input.logsByPlayer,
    teamPlayerIds: input.teamPlayerIds,
    nameByPlayer: input.nameByPlayer,
    positionByPlayer: input.positionByPlayer,
  });
  const beneficiaryIds = new Set(
    (redistribution?.beneficiaries ?? []).map((b) => b.playerId)
  );
  if (!beneficiaryIds.size) return [];

  const rows: ContingentPlay[] = [];
  for (const leg of input.picks) {
    if (!beneficiaryIds.has(leg.playerId)) continue;
    if (!CONTINGENT_MARKETS.has(leg.market)) continue;
    if (
      !contingentIfSitRungEligible(leg, {
        injuries: input.injuries,
        logsByPlayer: input.logsByPlayer,
      })
    ) {
      continue;
    }
    const probs = probabilitiesForLeg(leg, injury);
    if (!probs) continue;
    const blendedP = blendedSitProbability(pOut, probs.pIfOut, probs.pIfPlays);
    const quote = legBestMyBookieQuote(leg.bookiePrices);
    const price = quote?.price ?? leg.bestPrice ?? null;
    const blendedFair = fairPriceFromProbability(blendedP);
    const edgePct =
      price != null && blendedFair > 0
        ? Math.round(((price / blendedFair - 1) * 100) * 10) / 10
        : null;
    rows.push({
      playerId: leg.playerId,
      playerName: leg.playerName,
      market: leg.market,
      line: leg.line,
      price,
      blendedProbability: blendedP,
      blendedFair,
      edgePct,
      valueFlag: edgePct != null && edgePct >= 5,
      legId: leg.id,
    });
  }
  rows.sort((a, b) => (b.edgePct ?? -999) - (a.edgePct ?? -999));
  const max = input.max ?? 3;
  return rows.slice(0, max);
}

export function formatContingentPlayLine(play: ContingentPlay, priceAtLabel?: string): string {
  const name = playerLastName(play.playerName);
  const rung =
    play.market === "dd" || play.market === "td"
      ? marketShort(play.market)
      : `${play.line}+ ${marketShort(play.market)}`;
  const priceBit =
    play.price != null ? `$${play.price.toFixed(0)}` : "no price";
  const fairBit = `$${play.blendedFair.toFixed(0)}`;
  const tail = priceAtLabel ? `, price at ${priceAtLabel}` : "";
  return `${name} ${rung} ${priceBit} (blended fair ${fairBit}${tail})`;
}

export function formatContingentBeneficiaryLift(injury: InjuryEntry): string[] {
  const lifts = (injury.teammateEffects ?? [])
    .filter((e) => e.delta >= 0.3)
    .slice(0, 4)
    .map((e) => {
      const stat =
        e.stat === "threes" ? "3pm" : e.stat === "pts" || e.stat === "reb" || e.stat === "ast" ? e.stat : "usage";
      return `${playerLastName(e.playerName)} (+${stat})`;
    });
  return lifts;
}