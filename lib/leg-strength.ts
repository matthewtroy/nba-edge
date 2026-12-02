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
import { absenceStrengthForLeg, computeVolumeLifts } from "./absence-angle-engine.js";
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

  if (input.ctx) {
    const angles = buildLegAngles({
      leg,
      ctx: input.ctx,
      defendingTeamId: input.ctx.defendingTeamIdByPlayer?.get(leg.playerId),
      playerPosition: input.ctx.positionByPlayer?.get(leg.playerId),
    });
    if (absenceAngleEngineEnabled() && input.injuries && input.logsByPlayer && play) {
      const teamOut = input.injuries.find(
        (i) =>
          isOutOrDoubtful(i.status) &&
          (i.teamName === leg.team || i.teamId === leg.team) &&
          i.playerId
      );
      const cause = teamOut?.playerId;
      const lifts =
        cause && input.logsByPlayer
          ? computeVolumeLifts({
              beneficiaryLogs: input.logsByPlayer.get(leg.playerId) ?? [],
              absentId: cause,
              logsByPlayer: input.logsByPlayer,
              rootDir: input.rootDir,
              slateDate: input.slateDate,
              playerId: leg.playerId,
            })
          : null;
      const eng = absenceStrengthForLeg(leg, lifts, play);
      raw += eng * 0.35;
    } else {
      const aScore = angleScore(angles);
      raw += Math.min(12, aScore * 3);
    }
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

  let score = Math.round((raw / LEG_STRENGTH_RAW_MAX) * 100);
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