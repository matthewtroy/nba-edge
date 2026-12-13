import fs from "fs";
import path from "path";
import type { Market } from "./types.js";
import type { RungBucket } from "./rung-bucket.js";
import type { SettledLegAngleKey, SettledLegRecord } from "./settled-leg-record.js";
import { fitPlattLogisticMle } from "./market-platt-calibration.js";

export const SETTLED_CELL_MIN_N = 150;
export const SETTLED_CALIBRATION_CAP_PP = 12;
export const SETTLED_CALIBRATION_MIN_LEGS = 5000;
export const SETTLED_CALIBRATION_MIN_SLATE_DATES = 7;
export const SETTLED_PARENT_MIN_SLATE_DATES = 5;
const SHRINK_DENOM = 800;

export type SettledLegCellId = {
  market: string;
  rungBucket: RungBucket;
  angle: SettledLegAngleKey;
};

export type SettledLegCellFit = SettledLegCellId & {
  n: number;
  intercept: number;
  slope: number;
  shrink: number;
  avgPredicted: number;
  avgActual: number;
  gapPp: number;
  source: "cell" | "parent";
};

export type SettledLegCalibrationTableRow = {
  market: string;
  rungBucket: RungBucket;
  angle: SettledLegAngleKey;
  n: number;
  avgPredicted: number;
  avgActual: number;
  gapPp: number;
  adjustPp: number;
  /** Alias for avgActual — settled hit rate in cell. */
  hitRate: number;
  /** Alias for avgPredicted — mean model p in cell. */
  meanModelP: number;
  /** Alias for adjustPp — capped calibration shift at cell mid. */
  adjustmentPp: number;
  source: "cell" | "parent";
};

export type CalibrationLatestFile = {
  fittedAt: string;
  legCount: number;
  slateDateCount?: number;
  /** When set, pricing must not apply cell calibration (insufficient pool). */
  disabledReason?: string;
  minCellN: number;
  capPp: number;
  cells: SettledLegCellFit[];
  table: SettledLegCalibrationTableRow[];
};

function logit(p: number): number {
  const clamped = Math.min(1 - 1e-6, Math.max(1e-6, p));
  return Math.log(clamped / (1 - clamped));
}

function sigmoid(z: number): number {
  if (z >= 0) {
    const ez = Math.exp(-z);
    return 1 / (1 + ez);
  }
  const ez = Math.exp(z);
  return ez / (1 + ez);
}

function labelHit(r: SettledLegRecord): 1 | 0 | null {
  if (r.result === "hit") return 1;
  if (r.result === "miss") return 0;
  return null;
}

function cellKey(c: SettledLegCellId): string {
  return `${c.market}|${c.rungBucket}|${c.angle}`;
}

const RUNG_BUCKETS: RungBucket[] = ["<=0", "+1", "+2", "+3+"];
const ANGLES: SettledLegAngleKey[] = ["angle", "plain"];
const CORE_MARKETS: Market[] = [
  "pts",
  "reb",
  "ast",
  "3pm",
  "q1pts",
  "q1reb",
  "q1ast",
];

type RawFit = {
  intercept: number;
  slope: number;
  n: number;
};

function fitRaw(rows: SettledLegRecord[]): RawFit | null {
  const usable = rows.filter((r) => {
    const y = labelHit(r);
    return y != null && r.modelProbability > 0 && r.modelProbability < 1;
  });
  if (usable.length < 8) return null;
  const xs = usable.map((r) => logit(r.modelProbability));
  const ys = usable.map((r) => labelHit(r)!);
  const mle = fitPlattLogisticMle(xs, ys);
  if (!mle) return null;
  return { intercept: mle.intercept, slope: mle.slope, n: usable.length };
}

export function distinctSettledSlateDates(legs: SettledLegRecord[]): number {
  return new Set(legs.map((l) => l.slateDate)).size;
}

function parentPoolEligible(rows: SettledLegRecord[]): boolean {
  return (
    rows.length >= SETTLED_CELL_MIN_N &&
    distinctSettledSlateDates(rows) >= SETTLED_PARENT_MIN_SLATE_DATES
  );
}

function rowsForCell(legs: SettledLegRecord[], id: SettledLegCellId): SettledLegRecord[] {
  return legs.filter(
    (r) =>
      r.market === id.market &&
      r.rungBucket === id.rungBucket &&
      r.angle === id.angle &&
      labelHit(r) != null
  );
}

