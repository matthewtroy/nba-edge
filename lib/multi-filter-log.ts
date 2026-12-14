import type { MultiBet, MultiNotBuilt, MultiType, PickLeg } from "./types.js";
import { qualifiesCrossBoostLeg, qualifiesMainPlayLeg } from "./main-play-eligibility.js";
import { MIN_LEG_FAIR as MULTIS_MIN_FAIR } from "./multis.js";
import { getMultiBuildTraces } from "./multi-build-trace.js";
import { countQ1MultiFilters, formatQ1MultiFilterCounts } from "./q1-multi-filter-counts.js";
import { cardTierForLegs, CARD_TIER_LABEL, normalizeCardTier } from "./card-tier.js";

const TYPE_LABEL: Record<MultiType, string> = {
  mainPlay: "Main Play",
  doubleUp: "Best Double Up",
  booster: "Booster",
  q1Multi: "Best Q1 Play",
  crossGameSgm: "Cross-Game SGM Multi (retired)",
  boostSgm: "Best Multi",
  longshot: "Longshot",
};

export function countEligibleByType(picks: PickLeg[]): Record<string, number> {
  const q1Counts = countQ1MultiFilters(picks, MULTIS_MIN_FAIR);
  const crossBoost = picks.filter((l) => qualifiesCrossBoostLeg(l));
  return {
    mainPlay: picks.filter((l) => qualifiesMainPlayLeg(l)).length,
    crossBoost: crossBoost.length,
    q1Legs: q1Counts.fairMin,
    q1Games: q1Counts.onePerGame,
    q1Supportive: q1Counts.supportive,
    q1HitGap: q1Counts.hitGap,
    priced: picks.length,
  };
}

export function logMultiBuildSummary(input: {
  picks: PickLeg[];
  pool: PickLeg[];
  built: MultiBet[];
  notBuilt: MultiNotBuilt[];
}): void {
  const counts = countEligibleByType(input.picks);
  const q1Stages = countQ1MultiFilters(input.picks, MULTIS_MIN_FAIR);
  console.log(
    `multis filter: picks=${input.picks.length} pool=${input.pool.length} (fair≥${MULTIS_MIN_FAIR}) · main-eligible=${counts.mainPlay} crossBoost=${counts.crossBoost} · ${formatQ1MultiFilterCounts(q1Stages)}`
  );
  for (const t of getMultiBuildTraces()) {
    const stage = `eligible=${t.eligible} edge-pool=${t.bestBookie ?? "?"}:${t.bestEdgePool} clash-skipped=${t.clashCandidates} range-cands=${t.rangeCandidates}`;
    console.log(
      `multis filter [${t.type}${t.variant ? `:${t.variant}` : ""}] stages: ${stage}`
    );
    console.log(
      `multis filter [${t.type}${t.variant ? `:${t.variant}` : ""}]: ${t.built ? "built" : "not built"} — ${t.detail}`
    );
  }
  for (const n of input.notBuilt) {
    const key = `${n.type}${n.variant ? `:${n.variant}` : ""}`;
    if (getMultiBuildTraces().some((t) => `${t.type}${t.variant ? `:${t.variant}` : ""}` === key)) {
      continue;
    }
    const label = n.variant ? `${TYPE_LABEL[n.type]} (${n.variant})` : TYPE_LABEL[n.type];
    console.log(`multis filter [${key}]: not built — ${n.reason}`);
  }
  for (const b of input.built) {
    const key = `${b.type}${b.variant ? `:${b.variant}` : ""}`;
    if (getMultiBuildTraces().some((t) => `${t.type}${t.variant ? `:${t.variant}` : ""}` === key && t.built)) {
      continue;
    }
    const total =
      b.bestBookieTotal != null && b.bestBookie
        ? `$${b.bestBookieTotal.toFixed(2)} @ ${b.bestBookie}`
        : "fair/take-at";
    const bookie = b.bestBookie ?? "";
    const tier =
      normalizeCardTier(b.cardTier) ??
      (bookie
        ? cardTierForLegs(
            b.legs
              .map((id) => input.picks.find((p) => p.id === id))
              .filter((l): l is PickLeg => l != null),
            bookie
          )
        : null);
    const tierNote = tier ? ` · card ${CARD_TIER_LABEL[tier]}` : "";
    console.log(`multis filter [${key}]: built — ${b.legs.length} legs · ${total}${tierNote}`);
  }
}