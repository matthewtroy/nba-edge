import type { InjuryEntry, PickLeg, MultiBet } from "./types.js";
import type { AngleFirstContext } from "./angle-first-official.js";
import {
  contingentPlaysForInjury,
  type ContingentPlay,
} from "./contingent-if-sits.js";
import { fairPriceFromProbability } from "./injury-status-out-weight.js";
import { legPriceAtBookie } from "./single-bookie.js";
import { playerLastName } from "./player-last-name.js";
import { usageRedistributionForInjury } from "./absence-angle-engine.js";
import { publishedLegMeetsMinFair } from "./card-published-price-floor.js";

const MAIN_PLAY_CONTINGENT_EDGE_PCT = 15;
const BUILDER_CONTINGENT_EDGE_PCT = 5;

export type ContingentLegMeta = {
  label: string;
  injuryName: string;
  blendedFair: number;
  edgePct: number;
  meetsMainPlay: boolean;
  meetsBuilder: boolean;
};

function injuryWatches(status: string): boolean {
  return status === "Questionable" || status === "Doubtful" || status === "Probable";
}

function teamPlayerIds(injuries: InjuryEntry[], teamId: string): string[] {
  const ids = new Set<string>();
  for (const i of injuries) {
    if (i.teamId === teamId && i.playerId) ids.add(i.playerId);
  }
  return [...ids];
}

function playToMeta(
  injury: InjuryEntry,
  play: ContingentPlay,
  pick?: PickLeg
): ContingentLegMeta {
  const price = play.price;
  const blendedFair = play.blendedFair;
  const edgePct = play.edgePct ?? -999;
  const name = playerLastName(injury.playerName);
  const label = `If ${name} sits`;
  const meetsBuilder = edgePct >= BUILDER_CONTINGENT_EDGE_PCT;
  const pIfPlays = pick?.preAbsenceProbability ?? pick?.probability ?? play.blendedProbability;
  const fairIfPlays = fairPriceFromProbability(Math.max(pIfPlays, 1e-6));
  const priceOkIfPlays =
    price != null && fairIfPlays > 0 ? price + 1e-9 >= fairIfPlays : false;
  const meetsMainPlay =
    edgePct >= MAIN_PLAY_CONTINGENT_EDGE_PCT && priceOkIfPlays;
  return {
    label,
    injuryName: injury.playerName,
    blendedFair,
    edgePct,
    meetsMainPlay,
    meetsBuilder,
  };
}

/** Map pick leg id → contingent card metadata (blended edge). */
export function buildContingentLegIndex(
  ctx?: AngleFirstContext
): Map<string, ContingentLegMeta> {
  const out = new Map<string, ContingentLegMeta>();
  if (!ctx?.injuries?.length || !ctx.logsByPlayer || !ctx.picks?.length) return out;

  const nameByPlayer = new Map<string, string>();
  for (const p of ctx.picks) nameByPlayer.set(p.playerId, p.playerName);

  for (const injury of ctx.injuries) {
    if (!injuryWatches(injury.status)) continue;
    const teamIds = teamPlayerIds(ctx.injuries, injury.teamId);
    const redistribution = usageRedistributionForInjury(injury, {
      injuries: ctx.injuries,
      logsByPlayer: ctx.logsByPlayer,
      teamPlayerIds: teamIds,
      nameByPlayer,
    });
    if (!redistribution?.beneficiaries?.length) continue;

    const rows = contingentPlaysForInjury(injury, {
      injuries: ctx.injuries,
      picks: ctx.picks,
      logsByPlayer: ctx.logsByPlayer,
      teamPlayerIds: teamIds,
      nameByPlayer,
      max: 12,
    });
    for (const row of rows) {
      if (!row.legId) continue;
      const pick = ctx.picks.find((p) => p.id === row.legId);
      const meta = playToMeta(injury, row, pick);
      const prev = out.get(row.legId);
      if (!prev || meta.edgePct > prev.edgePct) out.set(row.legId, meta);
    }
  }
  return out;
}

export function contingentBlendedMeetsCardPrice(
  leg: PickLeg,
  bookie: string,
  meta: ContingentLegMeta
): boolean {
  const price = legPriceAtBookie(leg, bookie) ?? leg.bestPrice;
  if (price == null || meta.blendedFair <= 1) return false;
  return publishedLegMeetsMinFair(price, meta.blendedFair);
}

export function contingentLabelForLegs(
  legs: PickLeg[],
  index: Map<string, ContingentLegMeta>
): string | undefined {
  const labels = new Set<string>();
  for (const leg of legs) {
    const m = index.get(leg.id);
    if (m) labels.add(m.label);
  }
  if (!labels.size) return undefined;
  return [...labels].join(" · ");
}

export function stampContingentOnMulti(
  multi: MultiBet,
  legs: PickLeg[],
  index: Map<string, ContingentLegMeta>
): MultiBet {
  const label = contingentLabelForLegs(legs, index);
  if (!label) return multi;
  return {
    ...multi,
    variant: multi.variant ? `${multi.variant} · ${label}` : label,
    summary: `${multi.summary} · ${label}`,
  };
}