function summarizeCell(rows: SettledLegRecord[]): {
  avgPredicted: number;
  avgActual: number;
  gapPp: number;
} {
  if (!rows.length) return { avgPredicted: 0, avgActual: 0, gapPp: 0 };
  const avgPredicted =
    rows.reduce((s, r) => s + r.modelProbability, 0) / rows.length;
  const hits = rows.filter((r) => r.result === "hit").length;
  const avgActual = hits / rows.length;
  return {
    avgPredicted,
    avgActual,
    gapPp: Math.round((avgActual - avgPredicted) * 1000) / 10,
  };
}

function parentCandidates(id: SettledLegCellId): SettledLegCellId[] {
  const out: SettledLegCellId[] = [];
  if (id.angle === "angle") {
    out.push({ market: id.market, rungBucket: id.rungBucket, angle: "plain" });
  }
  if (id.rungBucket !== "<=0") {
    out.push({ market: id.market, rungBucket: "<=0", angle: id.angle });
    if (id.angle === "angle") {
      out.push({ market: id.market, rungBucket: "<=0", angle: "plain" });
    }
  }
  return out;
}

function buildCellFit(
  legs: SettledLegRecord[],
  id: SettledLegCellId,
  resolved: Map<string, SettledLegCellFit>
): SettledLegCellFit | null {
  const direct = rowsForCell(legs, id);
  const summary = summarizeCell(direct);
  const raw = fitRaw(direct);

  if (raw && parentPoolEligible(direct)) {
    const shrink = direct.length / (direct.length + SHRINK_DENOM);
    return {
      ...id,
      n: direct.length,
      intercept: raw.intercept,
      slope: raw.slope,
      shrink,
      ...summary,
      source: "cell",
    };
  }

  for (const parentId of parentCandidates(id)) {
    const parentRows = rowsForCell(legs, parentId);
    if (!parentPoolEligible(parentRows)) continue;
    const pKey = cellKey(parentId);
    let parent = resolved.get(pKey);
    if (!parent) {
      parent = buildCellFit(legs, parentId, resolved) ?? undefined;
      if (parent) resolved.set(pKey, parent);
    }
    if (parent && parent.shrink > 0) {
      return {
        ...id,
        n: direct.length,
        intercept: parent.intercept,
        slope: parent.slope,
        shrink: parent.shrink * 0.85,
        ...summary,
        source: "parent",
      };
    }
  }

  const marketRows = legs.filter((r) => r.market === id.market && labelHit(r) != null);
  const mRaw = fitRaw(marketRows);
  if (!mRaw || !parentPoolEligible(marketRows)) return null;
  const shrink = (marketRows.length / (marketRows.length + SHRINK_DENOM)) * 0.65;
  return {
    ...id,
    n: direct.length,
    intercept: mRaw.intercept,
    slope: mRaw.slope,
    shrink,
    ...summary,
    source: "parent",
  };
}

function emptyCalibrationFile(
  usable: SettledLegRecord[],
  disabledReason: string
): CalibrationLatestFile {
  return {
    fittedAt: new Date().toISOString(),
    legCount: usable.length,
    slateDateCount: distinctSettledSlateDates(usable),
    disabledReason,
    minCellN: SETTLED_CELL_MIN_N,
    capPp: SETTLED_CALIBRATION_CAP_PP,
    cells: [],
    table: [],
  };
}

export function fitSettledLegCalibration(legs: SettledLegRecord[]): CalibrationLatestFile {
  const usable = legs.filter((r) => labelHit(r) != null);
  const slateDateCount = distinctSettledSlateDates(usable);
  if (
    usable.length < SETTLED_CALIBRATION_MIN_LEGS ||
    slateDateCount < SETTLED_CALIBRATION_MIN_SLATE_DATES
  ) {
    const reason = `calibration noop: need >=${SETTLED_CALIBRATION_MIN_LEGS} legs and >=${SETTLED_CALIBRATION_MIN_SLATE_DATES} slate dates (have ${usable.length} legs, ${slateDateCount} dates)`;
    console.warn(reason);
    return emptyCalibrationFile(usable, reason);
  }
  const resolved = new Map<string, SettledLegCellFit>();
  const cells: SettledLegCellFit[] = [];

  for (const market of CORE_MARKETS) {
    for (const rungBucket of RUNG_BUCKETS) {
      for (const angle of ANGLES) {
        const id = { market, rungBucket, angle };
        const fit = buildCellFit(usable, id, resolved);
        if (!fit) continue;
        resolved.set(cellKey(id), fit);
        cells.push(fit);
      }
    }
  }

  const table: SettledLegCalibrationTableRow[] = cells.map((c) => {
    const adjustPp = Math.round(calibrationDeltaPp(c, c.avgPredicted) * 10) / 10;
    return {
      market: c.market,
      rungBucket: c.rungBucket,
      angle: c.angle,
      n: c.n,
      avgPredicted: c.avgPredicted,
      avgActual: c.avgActual,
      gapPp: c.gapPp,
      adjustPp,
      hitRate: c.avgActual,
      meanModelP: c.avgPredicted,
      adjustmentPp: adjustPp,
      source: c.source,
    };
  });

  return {
    fittedAt: new Date().toISOString(),
    legCount: usable.length,
    slateDateCount,
    minCellN: SETTLED_CELL_MIN_N,
    capPp: SETTLED_CALIBRATION_CAP_PP,
    cells,
    table,
  };
}

