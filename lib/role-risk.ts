import type { InjuryStatus, PlayerGameLog } from "./types.js";
import type { PerMinuteRates, ProjectedStats } from "./baseline.js";
import type { TeamContext } from "./injury-redistribution.js";
import type { PickLeg } from "./types.js";
import { reasonTexts, normalizeLegReasons } from "./leg-reason-types.js";
import { isInjuryRedistributionReason } from "./injury-reason.js";
import {
  applyReturningTeammateWithHistory,
  legHasNegativeReturnRisk,
  type PlayerReturnContext,
} from "./returning-teammate.js";

/** Teammate return probability (plays normal minutes) for Q/D/P. */
export function teammateReturnProbability(status: InjuryStatus): number | null {
  switch (status) {
    case "Questionable":
      return 0.5;
    case "Doubtful":
      return 0.25;
    case "Probable":
      return 0.75;
    default:
      return null;
  }
}

/** Share of last five team games the player logged minutes (0–1). */
export function sharePlayedLast5(logs: PlayerGameLog[]): number {
  const recent = logs.slice(0, 5);
  if (!recent.length) return 0;
  const played = recent.filter((g) => g.minutes >= 1).length;
  return played / recent.length;
}

/** Leg carries amber role-risk copy → block Main Play, Booster, Double Up. */
export function legHasNegativeRoleRisk(leg: PickLeg): boolean {
  const texts = reasonTexts(normalizeLegReasons(leg.reasons));
  if (texts.some((t) => legHasNegativeReturnRisk(t))) return true;
  if ((leg.roleMinutesDropPct ?? 0) >= 0.15 - 1e-9) return true;
  return texts.some((t) => /^role risk:/i.test(t));
}

/** Returning teammate with history (≥3 missed in L10, expected tonight). */
export function applyTeammateReturnRoleRisk(
  team: TeamContext,
  base: Map<string, ProjectedStats>,
  rates: Map<string, PerMinuteRates>,
  adjusted: Map<string, ProjectedStats>,
  reasons: Map<string, string[]>,
  returnContext?: Map<string, PlayerReturnContext>
): void {
  const ctx = returnContext ?? new Map<string, PlayerReturnContext>();
  applyReturningTeammateWithHistory(team, base, rates, adjusted, reasons, ctx);
}

/** Main Play / Double Up: no injury-redistribution split copy on legs. */
export function reasonsExcludingInjurySplits(reasons: string[]): string[] {
  return reasons.filter((r) => !isInjuryRedistributionReason(r));
}