import type { LegRow } from "./angle-discovery-stats.js";
import { roiFromRows } from "./angle-discovery-stats.js";

export type FocusSliceRow = {
  label: string;
  discoveryLegs: number;
  holdoutLegs: number;
  discoveryRoi: number;
  holdoutRoi: number;
};

function priceBand(price: number): string {
  if (price < 2) return "$1.50–2";
  if (price < 3) return "$2–3";
  if (price < 5) return "$3–5";
  return "$5+";
}

function splitRow(
  rows: LegRow[],
  discoveryDates: Set<string>,
  pred: (r: LegRow) => boolean
): [LegRow[], LegRow[]] {
  const disc: LegRow[] = [];
  const hold: LegRow[] = [];
  for (const r of rows) {
    if (!pred(r)) continue;
    if (discoveryDates.has(r.date)) disc.push(r);
    else hold.push(r);
  }
  return [disc, hold];
}

function fmtSlice(label: string, disc: LegRow[], hold: LegRow[]): FocusSliceRow {
  return {
    label,
    discoveryLegs: disc.length,
    holdoutLegs: hold.length,
    discoveryRoi: roiFromRows(disc),
    holdoutRoi: roiFromRows(hold),
  };
}

export function focusFamilySections(
  legRows: LegRow[],
  families: string[],
  discoveryDates: Set<string>
): { family: string; slices: FocusSliceRow[]; perSlate: { date: string; split: string; legs: number; roi: number }[] }[] {
  const out: ReturnType<typeof focusFamilySections> = [];
  for (const family of families) {
    const rows = legRows.filter((r) => r.family === family);
    const bands = ["$1.50–2", "$2–3", "$3–5", "$5+"];
    const slices: FocusSliceRow[] = [
      fmtSlice("All rungs", ...splitRow(rows, discoveryDates, () => true)),
      fmtSlice("First rung only", ...splitRow(rows, discoveryDates, (r) => r.firstRung)),
      ...bands.map((b) =>
        fmtSlice(`Band ${b}`, ...splitRow(rows, discoveryDates, (r) => priceBand(r.price) === b))
      ),
      ...(["pts", "reb", "ast", "3pm"] as const).map((stat) =>
        fmtSlice(`stat ${stat}`, ...splitRow(rows, discoveryDates, (r) => r.market === stat))
      ),
      fmtSlice("Starter absent", ...splitRow(rows, discoveryDates, (r) => r.starterAbsent)),
      fmtSlice("No starter absent", ...splitRow(rows, discoveryDates, (r) => !r.starterAbsent)),
      fmtSlice("Absence NEW", ...splitRow(rows, discoveryDates, (r) => r.absencePhase === "new")),
      fmtSlice(
        "Absence ESTABLISHED",
        ...splitRow(rows, discoveryDates, (r) => r.absencePhase === "established")
      ),
    ];

    const byDate = new Map<string, LegRow[]>();
    for (const r of rows) {
      const arr = byDate.get(r.date) ?? [];
      arr.push(r);
      byDate.set(r.date, arr);
    }
    const perSlate = [...byDate.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([date, legs]) => ({
        date,
        split: discoveryDates.has(date) ? "discovery" : "holdout",
        legs: legs.length,
        roi: roiFromRows(legs),
      }));

    out.push({ family, slices, perSlate });
  }
  return out;
}

export function formatFocusMarkdown(
  sections: ReturnType<typeof focusFamilySections>
): string {
  const chunks: string[] = [];
  for (const s of sections) {
    chunks.push(`## Focus: \`${s.family}\``);
    chunks.push("");
    chunks.push("| Slice | Disc legs | Disc ROI | Hold legs | Hold ROI |");
    chunks.push("|-------|-----------|----------|-----------|----------|");
    for (const row of s.slices) {
      chunks.push(
        `| ${row.label} | ${row.discoveryLegs} | ${(row.discoveryRoi * 100).toFixed(1)}% | ${row.holdoutLegs} | ${(row.holdoutRoi * 100).toFixed(1)}% |`
      );
    }
    chunks.push("");
    chunks.push("**Per-slate ROI**");
    chunks.push("");
    chunks.push("| Slate | Split | Legs | ROI |");
    chunks.push("|-------|-------|------|-----|");
    for (const ps of s.perSlate) {
      chunks.push(`| ${ps.date} | ${ps.split} | ${ps.legs} | ${(ps.roi * 100).toFixed(1)}% |`);
    }
    chunks.push("");
  }
  return chunks.join("\n");
}