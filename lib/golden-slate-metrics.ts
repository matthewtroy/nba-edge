import type { PickLeg, PlayerGameLog } from "./types.js";
import { isInjuryRedistributionReason } from "./injury-reason.js";
import { playbookPlayFromLeg } from "./playbook/apply.js";

/** Post-model picks with injury redistribution on pts/reb/ast (golden regression floor). */
export function countInjuryAngleLegs(picks: PickLeg[]): number {
  return picks.filter((l) => {
    const injuryReason = l.reasons.some(
      (r) => r.type === "injury" || isInjuryRedistributionReason(r.text)
    );
    if (!injuryReason) return false;
    return l.market === "pts" || l.market === "reb" || l.market === "ast";
  }).length;
}

export function countPlaybookR14Legs(picks: PickLeg[]): number {
  return picks.filter((p) => (p.tags ?? []).some((t) => /^playbook:R[1-4]$/.test(t))).length;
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