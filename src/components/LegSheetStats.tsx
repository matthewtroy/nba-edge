import { useEffect, useMemo, useState } from "react";
import type { PickLeg } from "@lib/types";
import type { SettledLegCalibrationTableRow } from "@lib/settled-leg-calibration";
import { formatSydneyDdMmFromYmd } from "@lib/leg-sheet-date";
import {
  formatLegSheetLastTenSummary,
  legSheetLastTenSummary,
} from "@lib/leg-sheet-display";
import {
  formatLegSheetStat,
  legSheetBoxColumnLabel,
  legSheetStatsView,
  type LegSheetBoxColumn,
  type LegSheetBoxScore,
} from "@lib/leg-sheet-stats";

const SECTION_CARD =
  "rounded-2xl border border-white/[0.08] bg-white/[0.02] p-4";
const SECTION_CARD_COMPACT =
  "rounded-xl border border-white/[0.08] bg-white/[0.02] p-3";

const CHART_PX = 220;
const BAR_AREA_PX = 168;
const CHART_PX_FOLD = 148;
const BAR_AREA_PX_FOLD = 112;

function cellForColumn(row: LegSheetBoxScore, col: LegSheetBoxColumn): number | null | undefined {
  switch (col) {
    case "min":
      return row.minutes;
    case "pts":
      return row.pts;
    case "reb":
      return row.reb;
    case "ast":
      return row.ast;
    case "3pm":
      return row.threes;
    case "q1pts":
      return row.q1Pts;
    case "q1reb":
      return row.q1Reb;
    case "q1ast":
      return row.q1Ast;
    default:
      return undefined;
  }
}

