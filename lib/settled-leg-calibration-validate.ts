import type { SettledLegRecord } from "./settled-leg-record.js";
import type { RungBucket } from "./rung-bucket.js";
import type { SettledLegCalibrationTableRow } from "./settled-leg-calibration.js";

const TOL_PP = 2;

export const SETTLED_CALIBRATION_REFERENCE = {
  allHitRate: 0.441,
  allMeanModelP: 0.439,
  plainGapPpByMarketDist0: {
    pts: -3.8,
    reb: 6.6,
    ast: 0.7,
    "3pm": 4.8,
  } as Record<string, number>,
  plainGapPpByRung: {
    "+2": -3.5,
    "+3+": -4.6,
  } as Partial<Record<RungBucket, number>>,
  injuryGapPpByRung: {
    "+1": -6.5,
    "+3+": -11,
  } as Partial<Record<RungBucket, number>>,
};

export type CalibrationValidateRow = {
  label: string;
  expected: number;
  actual: number;
  deltaPp: number;
  ok: boolean;
};

function gapPpFor(rows: SettledLegRecord[] | SettledLegCalibrationTableRow[]): number | null {
  if (!rows.length) return null;
  if ("avgPredicted" in rows[0]!) {
    const t = rows as SettledLegCalibrationTableRow[];
    const n = t.reduce((s, r) => s + r.n, 0);
    if (!n) return null;
    const pred = t.reduce((s, r) => s + r.avgPredicted * r.n, 0) / n;
    const act = t.reduce((s, r) => s + r.avgActual * r.n, 0) / n;
    return Math.round((act - pred) * 1000) / 10;
  }
  const legs = rows as SettledLegRecord[];
  const pred = legs.reduce((s, r) => s + r.modelProbability, 0) / legs.length;
  const hits = legs.filter((r) => r.result === "hit").length;
  const act = hits / legs.length;
  return Math.round((act - pred) * 1000) / 10;
}

function check(label: string, expected: number, actual: number | null): CalibrationValidateRow | null {
  if (actual == null) return null;
  const deltaPp = Math.round((actual - expected) * 10) / 10;
  return {
    label,
    expected,
    actual,
    deltaPp,
    ok: Math.abs(deltaPp) <= TOL_PP + 1e-6,
  };
}

export function validateSettledCalibrationAgainstReference(
  legs: SettledLegRecord[],
  table: SettledLegCalibrationTableRow[]
): { rows: CalibrationValidateRow[]; allOk: boolean } {
  const out: CalibrationValidateRow[] = [];
  const hits = legs.filter((l) => l.result === "hit").length;
  const meanP =
    legs.reduce((s, l) => s + (l.modelProbability ?? l.probability), 0) / Math.max(1, legs.length);
  const allHr = hits / Math.max(1, legs.length);
  const r = SETTLED_CALIBRATION_REFERENCE;
  const c1 = check("all hitRate", r.allHitRate * 100, allHr * 100);
  const c2 = check("all meanModelP", r.allMeanModelP * 100, meanP * 100);
  if (c1) out.push(c1);
  if (c2) out.push(c2);

  for (const [market, exp] of Object.entries(r.plainGapPpByMarketDist0)) {
    const row = table.find(
      (t) => t.market === market && t.rungBucket === "<=0" && t.angle === "plain" && t.n >= 20
    );
    const gap = row?.gapPp ?? null;
    const c = check(`plain <=0 ${market} gap`, exp, gap);
    if (c) out.push(c);
  }

  for (const [rung, exp] of Object.entries(r.plainGapPpByRung)) {
    const cells = table.filter(
      (t) => t.rungBucket === rung && t.angle === "plain" && t.n >= 20 && t.market !== "q1pts"
    );
    const gap = gapPpFor(cells);
    const c = check(`plain ${rung} avg gap`, exp, gap);
    if (c) out.push(c);
  }

  for (const [rung, exp] of Object.entries(r.injuryGapPpByRung)) {
    const cells = table.filter((t) => t.rungBucket === rung && t.angle === "angle" && t.n >= 15);
    const gap = gapPpFor(cells);
    const c = check(`injury ${rung} avg gap`, exp, gap);
    if (c) out.push(c);
  }

  return { rows: out, allOk: out.length > 0 && out.every((x) => x.ok) };
}

export function formatCalibrationValidateReport(rows: CalibrationValidateRow[]): string {
  const lines = [
    "| Check | Expected | Actual | Δ (pp) | OK |",
    "| --- | ---: | ---: | ---: | :---: |",
  ];
  for (const r of rows) {
    lines.push(
      `| ${r.label} | ${r.expected.toFixed(1)} | ${r.actual.toFixed(1)} | ${r.deltaPp >= 0 ? "+" : ""}${r.deltaPp.toFixed(1)} | ${r.ok ? "✓" : "✗"} |`
    );
  }
  return lines.join("\n");
}