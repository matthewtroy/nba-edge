import type { InjuryEntry, PickLeg, PlayerGameLog, SlateGame } from "./types.js";
import { playbookPlayFromLeg } from "./playbook/apply.js";
import type { PlaybookPlayId } from "./playbook/types.js";
import {
  absenceFreshnessFromLeg,
  type AbsenceFreshness,
} from "./playbook/new-absence.js";
import { weakAbsenceReasonForLeg } from "./weak-absence-reason.js";
import { buildLegAngles, angleScore } from "./leg-angle.js";
import type { AngleFirstContext } from "./angle-first-official.js";
import { absenceAngleEngineEnabled } from "./absence-angle-config.js";
import {
  absenceStrengthForLeg,
  computeVolumeLifts,
  type VolumeLifts,
} from "./absence-angle-engine.js";
import { isOutOrDoubtful } from "./injury-match.js";

const RULE_BACKTEST_WEIGHT: Partial<Record<PlaybookPlayId, number>> = {
  R7: 18,
  R2: 16,
  R4: 12,
  R3: 10,
  R6: 8,
  R1: 6,
};

/** Max raw angle-only components before 0–100 scale (R7 + NEW absence + angle cap). */
export const LEG_STRENGTH_RAW_MAX = 18 + 12 + 12;

const WEAK_PENALTY_SCALED = 25;

const FRESHNESS_ENGINE_NUDGE: Record<AbsenceFreshness, number> = {
  NEW: 4,
  ESTABLISHED: -2,
};

function bestVolumeLiftsForLeg(input: {
  leg: PickLeg;
  injuries: InjuryEntry[];
  logsByPlayer: Map<string, PlayerGameLog[]>;
  slateDate?: string;
  rootDir?: string;
}): VolumeLifts | null {
  const beneficiaryLogs = input.logsByPlayer.get(input.leg.playerId) ?? [];
  const outs = input.injuries.filter(
    (i) =>
      isOutOrDoubtful(i.status) &&
      (i.teamName === input.leg.team || i.teamId === input.leg.team) &&
      i.playerId
  );
  let best: VolumeLifts | null = null;
  for (const inj of outs) {
    const lifts = computeVolumeLifts({
      beneficiaryLogs,
      absentId: inj.playerId!,
      logsByPlayer: input.logsByPlayer,
      rootDir: input.rootDir,
      slateDate: input.slateDate,
      playerId: input.leg.playerId,
    });
    if (!lifts) continue;
    if (!best || lifts.withoutN > best.withoutN) best = lifts;
  }
  return best;
}

export type LegStrengthResult = {
  score: number;
  reasons: string[];
  freshness?: AbsenceFreshness;
  weakReason?: string;
};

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
  let raw = 0;

  const play = playbookPlayFromLeg(leg);
  if (play && !absenceAngleEngineEnabled()) {
    raw += RULE_BACKTEST_WEIGHT[play] ?? 8;
  }

  const freshness = absenceFreshnessFromLeg(leg.tags);
  if (freshness === "NEW") {
    raw += 12;
    reasons.push("Teammate newly out — usage still shifting");
  } else if (freshness === "ESTABLISHED") {
    raw += 4;
    reasons.push("Absence is established — line may already reflect it");
  }

  let engineLegStrength: number | null = null;
  if (absenceAngleEngineEnabled() && input.injuries && input.logsByPlayer && play) {
    const lifts = bestVolumeLiftsForLeg({
      leg,
      injuries: input.injuries,
      logsByPlayer: input.logsByPlayer,
      slateDate: input.slateDate,
      rootDir: input.rootDir,
    });
    const eng = absenceStrengthForLeg(leg, lifts, play);
    if (eng > 0) engineLegStrength = eng;
    else raw += RULE_BACKTEST_WEIGHT[play] ?? 8;
  } else if (input.ctx) {
    const angles = buildLegAngles({
      leg,
      ctx: input.ctx,
      defendingTeamId: input.ctx.defendingTeamIdByPlayer?.get(leg.playerId),
      playerPosition: input.ctx.positionByPlayer?.get(leg.playerId),
    });
    const aScore = angleScore(angles);
    raw += Math.min(12, aScore * 3);
  } else if (play) {
    raw += RULE_BACKTEST_WEIGHT[play] ?? 8;
  }

  const tip = leg.reasonLine?.trim();
  if (tip && !/price only/i.test(tip)) {
    reasons.push(tip);
  } else if (leg.reasons?.length) {
    for (const r of leg.reasons) {
      const text =
        typeof r === "string" ? r : r && typeof r === "object" && "text" in r ? String(r.text) : "";
      if (text && !/price only|role risk:/i.test(text)) {
        reasons.push(text);
        break;
      }
    }
  }

  let weakReason: string | undefined;
  if (input.injuries && input.logsByPlayer) {
    const weak = weakAbsenceReasonForLeg(leg, input.injuries, input.logsByPlayer);
    if (weak.weak) {
      weakReason = weak.reason;
    }
  }

  let score: number;
  if (engineLegStrength != null) {
    score = engineLegStrength;
    if (freshness) {
      score = Math.min(100, Math.max(0, score + FRESHNESS_ENGINE_NUDGE[freshness]));
    }
  } else {
    score = Math.round((raw / LEG_STRENGTH_RAW_MAX) * 100);
  }

  if (weakReason) {
    score = Math.max(0, score - WEAK_PENALTY_SCALED);
    return { score, reasons: reasons.slice(0, 2), freshness, weakReason };
  }

  const trimmed = reasons.slice(0, 3);
  return { score: Math.min(100, Math.max(0, score)), reasons: trimmed, freshness };
}

export function enrichLegStrengthOnPicks(input: {
  picks: PickLeg[];
  injuries?: InjuryEntry[];
  logsByPlayer?: Map<string, PlayerGameLog[]>;
  ctx?: AngleFirstContext;
  slateDate?: string;
  rootDir?: string;
}): void {
  const engineStrengthCache = new Map<string, number>();
  const sorted = [...input.picks].sort((a, b) => {
    const sa = computeLegStrength({ ...input, leg: a }).score;
    const sb = computeLegStrength({ ...input, leg: b }).score;
    return sb - sa;
  });
  for (const leg of input.picks) {
    const play = playbookPlayFromLeg(leg);
    const cacheKey =
      absenceAngleEngineEnabled() && play
        ? `${leg.playerId}|${leg.market}|${play}`
        : null;
    let r = computeLegStrength({ ...input, leg });
    if (cacheKey != null) {
      const cached = engineStrengthCache.get(cacheKey);
      if (cached != null) {
        r = { ...r, score: cached };
      } else {
        engineStrengthCache.set(cacheKey, r.score);
      }
    }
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