export function calibrationDeltaPp(fit: SettledLegCellFit | null, p: number): number {
  if (!fit || fit.shrink <= 0 || p <= 0 || p >= 1) return 0;
  const x = logit(p);
  const zRaw = fit.intercept + fit.slope * x;
  const z = fit.shrink * zRaw + (1 - fit.shrink) * x;
  const out = sigmoid(z);
  const delta = (out - p) * 100;
  const cap = SETTLED_CALIBRATION_CAP_PP;
  return Math.max(-cap, Math.min(cap, delta));
}

export function applySettledLegCellCalibration(
  modelP: number,
  market: Market,
  rungBucket: RungBucket,
  angle: SettledLegAngleKey,
  file: CalibrationLatestFile | null | undefined
): number {
  if (file?.disabledReason || !file?.cells?.length || modelP <= 0 || modelP >= 1) return modelP;
  const tryIds: SettledLegCellId[] = [
    { market, rungBucket, angle },
    ...(angle === "angle"
      ? [{ market, rungBucket, angle: "plain" as const }]
      : []),
    ...(rungBucket !== "<=0"
      ? [{ market, rungBucket: "<=0" as const, angle }]
      : []),
    { market, rungBucket: "<=0", angle: "plain" },
  ];
  let fit: SettledLegCellFit | null = null;
  for (const id of tryIds) {
    fit = file.cells.find((c) => cellKey(c) === cellKey(id)) ?? null;
    if (fit) break;
  }
  const deltaPp = calibrationDeltaPp(fit, modelP);
  const out = modelP + deltaPp / 100;
  return Math.min(1 - 1e-6, Math.max(1e-6, Math.round(out * 1000) / 1000));
}

/** Scale injury stat boosts down when angle cells for this market are overrated (model > reality). */
export function injuryAngleBoostScale(
  market: Market,
  file: CalibrationLatestFile | null | undefined
): number {
  if (!file?.cells?.length) return 1;
  const rows = file.cells.filter((c) => c.market === market && c.angle === "angle" && c.n >= 30);
  if (!rows.length) return 1;
  const gap = rows.reduce((s, r) => s + r.gapPp, 0) / rows.length;
  if (gap >= 0) return 1;
  return Math.max(0.55, Math.min(1, 1 + gap / 40));
}

export function formatSettledCalibrationTable(rows: SettledLegCalibrationTableRow[]): string {
  const lines = [
    "| Market | Rung | Angle | n | Pred | Actual | Gap | Adj |",
    "| --- | --- | --- | ---: | ---: | ---: | ---: | ---: |",
  ];
  for (const r of rows) {
    if (r.n < 20) continue;
    lines.push(
      `| ${r.market} | ${r.rungBucket} | ${r.angle} | ${r.n} | ${(r.avgPredicted * 100).toFixed(1)}% | ${(r.avgActual * 100).toFixed(1)}% | ${r.gapPp >= 0 ? "+" : ""}${r.gapPp.toFixed(1)} | ${r.adjustPp >= 0 ? "+" : ""}${r.adjustPp.toFixed(1)} |`
    );
  }
  return lines.join("\n");
}

export function writeCalibrationLatestFile(
  dataRoot: string,
  file: CalibrationLatestFile
): string {
  const target = path.join(dataRoot, "public/data/calibration-latest.json");
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, `${JSON.stringify(file, null, 2)}\n`);
  return target;
}

export function readCalibrationLatestFile(dataRoot: string): CalibrationLatestFile | null {
  const target = path.join(dataRoot, "public/data/calibration-latest.json");
  if (!fs.existsSync(target)) return null;
  try {
    return JSON.parse(fs.readFileSync(target, "utf8")) as CalibrationLatestFile;
  } catch {
    return null;
  }
}