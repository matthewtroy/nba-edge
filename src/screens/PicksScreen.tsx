import { useMemo, type ReactNode } from "react";
import type { DataBundle } from "../hooks/useData";
import type { LiveTrackingState } from "../hooks/useLiveTracking";
import type { PickLeg, Market } from "@lib/types";
import type { LegTapHandler } from "@lib/leg-sheet-open";
import { PickLegRow } from "../components/PickLegRow";
import { VirtualPickList } from "../components/VirtualPickList";
import { DateSwitcher } from "../components/DateSwitcher";
import { TomorrowSlateTease } from "../components/TomorrowSlateTease";
import {
  usePicksFilters,
  picksFilterSummaryLabels,
  type PicksSortKey,
} from "../hooks/usePicksFilters";
import { filterAndSortPicks, marketsOnSlate } from "../lib/picks-list";
import { ui } from "../lib/card-type-scale";
import { injuriesForBadges } from "@lib/injury-display";
import { cachedLegRowReasonInjuryOpts } from "../lib/leg-reason-opts-cache";
import type { ReasonAtTipSnapshot } from "@lib/types";
import { PRICES_PENDING_LABEL, slateAwaitingPrices } from "@lib/slate-odds-ui";
import { viewerUsesOfficialCard } from "@lib/slate-viewer-official";
import { shouldShowSlateBuildingScreen } from "@lib/slate-building-mode";
import { enrichLegStrengthOnPicks } from "@lib/leg-strength";
import { buildAngleFirstContext } from "@lib/angle-first-official";

interface Props {
  data: DataBundle;
  slateDate: string;
  todayDate: string;
  tomorrowDate: string | null;
  viewerTodayYmd: string;
  settledTabLabel?: string | null;
  viewerTimeZone?: string;
  onIndexRefreshed?: (index: import("@lib/data-index").DataIndexFile) => void;
  onSlateDateChange: (d: string) => void;
  myBookie?: string;
  onLegTap: LegTapHandler;
  liveTracking: LiveTrackingState;
  viewerEmail?: string | null;
}

const MARKET_LABEL: Record<string, string> = {
  pts: "Pts",
  reb: "Reb",
  ast: "Ast",
  "3pm": "3PM",
  q1pts: "Q1 pts",
  q1reb: "Q1 reb",
  q1ast: "Q1 ast",
  dd: "Double-double",
  td: "Triple-double",
};

function FilterPill({
  label,
  value,
  testId,
  onChange,
  children,
}: {
  label: string;
  value: string;
  testId?: string;
  onChange: (v: string) => void;
  children: ReactNode;
}) {
  return (
    <label
      className={`${ui.chip} inline-flex items-center gap-1 pl-2.5 pr-1 py-1 shrink-0`}
    >
      <span className="text-white/45 text-[10px]">{label}</span>
      <select
        data-testid={testId}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="bg-transparent text-[10px] text-white/80 border-0 outline-none max-w-[5.5rem] truncate"
      >
        {children}
      </select>
    </label>
  );
}

