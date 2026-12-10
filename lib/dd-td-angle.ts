import type { PickLeg, PlayerGameLog } from "./types.js";
import { coalescePts } from "./types.js";
import { absenceSamples, computeVolumeLifts, type VolumeLifts } from "./absence-angle-engine.js";
import { ABSENCE_ANGLE_THRESHOLDS as T } from "./absence-angle-config.js";

export const DD_ANGLE_TAG = "dd-angle";

function meanOf(games: PlayerGameLog[], stat: "minutes" | "pts" | "reb" | "ast"): number {
  if (!games.length) return 0;
  return (
    games.reduce(
      (sum, g) => sum + (stat === "minutes" ? g.minutes : stat === "pts" ? coalescePts(g.pts) : g[stat]),
      0
    ) / games.length
  );
}

/** Tag only when two of the stats a double-double needs both lift. */
export function milestoneDualLiftOk(
  lifts: VolumeLifts,
  means: { pts: number; reb: number; ast: number }
): boolean {
  const pts = lifts.pts > T.minPtsUsageLift || lifts.usage > T.minPtsUsageLift;
  const reb = lifts.reb > T.minRebLift;
  const ast = lifts.ast > T.minAstLift;
  const mins = lifts.min > T.minMinutesLift;
  if ((pts || mins) && reb && means.pts >= 8 && means.reb >= 6) return true;
  if (pts && ast && means.pts >= 8 && means.ast >= 5) return true;
  if (reb && ast && means.reb >= 6 && means.ast >= 5) return true;
  return false;
}

export function formatMilestoneAbsenceEvidence(input: {
  absentName: string;
  beneficiaryName: string;
  without: PlayerGameLog[];
  seasonPts: number;
  seasonReb: number;
}): string {
  const mins = meanOf(input.without, "minutes");
  const pts = meanOf(input.without, "pts");
  const reb = meanOf(input.without, "reb");
  const absent = input.absentName.split(" ").pop() ?? input.absentName;
  const ben = input.beneficiaryName.split(" ").pop() ?? input.beneficiaryName;
  const games =
    input.without.length === 1 ? "1 game" : `${input.without.length} games`;
  return `${absent} out → ${ben} ${mins.toFixed(0)} min, ${pts.toFixed(1)} pts and ${reb.toFixed(1)} reb in ${games} without him (season ${input.seasonPts.toFixed(1)} / ${input.seasonReb.toFixed(1)})`;
}

export const TD_ANGLE_TAG = "td-angle";

/** Triple-double needs a lift in pts, reb, and ast together. */
export function tripleComponentsLifted(lifts: VolumeLifts): boolean {
  const pts = lifts.pts > T.minPtsUsageLift || lifts.usage > T.minPtsUsageLift;
  const reb = lifts.reb > T.minRebLift;
  const ast = lifts.ast > T.minAstLift;
  return pts && reb && ast;
}

export function attachDoubleDoubleAngleTag(
  leg: PickLeg,
  input: {
    absentId: string;
    absentName: string;
    beneficiaryLogs: PlayerGameLog[];
    logsByPlayer: Map<string, PlayerGameLog[]>;
    projected: { pts: number; reb: number; ast: number };
    seasonPts: number;
    seasonReb: number;
  }
): boolean {
  if (leg.market !== "dd" && leg.market !== "td") return false;
  const lifts = computeVolumeLifts({
    beneficiaryLogs: input.beneficiaryLogs,
    absentId: input.absentId,
    logsByPlayer: input.logsByPlayer,
    playerId: leg.playerId,
  });
  if (!lifts) return false;
  if (leg.market === "td") {
    if (!tripleComponentsLifted(lifts)) return false;
  } else if (!milestoneDualLiftOk(lifts, input.projected)) {
    return false;
  }
  const samples = absenceSamples(input.beneficiaryLogs, input.absentId, input.logsByPlayer);
  const without = samples?.without ?? [];
  if (!without.length) return false;
  const angleTag = leg.market === "td" ? TD_ANGLE_TAG : DD_ANGLE_TAG;
  if (!leg.tags.includes(angleTag)) leg.tags.push(angleTag);
  if (!leg.tags.some((t) => t.startsWith("playbook:"))) {
    leg.tags.push(leg.market === "td" ? "playbook:R6" : "playbook:R2");
  }
  const evidence = formatMilestoneAbsenceEvidence({
    absentName: input.absentName,
    beneficiaryName: leg.playerName,
    without,
    seasonPts: input.seasonPts,
    seasonReb: input.seasonReb,
  });
  if (!leg.reasons.some((r) => r.text.includes(input.absentName))) {
    leg.reasons.unshift({ type: "angle", text: evidence });
  }
  leg.reasonLine = evidence;
  return true;
}
