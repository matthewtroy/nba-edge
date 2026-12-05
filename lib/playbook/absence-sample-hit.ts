import { absenceSamples } from "../absence-angle-engine.js";
import { isOutOrDoubtful } from "../injury-match.js";
import type { InjuryEntry, PickLeg, PlayerGameLog } from "../types.js";

const MIN_ABSENCE_SAMPLE_HIT = 0.6;

function statAtLine(g: PlayerGameLog, market: PickLeg["market"], line: number): number {
  if (market === "3pm") return g.threes ?? 0;
  if (market === "pts") return g.pts ?? 0;
  if (market === "reb") return g.reb ?? 0;
  if (market === "ast") return g.ast ?? 0;
  return 0;
}

/** Hit rate on games without the triggering absence (same stat + line). */
export function absenceSampleHitRateAtLine(input: {
  leg: PickLeg;
  injuries: InjuryEntry[];
  logsByPlayer: Map<string, PlayerGameLog[]>;
}): number | null {
  const logs = input.logsByPlayer.get(input.leg.playerId) ?? [];
  if (!logs.length) return null;
  const outs = input.injuries.filter(
    (i) =>
      isOutOrDoubtful(i.status) &&
      i.playerId &&
      (i.teamName === input.leg.team || i.teamId === input.leg.team)
  );
  let bestRate: number | null = null;
  for (const inj of outs) {
    const samples = absenceSamples(logs, inj.playerId!, input.logsByPlayer);
    if (!samples?.without.length) continue;
    const hits = samples.without.filter(
      (g) => statAtLine(g, input.leg.market, input.leg.line) >= input.leg.line
    ).length;
    const rate = hits / samples.without.length;
    bestRate = bestRate == null ? rate : Math.max(bestRate, rate);
  }
  return bestRate;
}

export function meetsAbsenceSampleHitRate(rate: number | null): boolean {
  return rate != null && rate + 1e-9 >= MIN_ABSENCE_SAMPLE_HIT;
}

/** Playbook threes rungs on Main/DU/Booster stop at 4+ (not 5+). */
export function playbookCoreMarketLineOk(leg: PickLeg): boolean {
  if (leg.market === "3pm" && leg.line >= 5) return false;
  return true;
}