export function PicksScreen({
  data,
  slateDate,
  todayDate,
  tomorrowDate,
  viewerTodayYmd,
  settledTabLabel,
  viewerTimeZone,
  onIndexRefreshed,
  onSlateDateChange,
  myBookie = "bet365",
  onLegTap,
  liveTracking,
}: Props) {
  const reasonsAtTip: ReasonAtTipSnapshot[] | undefined = data.meta.reasonsAtTip;
  const badgeInjuries = injuriesForBadges(data.injuries, {
    slate: data.slate,
    now: new Date(),
    previous: data.meta.injuriesAtTip,
  });
  const legReasonInjuryOpts = useMemo(
    () =>
      cachedLegRowReasonInjuryOpts(
        badgeInjuries,
        data.meta.injuriesAtTip,
        data.gameLogCache,
        data.meta.lastUpdated
      ),
    [badgeInjuries, data.meta.injuriesAtTip, data.gameLogCache, data.meta.lastUpdated]
  );
  const [filters, patch, toggleSortDir] = usePicksFilters();
  const markets = useMemo(() => marketsOnSlate(data.picks), [data.picks]);
  const useOfficial = viewerUsesOfficialCard({
    index: data.index,
    officialCard: data.officialCard,
    slateDate,
    slateTipDate: data.meta.slateTipDate,
  });
  const awaitingPrices = slateAwaitingPrices({
    slateDate,
    todayDate,
    picks: data.picks,
    officialSlateDate: data.officialCard?.slateDate,
  });

  const building = shouldShowSlateBuildingScreen({
    index: data.index,
    slateDate,
    todayDate,
    slateEmpty: !data.picks.length && !data.slate.length,
    officialCard: data.officialCard,
    officialInUse: useOfficial,
    previewSlate: data.previewSlate,
    nextSlateDate: tomorrowDate,
  });

  const boardData = useMemo(() => {
    const picks = structuredClone(data.picks);
    const ctx = buildAngleFirstContext({ picks, injuries: data.injuries });
    enrichLegStrengthOnPicks({
      picks,
      injuries: data.injuries,
      ctx,
      slateDate,
    });
    return { ...data, picks };
  }, [data, slateDate]);

  const legs = useMemo(
    () =>
      filterAndSortPicks({
        picks: boardData.picks,
        slate: data.slate,
        multis: data.multis,
        myBookie,
        filters,
        pricesPending: awaitingPrices,
      }),
    [boardData.picks, data.slate, data.multis, myBookie, filters, awaitingPrices]
  );

  const { show, sort } = picksFilterSummaryLabels(filters);

  return (
    <div className="pb-24">
      <DateSwitcher
        todayDate={todayDate}
        viewerTodayYmd={viewerTodayYmd}
        nextSlateDate={tomorrowDate}
        selected={slateDate}
        onSelect={onSlateDateChange}
        viewerTimeZone={viewerTimeZone}
        firstTabLabel={settledTabLabel}
        className="mb-3"
      />
      {building ? (
        <TomorrowSlateTease
          index={data.index}
          slateDate={slateDate}
          todayDate={todayDate}
          viewerTodayYmd={viewerTodayYmd}
          viewerTimeZone={viewerTimeZone}
          slateEmpty={!data.picks.length && !data.slate.length}
          slate={data.slate}
          officialCard={data.officialCard}
          officialInUse={useOfficial}
          previewSlate={data.previewSlate}
          nextSlateDate={tomorrowDate}
          awaitingPrices={awaitingPrices}
          onIndexRefreshed={onIndexRefreshed}
        />
      ) : null}

      {!building ? (
        <>
      <header className="mb-3">
        <h1 className="text-xl font-bold text-white theme-adaptive-title">Picks</h1>
      </header>

      <div
        data-testid="picks-filters"
        className="flex flex-nowrap gap-1.5 overflow-x-auto pb-2 -mx-1 px-1 scrollbar-hide"
      >
        <FilterPill
          label="Multi"
          testId="picks-filter-multi"
          value={filters.multi}
          onChange={(v) =>
            patch({ multi: v === "inMulti" ? "inMulti" : "all" })
          }
        >
          <option value="all">All legs</option>
          <option value="inMulti">In multis</option>
        </FilterPill>
        <FilterPill
          label="Market"
          testId="picks-filter-market"
          value={filters.market}
          onChange={(v) => patch({ market: v as "all" | Market })}
        >
          <option value="all">All</option>
          {markets.map((m) => (
            <option key={m} value={m}>
              {MARKET_LABEL[m] ?? m}
            </option>
          ))}
        </FilterPill>
        <FilterPill
          label="Show"
          testId="picks-filter-show"
          value={awaitingPrices && filters.show === "value" ? "all" : filters.show}
          onChange={(v) =>
            patch({
              show:
                v === "high" || v === "all"
                  ? v
                  : "value",
            })
          }
        >
          <option value="value">Value</option>
          <option value="high">High</option>
          <option value="all">All</option>
        </FilterPill>
        <FilterPill
          label="Sort"
          testId="picks-filter-sort"
          value={awaitingPrices && (filters.sort === "edge" || filters.sort === "price") ? "prob" : filters.sort}
          onChange={(v) => patch({ sort: v as PicksSortKey })}
        >
          <option value="edge">Edge</option>
          <option value="prob">Prob</option>
          <option value="price">Price</option>
          <option value="l5">L5</option>
          <option value="tip">Tip</option>
        </FilterPill>
        <button
          type="button"
          data-testid="picks-sort-dir"
          onClick={toggleSortDir}
          className={`${ui.chip} px-2.5 py-1 text-[10px] text-white/70 shrink-0`}
          aria-label="Toggle sort direction"
        >
          {filters.sortAsc ? "↑" : "↓"}
        </button>
      </div>

      <p className="text-[11px] text-white/45 mb-2">
        {awaitingPrices
          ? `${legs.length} model legs · ${PRICES_PENDING_LABEL}`
          : `${legs.length} picks · ${show} · ${sort}`}
      </p>

      {legs.length === 0 ? (
        <div className={`${ui.card} text-center py-8`}>
          <p className="text-sm text-white/55">No picks match these filters</p>
          <p className="text-[11px] text-white/40 mt-2">
            Try Show All, another market, or All legs
          </p>
        </div>
      ) : (
        <section
          className={`${ui.card} overflow-hidden ${ui.legRowsStack} !p-0 !pt-0`}
          data-testid="picks-leg-list"
        >
          <VirtualPickList
            items={legs}
            getKey={(leg) => leg.id}
            renderRow={(leg) => {
              const liveView = liveTracking.legViews.get(leg.id);
              const board = liveTracking.snapshot?.games.find(
                (g) => g.gameId === leg.gameId
              );
              const trackPlaceholder =
                !liveView && board != null && board.phase !== "scheduled";
              return (
                <PickLegRow
                  leg={leg}
                  injuries={badgeInjuries}
                  slate={data.slate}
                  myBookie={myBookie}
                  onTap={onLegTap}
                  liveView={liveView}
                  liveBoard={board}
                  trackPlaceholder={trackPlaceholder}
                  reasonsAtTip={reasonsAtTip}
                  legReasonInjuryOpts={legReasonInjuryOpts}
                  pricesPending={awaitingPrices}
                />
              );
            }}
          />
        </section>
      )}
        </>
      ) : null}
    </div>
  );
}