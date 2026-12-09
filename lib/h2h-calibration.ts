import type { GradedProjectionLeg } from "./graded-leg.js";
import type { H2hPublishSnapshot } from "./h2h-leg.js";

export const H2H_CALIBRATION_MIN_LEGS = 30;

export type H2hCalibrationBucketId = "low" | "mid" | "high";

export type H2hCalibrationBucketRow = {
  bucket: H2hCalibrationBucketId;
  label: string;
  legs: number;
  avgModelP: number | null;
  actualHitRate: number | null;
  note?: string;
};

export function h2hHitRateBucket(hitRate: number): H2hCalibrationBucketId | null {
  if (hitRate < 0.34) return "low";
  if (hitRate > 0.66) return "high";
  return "mid";
}

export type H2hCalibrationLegInput = {
  probability: number;
  result: GradedProjectionLeg["result"];
  h2hSnapshot?: H2hPublishSnapshot;
};

export function aggregateH2hCalibrationBuckets(
  legs: H2hCalibrationLegInput[]
): H2hCalibrationBucketRow[] {
  const defs: { id: H2hCalibrationBucketId; label: string }[] = [
    { id: "low", label: "H2H hit <34% (n≥3)" },
    { id: "mid", label: "H2H hit 34–66% (n≥3)" },
    { id: "high", label: "H2H hit >66% (n≥3)" },
  ];
  const acc = new Map<
    H2hCalibrationBucketId,
    { legs: number; pSum: number; hits: number; decided: number }
  >();
  for (const d of defs) {
    acc.set(d.id, { legs: 0, pSum: 0, hits: 0, decided: 0 });
  }

  for (const leg of legs) {
    const snap = leg.h2hSnapshot;
    if (!snap || snap.nDisplay < 3) continue;
    const rate = snap.hits / Math.max(1, snap.nDisplay);
    const bucket = h2hHitRateBucket(rate);
    if (!bucket) continue;
    const row = acc.get(bucket)!;
    row.legs += 1;
    row.pSum += leg.probability;
    if (leg.result === "won") row.hits += 1;
    if (leg.result === "won" || leg.result === "lost") row.decided += 1;
  }

  return defs.map(({ id, label }) => {
    const row = acc.get(id)!;
    const note =
      row.legs < H2H_CALIBRATION_MIN_LEGS ? "not enough data" : null;
    return {
      bucket: id,
      label,
      legs: row.legs,
      avgModelP: note ? null : row.legs ? row.pSum / row.legs : null,
      actualHitRate: note ? null : row.decided ? row.hits / row.decided : null,
      ...(note ? { note } : {}),
    };
  });
}

export function formatH2hCalibrationTable(rows: H2hCalibrationBucketRow[]): string {
  const lines = [
    "| H2H bucket | legs | avg model p | actual hit rate |",
    "| --- | ---: | ---: | ---: |",
  ];
  for (const r of rows) {
    const avg =
      r.avgModelP != null ? `${(r.avgModelP * 100).toFixed(1)}%` : "not enough data";
    const hit =
      r.actualHitRate != null
        ? `${(r.actualHitRate * 100).toFixed(1)}%`
        : "not enough data";
    lines.push(`| ${r.label} | ${r.legs} | ${avg} | ${hit} |`);
  }
  return lines.join("\n");
}