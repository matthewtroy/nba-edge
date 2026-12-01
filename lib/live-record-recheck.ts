import fs from "fs";
import path from "path";
import type { PickLeg } from "./types.js";
import type { OfficialCardFile } from "./official-card-time.js";
import type { ResultsJson } from "./results-types.js";
import type { OfficialBetRow } from "./official-bet-settle.js";
import type { ValueLegRow } from "./value-leg-track.js";
import {
  combinedExactLineAtBookie,
  bestExactLineAuPriceExBet365,
  legExactLinePriceAtBookie,
} from "./best-line-bookie.js";
import { profitUnitsForBet } from "./official-bet-settle.js";
import { pickLegFromSnapshot } from "./official-leg-snapshot.js";

export type LiveRecordPriceDiffRow = {
  id: string;
  slateDate: string;
  kind: "official" | "valueSingle";
  betType?: string;
  playerName?: string;
  market?: string;
  line?: number;
  recordedPrice: number | null;
  exactLinePrice: number | null;
  priceDiff: number | null;
  recordedProfit: number | null;
  exactLineProfit: number | null;
  profitDiff: number | null;
  bookie?: string;
};

export type LiveRecordRecheckByType = {
  bets: number;
  recordedProfit: number;
  exactLineProfit: number;
  profitDiff: number;
};

export type LiveRecordRecheckFile = {
  writtenAt: string;
  resultsUpdatedAt: string;
  recorded: {
    officialTotal: number;
    valueSinglesTotal: number;
    combinedTotal: number;
  };
  exactLine: {
    officialTotal: number;
    valueSinglesTotal: number;
    combinedTotal: number;
  };
  profitDiffTotal: number;
  byBetType: Record<string, LiveRecordRecheckByType>;
  valueSingles: LiveRecordRecheckByType;
  topPriceDiffs: LiveRecordPriceDiffRow[];
  adminNote?: string;
};

function roundU(n: number): number {
  return Math.round(n * 100) / 100;
}

function officialBetExactCombined(
  bet: OfficialBetRow,
  card: OfficialCardFile,
  picksById: Map<string, PickLeg>
): { price: number | null; bookie: string | undefined } {
  const multi = card.multis.find((m) => m.type === bet.betType && m.legs.join(",") === bet.legIds.join(","));
  const match =
    multi ??
    card.multis.find(
      (m) =>
        m.type === bet.betType &&
        m.legs.length === bet.legIds.length &&
        m.legs.every((id, i) => id === bet.legIds[i])
    );
  if (!match) return { price: null, bookie: bet.bookie };
  const bookie = match.bestBookie ?? bet.bookie ?? card.bookie;
  if (!bookie) return { price: null, bookie: undefined };
  const legs = match.legs
    .map((id) => {
      const snap = card.legSnapshots?.[id];
      const pick = picksById.get(id);
      if (pick) return pick;
      if (snap) return pickLegFromSnapshot(snap);
      return null;
    })
    .filter((l): l is PickLeg => l != null);
  const exact = combinedExactLineAtBookie(legs, bookie);
  return { price: exact ?? null, bookie };
}

function valueSingleExact(row: ValueLegRow, picksById: Map<string, PickLeg>): number | null {
  const leg = picksById.get(row.id);
  if (!leg) return null;
  return bestExactLineAuPriceExBet365(leg)?.price ?? null;
}

