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
import { angleFirstOfficialEnabled } from "./angle-first-config.js";

export const PRICE_ONLY_TAG = "Price only";
export const PRICE_ONLY_ADMIN_NOTE = "Angle-first: Price only (not on official card)";

import type { PlayerMinutesForecast } from "./minutes-forecast.js";

export interface AngleFirstContext extends PeckingBuildContext {
  defense?: DefenseRatingsBundle;
  defendingTeamIdByPlayer?: Map<string, string>;
  positionByPlayer?: Map<string, string>;
  minutesForecasts?: Map<string, PlayerMinutesForecast>;
}

export function buildAngleFirstContext(input: {
  picks: PickLeg[];
  injuries?: InjuryEntry[];
  logsByPlayer?: Map<string, import("./types.js").PlayerGameLog[]>;
  defense?: DefenseRatingsBundle;
  playerMeta?: Map<string, { defendingTeamId?: string; position?: string }>;
  minutesForecasts?: Map<string, PlayerMinutesForecast>;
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
    minutesForecasts: input.minutesForecasts,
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
  ctx: AngleFirstContext,
  opts?: { mutateLeg?: boolean }
): { ok: boolean; angles: ReturnType<typeof buildLegAngles>; pecking: ReturnType<typeof peckingVerdictForLeg> } {
  const meta = metaForLeg(leg, ctx);
  const angles = buildLegAngles({ leg, ...meta, ctx });
  const pecking = peckingVerdictForLeg(leg, ctx, { leg, ...meta });
  if (opts?.mutateLeg) attachPeckingAdminNote(leg, pecking);
  const ok = !legOfficialAngleOnlyFailure(leg, angles, pecking.blocked);
  return { ok, angles, pecking };
}

export function qualifiesOfficialAngleLeg(leg: PickLeg, ctx: AngleFirstContext): boolean {
  return officialAngleGate(leg, ctx, { mutateLeg: false }).ok;
}

export type AngleLegClassification = {
  officialOk: boolean;
  priceOnly: boolean;
  angles: ReturnType<typeof buildLegAngles>;
  peckingBlocked: boolean;
  peckingLabel?: string;
};

/** Read-only classification for audit / history (no leg mutation). */
export function classifyLegAngleFirst(
  leg: PickLeg,
  ctx: AngleFirstContext
): AngleLegClassification {
  const gate = officialAngleGate(leg, ctx, { mutateLeg: false });
  const priceOnly = !gate.ok && legPriceOnlyTagEligible(leg);
  return {
    officialOk: gate.ok,
    priceOnly,
    angles: gate.angles,
    peckingBlocked: gate.pecking.blocked,
    peckingLabel: gate.pecking.label,
  };
}

function stripPriceOnlyUserTag(leg: PickLeg): void {
  leg.tags = leg.tags.filter((t) => t !== PRICE_ONLY_TAG);
}

function setPriceOnlyAdmin(leg: PickLeg, admin: boolean): void {
  const notes = (leg.adminNotes ?? []).filter((n) => n !== PRICE_ONLY_ADMIN_NOTE);
  if (admin) notes.push(PRICE_ONLY_ADMIN_NOTE);
  if (notes.length) leg.adminNotes = notes;
  else delete leg.adminNotes;
}

/** Classify every leg for admin; user tags / reason order only when ANGLE_FIRST_OFFICIAL. */
export function applyAngleFirstPickTags(picks: PickLeg[], ctx: AngleFirstContext): void {
  const publish = angleFirstOfficialEnabled();
  for (const leg of picks) {
    const { ok, angles } = officialAngleGate(leg, ctx, { mutateLeg: true as const });
    const priceOnly = !ok && legPriceOnlyTagEligible(leg);
    stripPriceOnlyUserTag(leg);
    setPriceOnlyAdmin(leg, priceOnly);
    if (publish) {
      if (priceOnly) leg.tags.push(PRICE_ONLY_TAG);
      if (ok) applyAngleFirstReasonOrder(leg, angles);
    }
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