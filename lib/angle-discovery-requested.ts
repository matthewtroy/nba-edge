/** Base angle families the discovery report must emit (≥1 leg each across 38 PIT slates). */
export const REQUESTED_BASE_FAMILIES = [
  "abs_engine_R1",
  "abs_engine_R2",
  "abs_engine_R3",
  "abs_engine_R4",
  "abs_legacy_R1",
  "abs_legacy_R2",
  "abs_legacy_R3",
  "abs_legacy_R4",
  "opp_absence",
  "returning_fade",
  "volume_absence",
  "volume_role",
  "volume_tracking",
  "line_gap_model",
  "price_disagreement",
  "price_value_tag",
  "price_best_vs_consensus",
  "price_band_1p50_2",
  "price_band_2_3",
  "price_band_3_5",
  "price_band_5_plus",
  "form_hit_rate",
  "context_matchup",
  "context_pecking_block",
  "context_pace",
  "context_rank",
  "context_game_total",
  "context_spread",
  "context_rest",
  "context_b2b",
  "context_home",
  "context_away",
] as const;

export type RequestedBaseFamily = (typeof REQUESTED_BASE_FAMILIES)[number];

/** Root-cause notes (pre-fix); retained in report for audit trail. */
export const ANGLE_DISCOVERY_MISSING_CAUSES: { family: string; cause: string }[] = [
  {
    family: "abs_engine_*",
    cause:
      "`lib/angle-discovery-analysis.ts` (~L192): families used `playbookPlayFromLeg` only; engine pass (`setAbsenceAngleEngineOverride(true)`) runs `detectEngineAbsenceSituations` in `lib/playbook/detect.ts` L87–104 without legacy tags — zero `playbook:R*` on stems so `abs_engine_*` never emitted.",
  },
  {
    family: "opp_absence",
    cause:
      "`lib/playbook/detect.ts` L103–105 returns before R7 (`opp_absence`) when engine on; labeling required `playbook:R7` via `angleFamiliesForLeg` (`lib/angle-discovery-families.ts` L9–16) from tagged stems only.",
  },
  {
    family: "volume_* / form_hit_rate / most context_*",
    cause:
      "`lib/angle-discovery-analysis.ts` (~L192–199): non-playbook legs skipped `angleFamiliesForLeg`; history odds legs have empty `reasons` so regex tags in `lib/angle-discovery-families.ts` L56–63 never fired; `classifyLegAngleFirst` only ran on playbook-tagged legs.",
  },
  {
    family: "price_disagreement / price_best_vs_consensus",
    cause:
      "`lib/angle-discovery-families.ts` L64–67: tags required `Bookie disagreement` from live leg rules (`lib/leg-rules/bookie-disagreement.ts`) — not applied in offline history odds pool.",
  },
  {
    family: "price_band_*",
    cause: "Price-band families were not implemented (only ≥$1.50 pool gate in `lib/angle-discovery-price.ts`).",
  },
  {
    family: "context game lines (total, spread, rest, B2B, home/away)",
    cause: "Slate game context families were not implemented in `angleFamiliesForLeg` (only pecking/matchup from angle-first).",
  },
  {
    family: "holdout abs_engine_* / opp_absence = 0",
    cause:
      "`pitInjuriesFast` in `lib/angle-discovery-analysis.ts` (prior L80–85) preferred `history/<date>/injuries.json` when `length>0` but those rows lack `teamName`; `teamOut` / `opponentAbsenceFamily` in `lib/angle-discovery-families.ts` L118–122 compared `inj.teamName===leg.team` so holdout never labeled. Discovery slates without history injuries used PIT snapshot (named teams) → skewed splits.",
  },
];

export function priceBandFamily(price: number): RequestedBaseFamily {
  if (price < 2) return "price_band_1p50_2";
  if (price < 3) return "price_band_2_3";
  if (price < 5) return "price_band_3_5";
  return "price_band_5_plus";
}

export function assertRequestedBaseFamiliesPresent(
  rowCounts: Map<string, { discovery: number; holdout: number }>
): void {
  const missingTotal: string[] = [];
  const missingDiscovery: string[] = [];
  const missingHoldout: string[] = [];
  for (const f of REQUESTED_BASE_FAMILIES) {
    const c = rowCounts.get(f);
    const d = c?.discovery ?? 0;
    const h = c?.holdout ?? 0;
    if (d + h < 1) missingTotal.push(f);
    if (d < 1) missingDiscovery.push(f);
    if (h < 1) missingHoldout.push(f);
  }
  if (missingTotal.length) {
    throw new Error(
      `angle discovery: requested base families with 0 legs: ${missingTotal.join(", ")}`
    );
  }
  if (missingDiscovery.length || missingHoldout.length) {
    throw new Error(
      `angle discovery: requested base families with 0 legs in a split — discovery: ${missingDiscovery.join(", ") || "ok"}; holdout: ${missingHoldout.join(", ") || "ok"}`
    );
  }
}