export function buildLiveRecordRecheck(
  dataRoot: string,
  results: ResultsJson
): LiveRecordRecheckFile {
  const priceDiffs: LiveRecordPriceDiffRow[] = [];
  const byType: Record<string, LiveRecordRecheckByType> = {};
  let officialRecorded = 0;
  let officialExact = 0;
  let singlesRecorded = 0;
  let singlesExact = 0;

  const ensureType = (t: string): LiveRecordRecheckByType => {
    if (!byType[t]) {
      byType[t] = { bets: 0, recordedProfit: 0, exactLineProfit: 0, profitDiff: 0 };
    }
    return byType[t];
  };

  for (const bet of results.official.bets) {
    if (bet.result === "pending" || bet.profitUnits == null) continue;
    const slateDir = path.join(dataRoot, bet.slateDate);
    const cardPath = path.join(slateDir, "official-card.json");
    const picksPath = path.join(slateDir, "picks.json");
    if (!fs.existsSync(cardPath) || !fs.existsSync(picksPath)) continue;
    const card = JSON.parse(fs.readFileSync(cardPath, "utf8")) as OfficialCardFile;
    const picks = JSON.parse(fs.readFileSync(picksPath, "utf8")) as PickLeg[];
    const picksById = new Map(picks.map((p) => [p.id, p]));
    const recordedPrice = bet.publishedCombinedPrice ?? null;
    const { price: exactPrice, bookie } = officialBetExactCombined(bet, card, picksById);
    const stake = bet.stakeUnits;
    const exactProfit =
      exactPrice != null && exactPrice > 1
        ? profitUnitsForBet(bet.result, stake, exactPrice)
        : bet.result === "lost"
          ? -stake
          : bet.result === "void"
            ? 0
            : null;
    const recordedProfit = bet.profitUnits;
    const profitDiff =
      exactProfit != null && recordedProfit != null ? exactProfit - recordedProfit : null;
    officialRecorded += recordedProfit ?? 0;
    if (exactProfit != null) officialExact += exactProfit;
    const bucket = ensureType(bet.betType);
    bucket.bets += 1;
    bucket.recordedProfit += recordedProfit ?? 0;
    bucket.exactLineProfit += exactProfit ?? 0;
    bucket.profitDiff += profitDiff ?? 0;
    priceDiffs.push({
      id: `${bet.slateDate}|${bet.betType}|${bet.legIds.join(",")}`,
      slateDate: bet.slateDate,
      kind: "official",
      betType: bet.betType,
      recordedPrice,
      exactLinePrice: exactPrice,
      priceDiff:
        recordedPrice != null && exactPrice != null ? roundU(exactPrice - recordedPrice) : null,
      recordedProfit,
      exactLineProfit: exactProfit,
      profitDiff: profitDiff != null ? roundU(profitDiff) : null,
      bookie,
    });
  }

  for (const row of results.valueLegs.legs) {
    if (row.result === "pending" || row.result === "void") continue;
    const picksPath = path.join(dataRoot, row.slateDate, "picks.json");
    if (!fs.existsSync(picksPath)) continue;
    const picks = JSON.parse(fs.readFileSync(picksPath, "utf8")) as PickLeg[];
    const picksById = new Map(picks.map((p) => [p.id, p]));
    const exactPrice = valueSingleExact(row, picksById);
    const stake = row.stakeUnits ?? 1;
    const recordedProfit =
      row.result === "won"
        ? stake * (row.price - 1)
        : row.result === "lost"
          ? -stake
          : 0;
    const exactProfit =
      exactPrice != null && exactPrice > 1
        ? row.result === "won"
          ? stake * (exactPrice - 1)
          : row.result === "lost"
            ? -stake
            : 0
        : recordedProfit;
    const profitDiff = exactProfit - recordedProfit;
    singlesRecorded += recordedProfit;
    singlesExact += exactProfit;
    priceDiffs.push({
      id: row.id,
      slateDate: row.slateDate,
      kind: "valueSingle",
      playerName: row.playerName,
      market: row.market,
      line: row.line,
      recordedPrice: row.price,
      exactLinePrice: exactPrice,
      priceDiff:
        exactPrice != null ? roundU(exactPrice - row.price) : null,
      recordedProfit: roundU(recordedProfit),
      exactLineProfit: roundU(exactProfit),
      profitDiff: roundU(profitDiff),
      bookie: row.bookie,
    });
  }

  priceDiffs.sort((a, b) => Math.abs(b.priceDiff ?? 0) - Math.abs(a.priceDiff ?? 0));

  const valueSingles: LiveRecordRecheckByType = {
    bets: results.valueLegs.legs.filter((r) => r.result !== "pending" && r.result !== "void").length,
    recordedProfit: roundU(singlesRecorded),
    exactLineProfit: roundU(singlesExact),
    profitDiff: roundU(singlesExact - singlesRecorded),
  };

  for (const k of Object.keys(byType)) {
    const b = byType[k]!;
    b.recordedProfit = roundU(b.recordedProfit);
    b.exactLineProfit = roundU(b.exactLineProfit);
    b.profitDiff = roundU(b.profitDiff);
  }

  const profitDiffTotal = roundU(officialExact + singlesExact - (officialRecorded + singlesRecorded));
  const adminNote =
    Math.abs(profitDiffTotal) > 5
      ? `Exact-line P&L differs from recorded by ${profitDiffTotal >= 0 ? "+" : ""}${profitDiffTotal.toFixed(1)}u (mixed-rung / snapshot prices).`
      : undefined;

  return {
    writtenAt: new Date().toISOString(),
    resultsUpdatedAt: results.updatedAt,
    recorded: {
      officialTotal: roundU(officialRecorded),
      valueSinglesTotal: roundU(singlesRecorded),
      combinedTotal: roundU(officialRecorded + singlesRecorded),
    },
    exactLine: {
      officialTotal: roundU(officialExact),
      valueSinglesTotal: roundU(singlesExact),
      combinedTotal: roundU(officialExact + singlesExact),
    },
    profitDiffTotal,
    byBetType: byType,
    valueSingles,
    topPriceDiffs: priceDiffs.slice(0, 20),
    ...(adminNote ? { adminNote } : {}),
  };
}

