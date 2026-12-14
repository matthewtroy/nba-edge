import { useEffect, useState } from "react";
import type { EvidenceSummaryFile } from "@lib/evidence-file";
import type { DataBundle } from "../hooks/useData";
import { useAdminMode } from "../hooks/useAdminMode";
import { bookieShortDisplayName } from "@lib/bookie-display";
import { AccountMenu } from "../components/AccountMenu";
import { BetScorecardSection } from "../components/BetScorecardSection";
import type { OfficialBetRow } from "@lib/official-bet-settle";
import type { ResultsSlice } from "@lib/results-types";
import {
  milestoneMarketEmptyCopy,
  sortedByMarketEntries,
} from "@lib/results-by-market-display";
import {
  OTHER_BET_ROWS,
  betLegLines,
  summarizeBets,
  summarizeGamesSgms,
  summarizeGamesSgmsForStyle,
  summarizeGamesSgmTotal,
  summarizeGamesSgmTotalForStyle,
  summarizeGamesSgmLegacy,
  gamesSgmResultsLabel,
  type BetTypeSummary,
} from "@lib/results-view";
import type { SlateNotBuiltRow } from "@lib/results-types";
import { GAMES_SGM_STYLE_LABELS, type GamesSgmStyle } from "@lib/games-sgm-style";

type DisplayBet = Pick<
  OfficialBetRow,
  | "slateDate"
  | "bookie"
  | "publishedCombinedPrice"
  | "stakeUnits"
  | "result"
  | "profitUnits"
  | "legIds"
  | "legLabels"
  | "recordSystem"
> & { game?: string; settledPrice?: number; betType?: OfficialBetRow["betType"] };

interface TableRow {
  key: string;
  label: string;
  won: number;
  lost: number;
  void: number;
  staked: number;
  profit: number;
  bets: DisplayBet[];
  children?: TableRow[];
}

interface Props {
  data: DataBundle;
  accountEmail?: string;
  onSignOut?: () => void;
  onOpenSettings?: () => void;
}

function pct(n: number | null): string {
  return n != null ? `${(n * 100).toFixed(1)}%` : "—";
}

function units(n: number, signed = false): string {
  const s = `${Math.abs(n) < 0.005 ? "0.00" : Math.abs(n).toFixed(2)}u`;
  if (!signed) return s;
  return n > 0.004 ? `+${s}` : n < -0.004 ? `−${s}` : s;
}

function wl(row: { won: number; lost: number; void: number }): string {
  const base = `${row.won}–${row.lost}`;
  return row.void ? `${base}–${row.void}` : base;
}

function profitClass(n: number): string {
  if (n > 0.004) return "text-price-green";
  if (n < -0.004) return "text-red-400";
  return "text-white/70";
}

function shortDate(ymd: string): string {
  const [, m, d] = ymd.split("-").map(Number);
  const month = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][
    (m ?? 1) - 1
  ];
  return `${d} ${month}`;
}

const RESULT_CHIP: Record<string, string> = {
  won: "bg-emerald-500/15 text-emerald-300",
  lost: "bg-red-500/15 text-red-300",
  void: "bg-white/10 text-white/60",
  pending: "bg-white/10 text-white/60",
};

function Stat({ label, value, className = "" }: { label: string; value: string; className?: string }) {
  return (
    <div className="min-w-0">
      <p className="text-[10px] uppercase tracking-wide text-white/45">{label}</p>
      <p className={`text-sm font-semibold tabular-nums truncate ${className}`}>{value}</p>
    </div>
  );
}

