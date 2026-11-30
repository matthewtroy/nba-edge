import type { PlayerGameLog } from "./types.js";

/** Share of beneficiary's recent games where the absent player was active (≥1 min). */
export function absentAvailabilityShareForBeneficiary(
  absentLogs: PlayerGameLog[],
  beneficiaryLogs: PlayerGameLog[],
  window = 10
): number {
  const recent = beneficiaryLogs.filter((g) => g.minutes >= 1).slice(0, window);
  if (!recent.length) return 0;
  const absentByGame = new Map(absentLogs.map((g) => [g.gameId, g.minutes]));
  let withAbsent = 0;
  for (const g of recent) {
    const m = absentByGame.get(g.gameId) ?? 0;
    if (m >= 1) withAbsent += 1;
  }
  return withAbsent / recent.length;
}

/**
 * Absence is NEW (not baked-in) when the absent player was available in
 * fewer than `threshold` of the beneficiary's recent-window games.
 */
export function isNewAbsenceForBeneficiary(
  absentLogs: PlayerGameLog[],
  beneficiaryLogs: PlayerGameLog[],
  threshold = 0.6,
  window = 10
): boolean {
  const share = absentAvailabilityShareForBeneficiary(absentLogs, beneficiaryLogs, window);
  return share < threshold;
}