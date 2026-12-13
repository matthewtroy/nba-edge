import type { Market, PickLeg, PlayerGameLog } from "./types.js";
import { logsForModelRates } from "./baseline.js";
import { positionGroup, type PositionBucket } from "./minutes-position.js";

export interface CompetingLegsContext {
  picks?: PickLeg[];
  logsByPlayer?: Map<string, PlayerGameLog[]>;
  positionsByPlayer?: Map<string, string>;
}

const REB_SHARE_FLOOR = 0.15;
const AST_SHARE_FLOOR = 0.2;

function isReb(market: string): boolean {
  return market === "reb" || market === "q1reb";
}

function isAst(market: string): boolean {
  return market === "ast" || market === "q1ast";
}

function rebPer36(logs: PlayerGameLog[]): number {
  const played = logsForModelRates(logs);
  if (!played.length) return 0;
  let wSum = 0;
  let n = 0;
  for (const g of played.slice(0, 15)) {
    const mins = Math.max(g.minutes, 0.5);
    wSum += (g.reb / mins) * 36 * g.minutes;
    n += g.minutes;
  }
  return n > 0 ? wSum / n : 0;
}

function astSharePerMin(logs: PlayerGameLog[]): number {
  const played = logsForModelRates(logs);
  if (!played.length) return 0;
  let wSum = 0;
  let n = 0;
  for (const g of played.slice(0, 15)) {
    const mins = Math.max(g.minutes, 0.5);
    wSum += (g.ast / mins) * g.minutes;
    n += g.minutes;
  }
  return n > 0 ? wSum / n : 0;
}

function positionForLeg(
  leg: PickLeg,
  ctx: CompetingLegsContext | undefined
): string | undefined {
  return ctx?.positionsByPlayer?.get(leg.playerId);
}

export function isFrontcourtPosition(position: string | undefined): boolean {
  if (!position?.trim()) return false;
  const raw = position.toUpperCase().trim();
  if (raw === "C" || raw === "PF" || raw.includes("CENTER") || raw.includes("POWER")) {
    return true;
  }
  const bucket: PositionBucket = positionGroup(position);
  return bucket === "big";
}

function teamRebShare(leg: PickLeg, ctx: CompetingLegsContext | undefined): number | null {
  const logs = ctx?.logsByPlayer?.get(leg.playerId);
  const mine = logs?.length ? rebPer36(logs) : (leg.seasonAvg?.reb ?? 0) * 2;
  if (mine < 1e-6) return null;
  let total = 0;
  const pool =
    ctx?.picks?.filter((p) => p.gameId === leg.gameId && p.team === leg.team) ?? [];
  const seen = new Set<string>();
  const ids = pool.length ? pool.map((p) => p.playerId) : [leg.playerId];
  for (const id of ids) {
    if (seen.has(id)) continue;
    seen.add(id);
    const l = pool.find((p) => p.playerId === id);
    const llogs = ctx?.logsByPlayer?.get(id);
    const rate = llogs?.length
      ? rebPer36(llogs)
      : (l?.seasonAvg?.reb ?? 0) * 2;
    total += rate;
  }
  if (total < 1e-6) return null;
  return mine / total;
}

function teamAstShare(leg: PickLeg, ctx: CompetingLegsContext | undefined): number | null {
  const logs = ctx?.logsByPlayer?.get(leg.playerId);
  const mine = logs?.length ? astSharePerMin(logs) : (leg.seasonAvg?.ast ?? 0) / 30;
  if (mine < 1e-9) return null;
  let total = 0;
  const pool =
    ctx?.picks?.filter((p) => p.gameId === leg.gameId && p.team === leg.team) ?? [];
  const seen = new Set<string>();
  const ids = pool.length ? pool.map((p) => p.playerId) : [leg.playerId];
  for (const id of ids) {
    if (seen.has(id)) continue;
    seen.add(id);
    const l = pool.find((p) => p.playerId === id);
    const llogs = ctx?.logsByPlayer?.get(id);
    const rate = llogs?.length
      ? astSharePerMin(llogs)
      : (l?.seasonAvg?.ast ?? 0) / 30;
    total += rate;
  }
  if (total < 1e-9) return null;
  return mine / total;
}

/** Two teammate REB legs compete for boards (frontcourt or high reb share). */
export function teammateRebLegsCompete(
  a: PickLeg,
  b: PickLeg,
  ctx?: CompetingLegsContext
): boolean {
  if (a.gameId !== b.gameId || a.team !== b.team) return false;
  if (a.playerId === b.playerId) return false;
  if (!isReb(a.market) || !isReb(b.market)) return false;

  const posA = positionForLeg(a, ctx);
  const posB = positionForLeg(b, ctx);
  const frontA = isFrontcourtPosition(posA);
  const frontB = isFrontcourtPosition(posB);
  if (frontA && frontB) return true;

  const shareA = teamRebShare(a, ctx);
  const shareB = teamRebShare(b, ctx);
  if (
    shareA != null &&
    shareB != null &&
    shareA >= REB_SHARE_FLOOR &&
    shareB >= REB_SHARE_FLOOR
  ) {
    return true;
  }

  if (!posA && !posB && (a.seasonAvg?.reb ?? 0) >= 6 && (b.seasonAvg?.reb ?? 0) >= 6) {
    return true;
  }

  if (a.line >= 10 && b.line >= 10) return true;

  return false;
}

/** Two teammate AST legs when both primary creators (high assist share). */
export function teammateAstLegsCompete(
  a: PickLeg,
  b: PickLeg,
  ctx?: CompetingLegsContext
): boolean {
  if (a.gameId !== b.gameId || a.team !== b.team) return false;
  if (a.playerId === b.playerId) return false;
  if (!isAst(a.market) || !isAst(b.market)) return false;

  const shareA = teamAstShare(a, ctx);
  const shareB = teamAstShare(b, ctx);
  if (
    shareA != null &&
    shareB != null &&
    shareA >= AST_SHARE_FLOOR &&
    shareB >= AST_SHARE_FLOOR
  ) {
    return true;
  }

  if ((a.seasonAvg?.ast ?? 0) >= 5 && (b.seasonAvg?.ast ?? 0) >= 5) {
    return true;
  }

  return false;
}

export function teammateStatLegsCompete(
  a: PickLeg,
  b: PickLeg,
  ctx?: CompetingLegsContext
): boolean {
  return (
    teammateRebLegsCompete(a, b, ctx) || teammateAstLegsCompete(a, b, ctx)
  );
}