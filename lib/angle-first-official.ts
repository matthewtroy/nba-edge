import type { InjuryEntry, PickLeg } from "./types.js";
import type { DefenseRatingsBundle } from "./defense-ratings.js";
import { classifyLegTier, TIER_RANK } from "./leg-tier.js";
import {
  applyAngleFirstReasonOrder,
  buildLegAngles,
  legOfficialAngleOnlyFailure,
  legPriceOnlyTagEligible,
  angleScore,
} from "./leg-angle.js";
import {
  type PeckingBuildContext,
  attachPeckingAdminNote,
  peckingVerdictForLeg,
} from "./pecking-order.js";

export const PRICE_ONLY_TAG = "Price only";

export interface AngleFirstContext extends PeckingBuildContext {
  defense?: DefenseRatingsBundle;
  defendingTeamIdByPlayer?: Map<string, string>;
  positionByPlayer?: Map<string, string>;
}

export function buildAngleFirstContext(input: {
  picks: PickLeg[];
  injuries?: InjuryEntry[];
  logsByPlayer?: Map<string, import("./types.js").PlayerGameLog[]>;
  defense?: DefenseRatingsBundle;
  playerMeta?: Map<string, { defendingTeamId?: string; position?: string }>;
}): AngleFirstContext {
  const defendingTeamIdByPlayer = new Map<string, string>();
  const positionByPlayer = new Map<string, string>();
  for (const p of input.picks) {
    const meta = input.playerMeta?.get(p.playerId);
    if (meta?.defendingTeamId) defendingTeamIdByPlayer.set(p.playerId, meta.defendingTeamId);
    if (meta?.position) positionByPlayer.set(p.playerId, meta.position);
  }
  return {
    picks: input.picks,
    injuries: input.injuries,
    logsByPlayer: input.logsByPlayer,
    defense: input.defense,
    defendingTeamIdByPlayer,
    positionByPlayer,
  };
}

function metaForLeg(leg: PickLeg, ctx: AngleFirstContext) {
  return {
    defense: ctx.defense,
    defendingTeamId: ctx.defendingTeamIdByPlayer?.get(leg.playerId),
    playerPosition: ctx.positionByPlayer?.get(leg.playerId),
  };
}

export function officialAngleGate(
  leg: PickLeg,
  ctx: AngleFirstContext
): { ok: boolean; angles: ReturnType<typeof buildLegAngles>; pecking: ReturnType<typeof peckingVerdictForLeg> } {
  const meta = metaForLeg(leg, ctx);
  const angles = buildLegAngles({ leg, ...meta });
  const pecking = peckingVerdictForLeg(leg, ctx, { leg, ...meta });
  attachPeckingAdminNote(leg, pecking);
  const ok = !legOfficialAngleOnlyFailure(leg, angles, pecking.blocked);
  return { ok, angles, pecking };
}

export function qualifiesOfficialAngleLeg(leg: PickLeg, ctx: AngleFirstContext): boolean {
  return officialAngleGate(leg, ctx).ok;
}

export function applyAngleFirstPickTags(picks: PickLeg[], ctx: AngleFirstContext): void {
  for (const leg of picks) {
    const { ok, angles, pecking } = officialAngleGate(leg, ctx);
    const tags = leg.tags.filter((t) => t !== PRICE_ONLY_TAG);
    if (!ok && legPriceOnlyTagEligible(leg)) {
      tags.push(PRICE_ONLY_TAG);
    }
    leg.tags = tags;
    if (ok) applyAngleFirstReasonOrder(leg, angles);
    void pecking;
  }
}

let activeAngleFirstContext: AngleFirstContext | undefined;

export function setAngleFirstContext(ctx: AngleFirstContext | undefined): void {
  activeAngleFirstContext = ctx;
}

export function getAngleFirstContext(): AngleFirstContext | undefined {
  return activeAngleFirstContext;
}

export function sortLegsAngleFirst(
  a: PickLeg,
  b: PickLeg,
  ctx: AngleFirstContext
): number {
  const metaA = metaForLeg(a, ctx);
  const metaB = metaForLeg(b, ctx);
  const scoreA = angleScore(buildLegAngles({ leg: a, ...metaA }));
  const scoreB = angleScore(buildLegAngles({ leg: b, ...metaB }));
  if (scoreB !== scoreA) return scoreB - scoreA;
  const tierA = classifyLegTier(a, a.bestBookie);
  const tierB = classifyLegTier(b, b.bestBookie);
  if (TIER_RANK[tierB] !== TIER_RANK[tierA]) return TIER_RANK[tierB] - TIER_RANK[tierA];
  if (b.probability !== a.probability) return b.probability - a.probability;
  const edgeA = (a.bestPrice ?? 0) - a.takeAt;
  const edgeB = (b.bestPrice ?? 0) - b.takeAt;
  return edgeB - edgeA;
}