export function LegSheetStats({
  leg,
  modelLeg,
  defendingTeamId,
  part = "all",
}: {
  leg: PickLeg;
  modelLeg: PickLeg;
  defendingTeamId?: string;
  /** `fold` = last-10 chart only; `below` = splits + box; `all` = full stack */
  part?: "fold" | "below" | "all";
}) {
  const view = legSheetStatsView(leg, modelLeg, defendingTeamId);
  const lastTenSummary =
    view.last10.length > 0
      ? formatLegSheetLastTenSummary(
          legSheetLastTenSummary(view.last10, view.last10Vals)
        )
      : null;

  const showLast10 = part === "fold" || part === "all";
  const showTables = part === "below" || part === "all";
  const chartPx = part === "fold" ? CHART_PX_FOLD : CHART_PX;
  const barAreaPx = part === "fold" ? BAR_AREA_PX_FOLD : BAR_AREA_PX;
  const last10Card = part === "fold" ? SECTION_CARD_COMPACT : SECTION_CARD;

  if (part === "fold" && view.last10.length === 0) {
    return null;
  }
  if (part === "below" && view.splits.length === 0 && view.boxScores.length === 0) {
    return null;
  }

  const h2hLine = modelLeg.h2hSheetLine ?? leg.h2hSheetLine;

  return (
    <div
      className={part === "all" ? "space-y-4" : "space-y-3"}
      data-testid={part === "all" ? "leg-sheet-stats-panel" : undefined}
    >
      {showTables && h2hLine ? (
        <p
          className="text-[11px] text-white/55 leading-snug px-0.5"
          data-testid="leg-sheet-h2h"
        >
          {h2hLine}
        </p>
      ) : null}
      {showLast10 && view.last10.length > 0 ? (
        <section className={last10Card} data-testid="leg-sheet-last10">
          <div className="flex items-baseline justify-between gap-2 mb-2">
            <p className="text-[10px] font-medium text-white/50 uppercase tracking-wide">Last 10</p>
            {lastTenSummary ? (
              <p className="text-[10px] text-white/45 tabular-nums text-right shrink-0">
                {lastTenSummary}
              </p>
            ) : null}
          </div>
          <div
            className="relative"
            style={{ minHeight: `${chartPx}px` }}
          >
            <LastTenBarChart
              ticks={view.last10}
              values={view.last10Vals}
              opponents={view.last10Opponents}
              dates={view.last10Dates}
              line={view.line}
              barAreaPx={barAreaPx}
            />
          </div>
        </section>
      ) : null}

      {showTables && view.boxScores.length > 0 && view.columns.length > 0 ? (
        <section className={SECTION_CARD} data-testid="leg-sheet-box-table">
          <p className="text-xs font-medium text-white/50 uppercase tracking-wide mb-3">
            Last 10 box scores
          </p>
          <div className="overflow-x-auto -mx-1 px-1">
            <table className="w-full min-w-[280px] text-[11px] tabular-nums border-collapse">
              <thead>
                <tr className="text-white/40 text-left">
                  <th className="pb-2 pr-2 font-medium">Opp</th>
                  <th className="pb-2 pr-2 font-medium">Date</th>
                  {view.columns.map((col) => (
                    <th
                      key={col}
                      className={`pb-2 px-1 font-medium text-right ${
                        col === view.highlight ? "text-sky-300/90" : ""
                      }`}
                    >
                      {legSheetBoxColumnLabel(col)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {view.boxScores.map((row, i) => (
                  <tr key={`${row.date}-${i}`} className="border-t border-white/[0.06]">
                    <td className="py-1.5 pr-2 text-white/55 truncate max-w-[56px]">{row.opp}</td>
                    <td className="py-1.5 pr-2 text-white/40">
                      {row.date ? formatSydneyDdMmFromYmd(row.date) : "—"}
                    </td>
                    {view.columns.map((col) => {
                      const v = cellForColumn(row, col);
                      const hit =
                        view.last10[i] === "hit"
                          ? "text-price-green"
                          : view.last10[i] === "miss"
                            ? "text-red-400/90"
                            : "text-white/70";
                      const highlight = col === view.highlight;
                      return (
                        <td
                          key={col}
                          className={`py-1.5 px-1 text-right ${
                            highlight ? `font-semibold ${hit}` : "text-white/65"
                          }`}
                        >
                          {v != null && Number.isFinite(v)
                            ? formatLegSheetStat(v)
                            : "—"}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      {showTables ? <SettledLegCalibrationSnippet market={leg.market} /> : null}
    </div>
  );
}

function SettledLegCalibrationSnippet({ market }: { market: PickLeg["market"] }) {
  const [table, setTable] = useState<SettledLegCalibrationTableRow[] | null>(null);
  useEffect(() => {
    let cancelled = false;
    const url = `${import.meta.env.BASE_URL}data/calibration-latest.json`;
    fetch(url, { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((json: { table?: SettledLegCalibrationTableRow[] } | null) => {
        if (!cancelled && json?.table?.length) setTable(json.table);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const rows = useMemo(() => {
    if (!table) return [];
    return table.filter((r) => r.market === market && r.angle === "plain" && r.n >= 20);
  }, [table, market]);

  if (!rows.length) return null;

  return (
    <section className={SECTION_CARD} data-testid="leg-sheet-calibration-table">
      <p className="text-[10px] font-medium text-white/50 uppercase tracking-wide mb-2">
        Model calibration (settled)
      </p>
      <div className="overflow-x-auto -mx-1 px-1">
        <table className="w-full text-[10px] tabular-nums border-collapse min-w-[200px]">
          <thead>
            <tr className="text-white/40 text-left">
              <th className="pb-1.5 pr-2 font-medium">Rung</th>
              <th className="pb-1.5 px-1 font-medium text-right">n</th>
              <th className="pb-1.5 px-1 font-medium text-right">Pred</th>
              <th className="pb-1.5 px-1 font-medium text-right">Actual</th>
              <th className="pb-1.5 pl-1 font-medium text-right">Gap</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.rungBucket} className="border-t border-white/[0.06]">
                <td className="py-1 pr-2 text-white/55">{r.rungBucket}</td>
                <td className="py-1 px-1 text-right text-white/50">{r.n}</td>
                <td className="py-1 px-1 text-right text-white/65">
                  {(r.avgPredicted * 100).toFixed(0)}%
                </td>
                <td className="py-1 px-1 text-right text-white/65">
                  {(r.avgActual * 100).toFixed(0)}%
                </td>
                <td
                  className={`py-1 pl-1 text-right ${
                    r.gapPp >= 0 ? "text-price-green" : "text-red-400/90"
                  }`}
                >
                  {r.gapPp >= 0 ? "+" : ""}
                  {r.gapPp.toFixed(1)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function LastTenBarChart({
  ticks,
  values,
  opponents,
  dates,
  line,
  barAreaPx,
}: {
  ticks: ("hit" | "miss" | "na")[];
  values?: (number | null)[];
  opponents?: string[];
  dates?: string[];
  line: number;
  barAreaPx: number;
}) {
  if (!ticks.length) return null;
  const shown = ticks.slice(0, 10);
  const nums = values?.slice(0, 10) ?? [];
  const hasStatValues = nums.length > 0 && nums.some((v) => v != null);
  if (!hasStatValues) {
    return (
      <div aria-label="Last 10 at line" data-testid="leg-last10-chart" className="relative h-full">
        <div className="flex items-center gap-1 flex-wrap">
          {shown.map((t, i) => (
            <span
              key={i}
              className={`w-2 h-2 rounded-full ${
                t === "hit"
                  ? "bg-price-green"
                  : t === "miss"
                    ? "bg-red-400"
                    : "bg-white/20"
              }`}
            />
          ))}
        </div>
        <p className="text-[10px] text-white/45 mt-1.5">Stat values unavailable</p>
      </div>
    );
  }
  const maxVal = Math.max(line, ...nums.filter((v): v is number => v != null), 1);
  const lineTopPx =
    barAreaPx - Math.max(8, Math.round((line / maxVal) * barAreaPx));
  const opp = opponents?.slice(0, 10) ?? [];
  const dds = dates?.slice(0, 10) ?? [];
  return (
    <div aria-label="Last 10 at line" data-testid="leg-last10-chart" className="relative h-full">
      <aside
        className="absolute right-1 z-10 text-[10px] tabular-nums text-white/55 font-medium"
        style={{ top: `${lineTopPx}px`, transform: "translateY(-50%)" }}
        data-testid="leg-last10-line-marker"
      >
        {line % 1 === 0 ? line : line.toFixed(1)}
      </aside>
      <div
        className="relative flex items-end gap-0.5 sm:gap-1"
        style={{ height: `${barAreaPx}px` }}
      >
        <div
          className="pointer-events-none absolute left-0 right-8 border-t border-dashed border-white/35"
          style={{ top: `${lineTopPx}px` }}
          aria-hidden
        />
        {shown.map((t, i) => (
          <LastTenBar
            key={i}
            hit={t === "hit"}
            miss={t === "miss"}
            na={t === "na"}
            value={nums[i]}
            line={line}
            maxVal={maxVal}
            barAreaPx={barAreaPx}
          />
        ))}
      </div>
      {opp.length > 0 ? (
        <div className="flex gap-0.5 sm:gap-1 mt-1.5" data-testid="leg-last10-labels">
          {shown.map((_, i) => (
            <div key={i} className="flex-1 min-w-[20px] text-center leading-tight">
              <span className="block text-[8px] sm:text-[9px] text-white/45 truncate">
                {opp[i] ?? ""}
              </span>
              {dds[i] ? (
                <span
                  className="block text-[7px] sm:text-[8px] text-white/30 tabular-nums"
                  data-testid="leg-last10-date"
                >
                  {formatSydneyDdMmFromYmd(dds[i]!)}
                </span>
              ) : null}
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function LastTenBar({
  hit,
  miss,
  na,
  value,
  line,
  maxVal,
  barAreaPx,
}: {
  hit: boolean;
  miss: boolean;
  na: boolean;
  value?: number | null;
  line: number;
  maxVal: number;
  barAreaPx: number;
}) {
  const scale = maxVal > 0 && value != null ? value / maxVal : hit || miss ? line / maxVal : 0.15;
  const hPx = Math.max(8, Math.round(scale * barAreaPx));
  const color = hit ? "bg-price-green" : miss ? "bg-red-400" : "bg-white/15";
  return (
    <div className="flex-1 min-w-[20px] max-w-12 flex flex-col items-center justify-end gap-0.5">
      {value != null && !na ? (
        <span className="text-[9px] sm:text-[10px] tabular-nums text-white/60 leading-none px-0.5">
          {value % 1 === 0 ? value : value.toFixed(1)}
        </span>
      ) : (
        <span className="h-[12px]" aria-hidden />
      )}
      <div className={`w-full rounded-sm ${color}`} style={{ height: `${hPx}px` }} />
    </div>
  );
}