function BetRow({ bet, results }: { bet: DisplayBet; results: ResultsSlice }) {
  const [open, setOpen] = useState(false);
  const legs = betLegLines(bet, results);
  const price = bet.publishedCombinedPrice;
  return (
    <li className="border-t border-white/5 first:border-t-0">
      <button
        type="button"
        onClick={() => legs.length && setOpen(!open)}
        className="w-full grid grid-cols-[3.25rem_1fr_auto_auto] items-center gap-2 py-2 text-left text-xs"
      >
        <span className="text-white/60 tabular-nums">{shortDate(bet.slateDate)}</span>
        <span className="truncate text-white/80">
          {bet.game ? <span className="text-white/90">{bet.game} · </span> : null}
          {bet.bookie ? bookieShortDisplayName(bet.bookie) : ""}
          {price != null && price > 1 ? (
            <span className="text-white/50 tabular-nums">
              {" "}· ${price.toFixed(2)}
              {bet.settledPrice != null ? ` → $${bet.settledPrice.toFixed(2)}` : ""}
            </span>
          ) : null}
          {bet.stakeUnits > 0 ? (
            <span className="text-white/50 tabular-nums"> · {units(bet.stakeUnits)}</span>
          ) : null}
          {bet.recordSystem === "earlier-system" ? (
            <span className="text-amber-400/80"> · Earlier system</span>
          ) : null}
          {bet.betType === "longshot" && bet.legIds.length > 1 ? (
            <span className="text-white/45"> · Old format</span>
          ) : null}
        </span>
        <span
          className={`px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase ${RESULT_CHIP[bet.result] ?? RESULT_CHIP.pending}`}
        >
          {bet.result}
        </span>
        <span className={`w-14 text-right tabular-nums ${profitClass(bet.profitUnits ?? 0)}`}>
          {bet.profitUnits != null ? units(bet.profitUnits, true) : "—"}
        </span>
      </button>
      {open ? (
        <ul className="pb-2 pl-[3.75rem] space-y-0.5 text-[11px] text-white/60">
          {legs.map((leg, i) => (
            <li key={`${leg.text}-${i}`} className="flex justify-between gap-2">
              <span className="truncate">{leg.text}</span>
              {leg.result ? (
                <span className={leg.result === "won" ? "text-emerald-300" : leg.result === "lost" ? "text-red-300" : ""}>
                  {leg.result}
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </li>
  );
}

function BetList({ bets, results }: { bets: DisplayBet[]; results: ResultsSlice }) {
  return (
    <ul className="mt-2">
      {bets.map((bet, i) => (
        <BetRow key={`${bet.slateDate}-${bet.game ?? ""}-${bet.bookie ?? ""}-${i}`} bet={bet} results={results} />
      ))}
    </ul>
  );
}

function MainPlaySection({ summary, results }: { summary: BetTypeSummary; results: ResultsSlice }) {
  const [open, setOpen] = useState(false);
  const meta = results.mainPlayRecord;
  return (
    <section className="bg-card rounded-xl p-4" data-results="main-play">
      <div className="flex items-baseline justify-between">
        <h2 className="text-sm font-semibold">Main Play</h2>
        <p className="text-2xl font-bold tabular-nums">{wl(summary)}</p>
      </div>
      {meta ? (
        <p className="text-[11px] text-white/45 mt-1 tabular-nums" data-testid="main-play-exact-line">
          All-time · exact-line {units(meta.exactLineProfit, true)}
          {meta.earlierSystemBets ? ` · ${meta.earlierSystemBets} earlier-system` : ""}
        </p>
      ) : null}
      <div className="mt-3 grid grid-cols-4 gap-2">
        <Stat label="Hit" value={pct(summary.hitRate)} />
        <Stat label="Avg odds" value={summary.avgOdds != null ? `$${summary.avgOdds.toFixed(2)}` : "—"} />
        <Stat label="Staked" value={units(summary.staked)} />
        <Stat label="Profit" value={units(summary.profit, true)} className={profitClass(summary.profit)} />
      </div>
      {summary.bets.length ? (
        <>
          <button
            type="button"
            onClick={() => setOpen(!open)}
            className="mt-3 w-full flex justify-between text-xs text-white/60"
          >
            <span>{summary.bets.length} bets</span>
            <span>{open ? "▾" : "▸"}</span>
          </button>
          {open ? <BetList bets={summary.bets} results={results} /> : null}
        </>
      ) : null}
    </section>
  );
}

function TableRowItem({
  row,
  results,
  depth = 0,
}: {
  row: TableRow;
  results: ResultsSlice;
  depth?: number;
}) {
  const [open, setOpen] = useState(false);
  const expandable = row.children?.length ? true : row.bets.length > 0;
  return (
    <li className="border-b border-white/5 last:border-b-0" data-results-row={row.key}>
      <button
        type="button"
        onClick={() => expandable && setOpen(!open)}
        className="w-full grid grid-cols-[1fr_3rem_3.5rem_4rem] gap-x-2 py-2 text-sm text-left tabular-nums"
      >
        <span className="truncate" style={depth ? { paddingLeft: `${depth * 0.75}rem` } : undefined}>
          {row.label}
        </span>
        <span className="text-right">{wl(row)}</span>
        <span className="text-right text-white/70">{units(row.staked)}</span>
        <span className={`text-right ${profitClass(row.profit)}`}>{units(row.profit, true)}</span>
      </button>
      {open && row.children?.length ? (
        <ul className="border-t border-white/5">
          {row.children.map((child) => (
            <TableRowItem key={child.key} row={child} results={results} depth={depth + 1} />
          ))}
        </ul>
      ) : null}
      {open && !row.children?.length ? <BetList bets={row.bets} results={results} /> : null}
    </li>
  );
}

function BetsTable({
  title,
  testId,
  firstColumn,
  rows,
  results,
}: {
  title: string;
  testId: string;
  firstColumn: string;
  rows: TableRow[];
  results: ResultsSlice;
}) {
  return (
    <section className="bg-card rounded-xl p-4" data-results={testId}>
      <h2 className="text-sm font-semibold mb-2">{title}</h2>
      <div className="grid grid-cols-[1fr_3rem_3.5rem_4rem] gap-x-2 text-[10px] uppercase tracking-wide text-white/45 pb-1 border-b border-white/10">
        <span>{firstColumn}</span>
        <span className="text-right">W–L</span>
        <span className="text-right">Staked</span>
        <span className="text-right">Profit</span>
      </div>
      <ul>
        {rows.map((row) => (
          <TableRowItem key={row.key} row={row} results={results} />
        ))}
      </ul>
    </section>
  );
}

function StatBreakdownSection({
  title,
  testId,
  rows,
  milestoneMarkets,
}: {
  title: string;
  testId: string;
  rows: [string, ResultsSlice["valueLegs"]["byMarket"][string]][];
  milestoneMarkets?: boolean;
}) {
  if (!rows.length) return null;
  return (
    <section className="bg-card rounded-xl p-4" data-results={testId}>
      <h2 className="text-sm font-semibold mb-2">{title}</h2>
      <ul className="space-y-1 text-xs text-white/65 tabular-nums">
        {rows.map(([key, row]) => {
          const empty = milestoneMarkets ? milestoneMarketEmptyCopy(key, row) : null;
          return (
            <li key={key} className="flex justify-between gap-3" data-market={key}>
              <span className="text-white/80">{milestoneMarkets ? key.toUpperCase() : key}</span>
              <span>
                {empty ?? (
                  <>
                    {wl(row)} · {units(row.profit, true)}
                  </>
                )}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function OfficialByBetTypeSection({ byBetType }: { byBetType: ResultsSlice["official"]["byBetType"] }) {
  const rows = Object.entries(byBetType).filter(([label]) => label !== "Main Play");
  if (!rows.length) return null;
  return (
    <section className="bg-card rounded-xl p-4" data-results="by-bet-type">
      <h2 className="text-sm font-semibold mb-2">By bet type</h2>
      <ul className="space-y-1 text-xs text-white/65 tabular-nums">
        {rows.map(([label, row]) => (
          <li key={label} className="flex justify-between gap-3">
            <span className="text-white/80">{label}</span>
            <span>
              {row.bets} bets · {wl(row)} · {units(row.profit, true)}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function SlateNotBuiltBlock({ row }: { row: SlateNotBuiltRow }) {
  const [open, setOpen] = useState(false);
  const cardCount = row.notBuilt.length;
  const sgmCount = row.gamesSgmNotBuilt.length;
  const total = cardCount + sgmCount;
  if (!total) return null;

  const byStyle = (style: GamesSgmStyle) =>
    row.gamesSgmNotBuilt.filter((n) => (n.style ?? "value") === style);

  return (
    <li className="border-t border-white/5 first:border-t-0" data-results={`not-built-${row.slateDate}`}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="w-full flex items-center justify-between gap-2 py-2 text-left text-xs"
      >
        <span className="text-white/80 tabular-nums">{shortDate(row.slateDate)}</span>
        <span className="text-white/50">
          {total} not built {open ? "▾" : "▸"}
        </span>
      </button>
      {open ? (
        <div className="pb-2 space-y-2 text-[11px] text-white/60">
          {row.notBuilt.length ? (
            <ul className="space-y-1">
              {row.notBuilt.map((n) => (
                <li key={`${n.type}-${n.variant ?? ""}`}>
                  <span className="text-white/80">
                    {n.label}
                    {n.variant ? ` (${n.variant})` : ""}
                  </span>
                  : {n.reason}
                </li>
              ))}
            </ul>
          ) : null}
          {(["value", "highProbability"] as const).map((style) => {
            const items = byStyle(style);
            if (!items.length) return null;
            return (
              <div key={style}>
                <p className="text-[10px] uppercase tracking-wide text-white/45 mb-1">
                  Game SGM · {GAMES_SGM_STYLE_LABELS[style]}
                </p>
                <ul className="space-y-1">
                  {items.map((n, i) => (
                    <li key={`${n.gameId}-${n.filter}-${style}-${i}`}>
                      <span className="text-white/80">${n.filter}</span>: {n.reason}
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      ) : null}
    </li>
  );
}

function NotBuiltBySlateSection({ rows }: { rows: SlateNotBuiltRow[] }) {
  const withItems = rows.filter((r) => r.notBuilt.length + r.gamesSgmNotBuilt.length > 0);
  if (!withItems.length) return null;
  return (
    <section className="bg-card rounded-xl p-4" data-results="not-built-by-slate">
      <h2 className="text-sm font-semibold mb-1">Not built</h2>
      <p className="text-[11px] text-white/45 mb-2">
        Official card and per-game SGM gaps, by slate.
      </p>
      <ul>
        {withItems.map((row) => (
          <SlateNotBuiltBlock key={row.slateDate} row={row} />
        ))}
      </ul>
    </section>
  );
}

function SinglesSection({ picksTab }: { picksTab: NonNullable<ResultsSlice["picksTab"]> }) {
  const rec = picksTab.record;
  const priceBandOrder = ["$1.50–2", "$2–3", "$3–4", "$4+"];
  const priceBandRows: [string, ResultsSlice["valueLegs"]["byMarket"][string]][] = priceBandOrder
    .filter((k) => picksTab.byPriceBand[k])
    .map((k) => [k, picksTab.byPriceBand[k]!]);
  const rungOrder = ["Lowest $1.50+ rung", "Higher rung"];
  const rungRows: [string, ResultsSlice["valueLegs"]["byMarket"][string]][] = rungOrder
    .filter((k) => picksTab.byRung[k])
    .map((k) => [k, picksTab.byRung[k]!]);
  return (
    <section className="bg-card rounded-xl p-4 space-y-3" data-results="singles">
      <div className="flex items-baseline justify-between">
        <h2 className="text-sm font-semibold">Singles</h2>
        <p className="text-lg font-semibold tabular-nums">{wl(rec)}</p>
      </div>
      <div className="grid grid-cols-4 gap-2">
        <Stat label="Hit" value={pct(rec.hitRate)} />
        <Stat label="Avg odds" value={rec.avgPrice != null ? `$${rec.avgPrice.toFixed(2)}` : "—"} />
        <Stat label="Staked" value={units(rec.staked)} />
        <Stat label="Profit" value={units(rec.profit, true)} className={profitClass(rec.profit)} />
      </div>
      <div className="grid grid-cols-2 gap-2 border-t border-white/5 pt-2">
        <Stat label="Beat close" value={pct(rec.beatClosePct)} />
        <Stat
          label="Avg CLV"
          value={rec.avgLegClv != null ? `${(rec.avgLegClv * 100).toFixed(1)}%` : "—"}
        />
      </div>
      <StatBreakdownSection
        title="Angle vs non-angle"
        testId="singles-angle-kind"
        rows={Object.entries(picksTab.byAngleKind).sort((a, b) => a[0].localeCompare(b[0]))}
      />
      <StatBreakdownSection
        title="By market"
        testId="singles-by-market"
        rows={sortedByMarketEntries(picksTab.byMarket)}
        milestoneMarkets
      />
      <StatBreakdownSection
        title="By price band"
        testId="singles-by-price-band"
        rows={priceBandRows}
      />
      <StatBreakdownSection title="By rung" testId="singles-by-rung" rows={rungRows} />
    </section>
  );
}

function formatClvSlice(row: {
  legs: number;
  beatClosePct: number | null;
  avgLegClv: number | null;
  avgBestLineClv: number | null;
  tooSmallToJudge?: boolean;
}): string {
  if (row.tooSmallToJudge) return `too small to judge (${row.legs} legs)`;
  const same =
    row.avgLegClv != null ? `${(row.avgLegClv * 100).toFixed(1)}% same-book` : "— same-book";
  const best =
    row.avgBestLineClv != null
      ? `${(row.avgBestLineClv * 100).toFixed(1)}% vs best`
      : "— vs best";
  return `${pct(row.beatClosePct)} beat · ${same} · ${best}`;
}

function ClosingLineSection({ closing }: { closing: NonNullable<ResultsSlice["closingLine"]> }) {
  const groupRows = closing.byGroup?.length
    ? closing.byGroup
    : [closing.allPriced, closing.valueLegs, closing.highProbability, closing.officialBetLegs].filter(
        Boolean
      );
  return (
    <section className="bg-card rounded-xl p-4 space-y-3" data-results="closing-line">
      <h2 className="text-sm font-semibold">Market movement</h2>
      <p className="text-[11px] text-white/45">All-legs CLV. Secondary to the bet scorecard.</p>
      <div className="grid grid-cols-2 gap-2">
        <Stat label="Legs beat close" value={pct(closing.legsBeatClosePct)} />
        <Stat label="Avg CLV same-book" value={closing.avgLegClv != null ? `${(closing.avgLegClv * 100).toFixed(1)}%` : "—"} />
      </div>
      {groupRows.map((row) => (
        <div key={row!.label} className="border-t border-white/5 pt-2">
          <p className="text-[10px] uppercase tracking-wide text-white/45">{row!.label}</p>
          <p className="text-sm tabular-nums text-white/85">{formatClvSlice(row!)}</p>
        </div>
      ))}
      {closing.byAngle?.length ? (
        <ul className="text-xs text-white/65 space-y-1 border-t border-white/5 pt-2" data-results="clv-by-angle">
          {closing.byAngle.map((row) => (
            <li key={row.market} className="flex justify-between gap-2 tabular-nums">
              <span className="truncate">{row.market}</span>
              <span>
                {row.legs} legs · {pct(row.beatClosePct)} ·{" "}
                {row.avgClv != null ? `${(row.avgClv * 100).toFixed(1)}%` : "—"}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      {closing.byPriceBand?.length ? (
        <ul className="text-xs text-white/65 space-y-1 border-t border-white/5 pt-2" data-results="clv-by-price-band">
          {closing.byPriceBand.map((row) => (
            <li key={row.market} className="flex justify-between gap-2 tabular-nums">
              <span className="truncate">{row.market}</span>
              <span>
                {row.legs} legs · {pct(row.beatClosePct)} ·{" "}
                {row.avgClv != null ? `${(row.avgClv * 100).toFixed(1)}%` : "—"}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      {closing.byBetType.length ? (
        <ul className="text-xs text-white/65 space-y-1 border-t border-white/5 pt-2">
          {closing.byBetType.map((row) => (
            <li key={row.betType} className="flex justify-between gap-2 tabular-nums">
              <span className="truncate">{row.betType}</span>
              <span>
                {row.bets} bets · {pct(row.beatClosePct)} · avg {row.avgClv != null ? `${(row.avgClv * 100).toFixed(1)}%` : "—"}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

type BacktestLatestPointer = { file: string; from: string; to: string; writtenAt: string };
type BacktestBucketSlice = {
  legs: number;
  hits: number;
  hitRate: number;
  roi: number;
};
type BacktestArmMetrics = {
  valueLegRoi: number;
  valueLegHitRate: number;
  valueLegSample: number;
  unpricedExcluded?: number;
  officialPnlUnits: number;
  officialBets?: number;
  maeOverall: number;
  maeBeneficiaries: number;
  buckets?: {
    officialCard: BacktestBucketSlice;
    allPicks: BacktestBucketSlice;
    valueEv8: BacktestBucketSlice;
  };
};
type BacktestHistoryFile = {
  live: BacktestArmMetrics;
  experimental: BacktestArmMetrics;
  decision: {
    experimentalCard: boolean;
    reason?: string;
    oddsCoveragePct?: number;
    armsDiffer?: boolean;
  };
};

function BacktestPanel({ admin }: { admin: boolean }) {
  const [report, setReport] = useState<BacktestHistoryFile | null>(null);
  const [runtimeOn, setRuntimeOn] = useState<boolean | null>(null);
  useEffect(() => {
    if (!admin) return;
    const base = import.meta.env.BASE_URL;
    fetch(`${base}data/config/runtime.json?v=${Date.now()}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => setRuntimeOn(typeof j?.experimentalCard === "boolean" ? j.experimentalCard : null))
      .catch(() => setRuntimeOn(null));
    fetch(`${base}data/evidence/backtest-latest.json?v=${Date.now()}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then(async (ptr: BacktestLatestPointer | null) => {
        if (!ptr?.file) return;
        const detail = await fetch(`${base}data/evidence/${ptr.file}?v=${Date.now()}`, {
          cache: "no-store",
        });
        if (!detail.ok) return;
        setReport((await detail.json()) as BacktestHistoryFile);
      })
      .catch(() => setReport(null));
  }, [admin]);
  if (!admin || !report) return null;
  const bucketLine = (title: string, b: BacktestBucketSlice | undefined) =>
    b && b.legs > 0 ? (
      <span key={title} className="tabular-nums text-white/50">
        {title}: {b.legs} legs · ROI {b.roi >= 0 ? "+" : ""}
        {b.roi.toFixed(2)}u · {pct(b.hitRate)}
      </span>
    ) : null;

  const armRow = (label: string, m: BacktestArmMetrics) => (
    <li key={label} className="flex flex-col gap-0.5 border-t border-white/5 pt-2 first:border-t-0 first:pt-0">
      <span className="text-white/80 font-medium">{label}</span>
      <span className="tabular-nums text-white/60">
        Value {m.valueLegSample} legs · ROI {m.valueLegRoi >= 0 ? "+" : ""}
        {m.valueLegRoi.toFixed(3)}u · {pct(m.valueLegHitRate)}
        {typeof m.unpricedExcluded === "number" ? ` · unpriced excl ${m.unpricedExcluded}` : ""} · official{" "}
        {m.officialBets ?? "—"} bets · {m.officialPnlUnits >= 0 ? "+" : ""}
        {m.officialPnlUnits.toFixed(1)}u
      </span>
      {bucketLine("Official card", m.buckets?.officialCard)}
      {bucketLine("All picks", m.buckets?.allPicks)}
      <span className="tabular-nums text-white/50">
        MAE overall {m.maeOverall.toFixed(2)} · beneficiaries {m.maeBeneficiaries.toFixed(2)}
      </span>
    </li>
  );
  return (
    <section className="bg-card rounded-xl p-4 space-y-2" data-results="backtest">
      <h2 className="text-sm font-semibold">Backtest</h2>
      <p className="text-xs text-white/55">
        Point-in-time LIVE vs EXPERIMENTAL · runtime experimentalCard{" "}
        {runtimeOn == null ? "—" : runtimeOn ? "on" : "off"}
      </p>
      <ul className="text-xs space-y-1">{armRow("LIVE", report.live)}{armRow("EXPERIMENTAL", report.experimental)}</ul>
      <p className="text-[11px] text-white/50">
        Decision: {report.decision.experimentalCard ? "enable experimental card" : "keep live path"}
        {report.decision.oddsCoveragePct != null
          ? ` · coverage ${(report.decision.oddsCoveragePct * 100).toFixed(0)}%`
          : ""}
        {report.decision.armsDiffer === false ? " · arms identical" : ""}
        {report.decision.reason ? ` — ${report.decision.reason}` : ""}
      </p>
    </section>
  );
}

function EvidencePanel({ admin }: { admin: boolean }) {
  const [summary, setSummary] = useState<EvidenceSummaryFile | null>(null);
  useEffect(() => {
    if (!admin) return;
    const base = `${import.meta.env.BASE_URL}data/evidence/summary.json`;
    fetch(`${base}?v=${Date.now()}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => setSummary(j as EvidenceSummaryFile | null))
      .catch(() => setSummary(null));
  }, [admin]);
  if (!admin || !summary?.slateCount) return null;
  const buckets = ["ABSENCE", "ROLE", "PRICE_ONLY"] as const;
  return (
    <section className="bg-card rounded-xl p-4 space-y-2" data-results="evidence">
      <h2 className="text-sm font-semibold">Evidence</h2>
      <p className="text-xs text-white/55">
        {summary.slateCount} slates · {summary.legCount} matched legs · value-only EV≥8%
      </p>
      <ul className="text-xs text-white/65 space-y-1 tabular-nums">
        {buckets.map((b) => {
          const row = summary.valueOnly[b];
          if (!row.legs) return null;
          return (
            <li key={b} className="flex justify-between gap-2">
              <span>{b}</span>
              <span>
                {row.legs} legs · ROI {row.roi >= 0 ? "+" : ""}
                {row.roi.toFixed(2)}u · {pct(row.hitRate)}
              </span>
            </li>
          );
        })}
      </ul>
      {summary.byMarket.slice(0, 6).map((row) => (
        <p key={`${row.bucket}-${row.market}`} className="text-[11px] text-white/50 tabular-nums">
          {row.bucket} {row.market}: {row.legs} legs · CLV{" "}
          {row.clvSamples ? `${(row.clvAvg * 100).toFixed(1)}% (${row.clvSamples})` : "—"}
        </p>
      ))}
    </section>
  );
}

function MissedAnglesPanel() {
  const [rows, setRows] = useState<{ playerName: string; slateDate: string; note?: string }[]>([]);
  useEffect(() => {
    fetch(`${import.meta.env.BASE_URL}data/missed-angles.json`)
      .then((r) => (r.ok ? r.json() : null))
      .then((body: { entries?: { playerName: string; slateDate: string; note?: string }[] } | null) => {
        setRows(body?.entries?.slice(0, 8) ?? []);
      })
      .catch(() => setRows([]));
  }, []);
  if (!rows.length) return null;
  return (
  <>
      <p className="text-[10px] uppercase tracking-wide text-white/45 mt-3 mb-1">Missed angles</p>
      <ul className="space-y-1 text-xs text-white/65">
        {rows.map((row) => (
          <li key={`${row.slateDate}|${row.playerName}`}>
            <span className="text-white/80">{row.slateDate}</span> · {row.playerName}
            {row.note ? <span className="text-white/45"> — {row.note.slice(0, 72)}</span> : null}
          </li>
        ))}
      </ul>
    </>
  );
}

function LiveRecordRecheckNote() {
  const [note, setNote] = useState<string | null>(null);
  useEffect(() => {
    fetch(`${import.meta.env.BASE_URL}data/evidence/live-record-recheck.json?v=${Date.now()}`, {
      cache: "no-store",
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { profitDiffTotal?: number; adminNote?: string } | null) => {
        if (j?.adminNote && Math.abs(j.profitDiffTotal ?? 0) > 5) {
          setNote(j.adminNote);
        } else {
          setNote(null);
        }
      })
      .catch(() => setNote(null));
  }, []);
  if (!note) return null;
  return (
    <p className="text-xs text-amber-400/85 mb-3 leading-snug" data-testid="live-record-recheck-note">
      {note}
    </p>
  );
}

function AdminSection({
  singlesByMarket,
  closing,
}: {
  singlesByMarket: Record<string, ResultsSlice["valueLegs"]["byMarket"][string]>;
  closing?: ResultsSlice["closingLine"];
}) {
  const markets = Object.entries(singlesByMarket);
  const ddTd = markets.filter(([m]) => m === "dd" || m === "td");
  if (!markets.length) return null;
  return (
    <section className="bg-card rounded-xl p-4" data-results="admin">
      <h2 className="text-sm font-semibold mb-2">Admin</h2>
      <LiveRecordRecheckNote />
      <MissedAnglesPanel />
      <p className="text-[10px] uppercase tracking-wide text-white/45 mb-1">Singles by market</p>
      <ul className="grid grid-cols-2 gap-x-4 gap-y-0.5 text-xs text-white/65 tabular-nums">
        {markets.map(([m, row]) => (
          <li key={m} className="flex justify-between">
            <span>{m}</span>
            <span>
              {wl(row)} · {units(row.profit, true)}
            </span>
          </li>
        ))}
      </ul>
      {ddTd.length ? (
        <>
          <p className="text-[10px] uppercase tracking-wide text-white/45 mt-3 mb-1">DD / TD singles</p>
          <ul className="grid grid-cols-2 gap-x-4 gap-y-0.5 text-xs text-white/65 tabular-nums">
            {ddTd.map(([m, row]) => (
              <li key={m} className="flex justify-between">
                <span>{m}</span>
                <span>
                  {wl(row)} · {units(row.profit, true)}
                </span>
              </li>
            ))}
          </ul>
        </>
      ) : null}
      {closing?.adminByMarket?.length ? (
        <>
          <p className="text-[10px] uppercase tracking-wide text-white/45 mt-3 mb-1">CLV by market</p>
          <ul className="grid grid-cols-1 gap-y-0.5 text-xs text-white/65 tabular-nums">
            {closing.adminByMarket.map((row) => (
              <li key={row.market} className="flex justify-between gap-2">
                <span>{row.market}</span>
                <span>
                  {row.legs} legs · {pct(row.beatClosePct)} · {row.avgClv != null ? `${(row.avgClv * 100).toFixed(1)}%` : "—"}
                </span>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </section>
  );
}

export function ResultsScreen({ data, accountEmail, onSignOut, onOpenSettings }: Props) {
  const results = data.results;
  const admin = useAdminMode(accountEmail);

  const accountFooter =
    accountEmail && onSignOut ? (
      <AccountMenu
        email={accountEmail}
        onSignOut={onSignOut}
        onOpenSettings={onOpenSettings}
      />
    ) : null;

  if (!results || !results.official.bets.length) {
    return (
      <div className="pb-24">
        <h1 className="text-xl font-bold mb-4">Results</h1>
        <p className="text-sm text-white/60">
          Official track record appears after the first settled official card.
        </p>
        {admin ? <BetScorecardSection card={data.betScorecard} /> : null}
        {accountFooter}
      </div>
    );
  }

  const bets = results.official.bets;
  const mainPlay = summarizeBets(bets, "mainPlay", "Main Play");
  const others: TableRow[] = OTHER_BET_ROWS.map((r) => {
    const sum = summarizeBets(bets, r.kind, r.label);
    return { ...sum, key: r.kind };
  });
  const gamesSgmBets = results.gamesSgm?.bets ?? [];
  const legacySgm = summarizeGamesSgmLegacy(gamesSgmBets);
  if (legacySgm.bets.length) {
    others.push({
      ...legacySgm,
      key: "gamesSgm",
      label: "SGMs",
      children: summarizeGamesSgms(legacySgm.bets)
        .filter((f) => f.bets.length)
        .map((f) => ({ ...f, key: `gamesSgm-${f.filter}`, label: `$${f.filter}` })),
    });
  }
  for (const style of ["value", "highProbability"] as const) {
    const total = summarizeGamesSgmTotalForStyle(gamesSgmBets, style);
    if (!total.bets.length) continue;
    others.push({
      ...total,
      key: `gamesSgm-${style}`,
      label: gamesSgmResultsLabel(style),
      children: summarizeGamesSgmsForStyle(gamesSgmBets, style)
        .filter((f) => f.bets.length)
        .map((f) => ({
          ...f,
          key: `gamesSgm-${style}-${f.filter}`,
          label: `$${f.filter}`,
        })),
    });
  }

  return (
    <div className="pb-24 space-y-4">
      <h1 className="text-xl font-bold">Results</h1>
      <MainPlaySection summary={mainPlay} results={results} />
      <BetsTable title="Other bets" testId="other-bets" firstColumn="Bet" rows={others} results={results} />
      {results.picksTab?.record.legs ? (
        <SinglesSection picksTab={results.picksTab} />
      ) : null}
      <OfficialByBetTypeSection byBetType={results.official.byBetType} />
      {results.notBuiltBySlate?.length ? (
        <NotBuiltBySlateSection rows={results.notBuiltBySlate} />
      ) : null}
      {admin ? <BetScorecardSection card={data.betScorecard} /> : null}
      {results.closingLine ? <ClosingLineSection closing={results.closingLine} /> : null}
      {admin ? (
        <>
          <EvidencePanel admin={admin} />
          <BacktestPanel admin={admin} />
          <AdminSection
            singlesByMarket={results.picksTab?.byMarket ?? results.valueLegs.byMarket}
            closing={results.closingLine}
          />
        </>
      ) : null}
      {accountFooter}
    </div>
  );
}
