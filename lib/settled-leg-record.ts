import type { PickLeg } from "./types.js";
import type { GradedProjectionLeg } from "./graded-leg.js";
import { legHasAngleForMarket } from "./leg-angle.js";
import { rungBucketForLeg, type RungBucket } from "./rung-bucket.js";

export type SettledLegAngleKey = "angle" | "plain";

export type SettledLegResultLabel = "hit" | "miss" | "void";

export type SettledLegRecord = {
  slateDate: string;
  legId: string;
  playerId: string;
  playerName: string;
  gameId: string;
  market: PickLeg["market"];
  line: number;
  /** Published probability at tip. */
  probability: number;
  modelProbability: number;
  rungBucket: RungBucket;
  angle: SettledLegAngleKey;
  result: SettledLegResultLabel;
  actualValue: number | null;
  bestPrice?: number;
  bestBookie?: string;
  recordedAt: string;
};

function resultLabel(r: GradedProjectionLeg["result"]): SettledLegResultLabel | null {
  if (r === "won") return "hit";
  if (r === "lost") return "miss";
  if (r === "void") return "void";
  return null;
}

export function settledLegAngleKey(leg: PickLeg): SettledLegAngleKey {
  if (leg.tags?.some((t) => /angle/i.test(t))) return "angle";
  if (legHasAngleForMarket(leg)) return "angle";
  return "plain";
}

export function settledLegRecordFromGraded(
  graded: GradedProjectionLeg,
  pick: PickLeg | undefined,
  recordedAt = new Date().toISOString(),
  opts?: { rungBucket?: RungBucket }
): SettledLegRecord | null {
  const label = resultLabel(graded.result);
  if (!label) return null;
  const leg = pick ?? ({
    id: graded.id,
    gameId: graded.gameId,
    team: "",
    opponent: "",
    playerId: graded.playerId,
    playerName: graded.playerName,
    headshotUrl: "",
    market: graded.market as PickLeg["market"],
    line: graded.line,
    probability: graded.probability,
    fairPrice: graded.fairPrice,
    takeAt: 1,
    tags: graded.tags ?? [],
    reasons: [],
  } satisfies PickLeg);

  return {
    slateDate: graded.slateDate,
    legId: graded.id,
    playerId: graded.playerId,
    playerName: graded.playerName,
    gameId: graded.gameId,
    market: leg.market,
    line: graded.line,
    probability: graded.probability,
    modelProbability: leg.modelProbability ?? graded.probability,
    rungBucket: opts?.rungBucket ?? rungBucketForLeg(leg),
    angle: settledLegAngleKey(leg),
    result: label,
    actualValue: graded.actualValue,
    ...(graded.bestPrice != null ? { bestPrice: graded.bestPrice } : {}),
    ...(graded.bestBookie ? { bestBookie: graded.bestBookie } : {}),
    recordedAt,
  };
}

export function settledLegDedupeKey(row: SettledLegRecord): string {
  return `${row.slateDate}|${row.legId}`;
}