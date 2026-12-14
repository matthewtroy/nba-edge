import type { PickLeg, PlayerGameLog } from "./types.js";
import { legHasQualifyingAbsenceAngle } from "./leg-reason-quality.js";
import { playbookPlayFromLeg } from "./playbook/apply.js";

const ANGLE_MARKETS = new Set<PickLeg["market"]>(["pts", "reb", "ast"]);
const R14 = /^playbook:R[1-4]$/;

/** Regression floors: unique gated player+market (2026-12-11 fixture ~96 / ~69). */
export const GOLDEN_INJURY_ANGLE_PLAYER_MARKET_FLOOR = 75;
export const GOLDEN_PLAYBOOK_R14_PLAYER_MARKET_FLOOR = 55;

function isAngleMarket(market: PickLeg["market"]): boolean {
  return ANGLE_MARKETS.has(market);
}

function uniquePlayerMarketKeys(
  picks: PickLeg[],
  pred: (leg: PickLeg) => boolean
): number {
  const seen = new Set<string>();
  for (const leg of picks) {
    if (!pred(leg)) continue;
    seen.add(`${leg.playerId}|${leg.market}`);
  }
  return seen.size;
}

/** Unique pts/reb/ast player-markets with a gated absence angle (golden regression floor). */
export function countInjuryAngleLegs(picks: PickLeg[]): number {
  return uniquePlayerMarketKeys(
    picks,
    (l) => isAngleMarket(l.market) && legHasQualifyingAbsenceAngle(l)
  );
}

/** Priced rungs (pts/reb/ast) that carry a gated absence angle. */
export function countInjuryAngleRungs(picks: PickLeg[]): number {
  return picks.filter(
    (l) => isAngleMarket(l.market) && legHasQualifyingAbsenceAngle(l)
  ).length;
}

/** Unique player-markets with playbook R1–R4 and a gated absence angle. */
export function countPlaybookR14Legs(picks: PickLeg[]): number {
  return uniquePlayerMarketKeys(
    picks,
    (l) =>
      (l.tags ?? []).some((t) => R14.test(t)) && legHasQualifyingAbsenceAngle(l)
  );
}

/** Priced rungs tagged playbook R1–R4 with a gated absence angle. */
export function countPlaybookR14Rungs(picks: PickLeg[]): number {
  return picks.filter(
    (p) =>
      (p.tags ?? []).some((t) => R14.test(t)) && legHasQualifyingAbsenceAngle(p)
  ).length;
}

/** Unique suspect pts/reb/ast rows appearing in any slate leg's last-10 sample. */
export function countGameLogSuspectRowsInSlateL10(input: {
  picks: PickLeg[];
  logsByPlayer: Map<string, PlayerGameLog[]>;
  slateGameIds: Set<string>;
}): number {
  const seen = new Set<string>();
  let rows = 0;
  for (const leg of input.picks) {
    if (!input.slateGameIds.has(leg.gameId)) continue;
    const logs = input.logsByPlayer.get(leg.playerId) ?? [];
    const l10 = [...logs].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 10);
    for (const g of l10) {
      if (!g.suspectStats?.length) continue;
      for (const stat of g.suspectStats) {
        if (stat !== "pts") continue;
        const key = `${leg.playerId}|${g.gameId}|${stat}`;
        if (seen.has(key)) continue;
        seen.add(key);
        rows += 1;
      }
    }
  }
  return rows;
}

export function legHasPlaybookTag(leg: PickLeg): boolean {
  return Boolean(playbookPlayFromLeg(leg));
}