export function liveRecordRecheckMarkdown(report: LiveRecordRecheckFile): string {
  const lines = [
    "# Live record exact-line recheck",
    "",
    `Written: ${report.writtenAt}`,
    `Results snapshot: ${report.resultsUpdatedAt}`,
    "",
    "## Headline P&L",
    "",
    `| | Recorded | Exact-line | Δ |`,
    `| --- | ---: | ---: | ---: |`,
    `| Official bets | ${report.recorded.officialTotal.toFixed(2)}u | ${report.exactLine.officialTotal.toFixed(2)}u | ${(report.exactLine.officialTotal - report.recorded.officialTotal).toFixed(2)}u |`,
    `| Value singles | ${report.recorded.valueSinglesTotal.toFixed(2)}u | ${report.exactLine.valueSinglesTotal.toFixed(2)}u | ${(report.exactLine.valueSinglesTotal - report.recorded.valueSinglesTotal).toFixed(2)}u |`,
    `| **Combined** | **${report.recorded.combinedTotal.toFixed(2)}u** | **${report.exactLine.combinedTotal.toFixed(2)}u** | **${report.profitDiffTotal.toFixed(2)}u** |`,
    "",
  ];
  if (report.adminNote) {
    lines.push(`> ${report.adminNote}`, "");
  }
  lines.push("## By bet type", "");
  for (const [t, row] of Object.entries(report.byBetType).sort((a, b) => a[0].localeCompare(b[0]))) {
    lines.push(
      `- **${t}**: ${row.bets} bets · recorded ${row.recordedProfit.toFixed(2)}u · exact-line ${row.exactLineProfit.toFixed(2)}u · Δ ${row.profitDiff.toFixed(2)}u`
    );
  }
  lines.push(
    "",
    `**Value singles**: ${report.valueSingles.bets} legs · Δ ${report.valueSingles.profitDiff.toFixed(2)}u`,
    "",
    "## Top 20 price diffs (exact-line vs recorded)",
    ""
  );
  for (const r of report.topPriceDiffs) {
    const label =
      r.kind === "valueSingle"
        ? `${r.playerName} ${r.market} ${r.line}+`
        : `${r.betType} (${r.slateDate})`;
    lines.push(
      `- ${label}: recorded ${r.recordedPrice?.toFixed(2) ?? "—"} → exact ${r.exactLinePrice?.toFixed(2) ?? "—"} (Δ price ${r.priceDiff?.toFixed(2) ?? "—"}, Δ P&L ${r.profitDiff?.toFixed(2) ?? "—"})`
    );
  }
  return lines.join("\n");
}