import type { InjuryEntry, PickLeg, PlayerGameLog, SlateGame } from "./types.js";
import { playbookPlayFromLeg } from "./playbook/apply.js";
import type { PlaybookPlayId } from "./playbook/types.js";
import {
  absenceFreshnessFromLeg,
  type AbsenceFreshness,
} from "./playbook/new-absence.js";
import { weakAbsenceReasonForLeg } from "./weak-absence-reason.js";
import { buildLegAngles, angleScore } from "./leg-angle.js";
import { legBestMyBookieQuote } from "./my-bookies.js";
import { loadNarratives } from "./leg-rules/narratives.js";
import { edgeFairPrice } from "./leg-edge-fair.js";
import type { AngleFirstContext } from "./angle-first-official.js";

const RULE_BACKTEST_WEIGHT: Partial<Record<PlaybookPlayId, number>> = {
  R7: 18,
  R2: 16,
  R4: 12,
  R3: 10,
  R6: 8,
  R1: 6,
};

export type LegStrengthResult = {
  score: number;
  reasons: string[];
  freshness?: AbsenceFreshness;
  weakReason?: string;
};

function priceEdgeScore(leg: PickLeg, myPrice?: number): number {
  const price = myPrice ?? leg.bestPrice ?? 0;
  const fair = edgeFairPrice(leg);
  if (price <= 1 || fair <= 1) return 0;
  const edge = price / fair - 1;
  return Math.max(0, Math.min(15, edge * 40));
}

function narrativeBoost(leg: PickLeg, slateDate?: string, rootDir?: string): number {
  if (!slateDate) return 0;
  const file = loadNarratives(rootDir);
  const hit = file.entries.find(
    (e) =>
      e.playerName === leg.playerName &&
      e.slateDate === slateDate &&
      (!e.expires || e.expires >= slateDate)
  );
  return hit ? 4 : 0;
}

export function computeLegStrength(input: {
  leg: PickLeg;
  injuries?: InjuryEntry[];
  logsByPlayer?: Map<string, PlayerGameLog[]>;
  ctx?: AngleFirstContext;
  slate?: SlateGame[];
  slateDate?: string;
  rootDir?: string;
}): LegStrengthResult {
  const { leg } = input;
  const reasons: string[] = [];
  let score = 0;

  const play = playbookPlayFromLeg(leg);
  if (play) {
    score += RULE_BACKTEST_WEIGHT[play] ?? 8;
    reasons.push(`Playbook ${play} backtest weight`);
  }

  const freshness = absenceFreshnessFromLeg(leg.tags);
  if (freshness === "NEW") {
    score += 12;
    reasons.push("Fresh absence (1st–2nd game out)");
  } else if (freshness === "ESTABLISHED") {
    score += 4;
    reasons.push("Established absence — check line vs priced-in");
  }

  const quote = legBestMyBookieQuote(leg.bookiePrices, input.rootDir);
  const edgePts = priceEdgeScore(leg, quote?.price);
  if (edgePts >= 5) {
    score += edgePts;
    reasons.push(`Price vs fair at ${quote?.bookie ?? "my bookie"}`);
  }

  if (input.ctx) {
    const angles = buildLegAngles({
      leg,
      ctx: input.ctx,
      defendingTeamId: input.ctx.defendingTeamIdByPlayer?.get(leg.playerId),
      playerPosition: input.ctx.positionByPlayer?.get(leg.playerId),
    });
    const aScore = angleScore(angles);
    score += Math.min(12, aScore * 3);
    if (aScore >= 2) reasons.push("Multiple angle signals");
  }

  if (leg.recentTenVsLine?.filter((x) => x === "hit").length ?? 0 >= 6) {
    score += 6;
    reasons.push("L10 line support");
  }

  score += narrativeBoost(leg, input.slateDate, input.rootDir);

  if (input.injuries && input.logsByPlayer) {
    const weak = weakAbsenceReasonForLeg(leg, input.injuries, input.logsByPlayer);
    if (weak.weak) {
      score = Math.max(0, score - 25);
      return { score, reasons: reasons.slice(0, 2), freshness, weakReason: weak.reason };
    }
  }

  const trimmed = reasons.slice(0, 3);
  return { score: Math.round(Math.min(100, Math.max(0, score))), reasons: trimmed, freshness };
}

export function enrichLegStrengthOnPicks(input: {
  picks: PickLeg[];
  injuries?: InjuryEntry[];
  logsByPlayer?: Map<string, PlayerGameLog[]>;
  ctx?: AngleFirstContext;
  slateDate?: string;
  rootDir?: string;
}): void {
  const sorted = [...input.picks].sort((a, b) => {
    const sa = computeLegStrength({ ...input, leg: a }).score;
    const sb = computeLegStrength({ ...input, leg: b }).score;
    return sb - sa;
  });
  for (const leg of input.picks) {
    const r = computeLegStrength({ ...input, leg });
    leg.tags = leg.tags.filter((t) => t !== "strength:weak");
    if (r.weakReason) leg.tags.push("strength:weak");
    const ctx = leg.signals?.context ?? {};
    leg.signals = {
      ...leg.signals,
      context: {
        ...ctx,
        angleStrength: String(r.score),
        strengthReasons: r.reasons.join(" | "),
        ...(r.weakReason ? { weakReason: r.weakReason } : {}),
      },
    };
  }
  void sorted;
}