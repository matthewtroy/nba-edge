import { useEffect, useMemo, useState, type ReactNode, type TouchEvent } from "react";
import { createPortal } from "react-dom";
import type { InjuryEntry, PickLeg, SlateGame } from "@lib/types";
import { legGameTipSubtitle } from "@lib/leg-game-label";
import { rungStepIndex, siblingRungs } from "@lib/leg-rungs";
import { marketLabel } from "../utils/format";
import { legReasonLineUi } from "../lib/leg-reason-ui";
import { sortLegRowBadgeTags, visibleLegReasons } from "@lib/leg-display";
import { displayLegRowTags, hasValueAtBookie } from "@lib/value-at-bookie";
import { ui } from "../lib/card-type-scale";
import { legBookieQuoteView } from "@lib/leg-bookie-quote";
import { InjuryStatusBadge, injuryStatusForPlayer } from "./InjuryStatusBadge";
import type { LiveLegView } from "@lib/live-leg";
import { LegProgress } from "./LegProgress";
import { legTitleShowsLiveDot } from "@lib/live-leg-ui";
import { classifyLegTier, normalizeLegTier } from "@lib/leg-tier";
import { tierLegTitleLineClass } from "@lib/tier-materials";
import { bookieShortDisplayName } from "@lib/bookie-display";
import type { LiveGameBoard } from "@lib/live-source";
import { LegLiveGameStatus } from "./LegLiveGameStatus";
import type { OfficialLegSnapshot } from "@lib/official-card-time";
import type { ClvStoreFile } from "@lib/clv-store";
import { legLineMovement } from "@lib/clv-leg-display";
import { LineMovementBadge } from "./LineMovementBadge";
import { OVERLAY_Z } from "@lib/overlay-z-index";
import type { LegSheetOpenContext } from "@lib/leg-sheet-open";
import {
  legSheetBookieOptions,
  legSheetDefaultBookie,
  legSheetPriceAboveFair,
} from "@lib/leg-sheet-quote";
import { formatSydneyDdMmFromYmd } from "@lib/leg-sheet-date";

interface Props {
  leg: PickLeg | null;
  picks?: PickLeg[];
  slate?: SlateGame[];
  injuries?: InjuryEntry[];
  openContext?: LegSheetOpenContext;
  onClose: () => void;
  onSelectLeg?: (leg: PickLeg) => void;
  liveView?: LiveLegView;
  liveBoard?: LiveGameBoard;
  legSnapshot?: OfficialLegSnapshot;
  clvStore?: ClvStoreFile | null;
}

const CHART_PX = 220;
const BAR_AREA_PX = 168;

function LastTenBarChart({
  ticks,
  values,
  opponents,
  dates,
  line,
}: {
  ticks: ("hit" | "miss" | "na")[];
  values?: (number | null)[];
  opponents?: string[];
  dates?: string[];
  line: number;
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
    BAR_AREA_PX - Math.max(8, Math.round((line / maxVal) * BAR_AREA_PX));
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
        style={{ height: `${BAR_AREA_PX}px` }}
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
            barAreaPx={BAR_AREA_PX}
          />
        ))}
      </div>
      {opp.length > 0 ? (
        <div className="flex gap-0.5 sm:gap-1 mt-1.5">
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

function RungNav({
  rungs,
  activeId,
  onSelect,
}: {
  rungs: PickLeg[];
  activeId: string;
  onSelect: (leg: PickLeg) => void;
}) {
  const idx = rungs.findIndex((r) => r.id === activeId);
  if (rungs.length <= 1 || idx < 0) return null;
  const prev = idx > 0 ? rungs[idx - 1] : null;
  const next = idx < rungs.length - 1 ? rungs[idx + 1] : null;
  return (
    <div
      className="flex items-center justify-between gap-2 mt-2"
      data-testid="leg-rung-nav"
    >
      <button
        type="button"
        disabled={!prev}
        aria-label="Previous rung"
        data-testid="leg-rung-prev"
        onClick={() => prev && onSelect(prev)}
        className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full bg-white/[0.08] text-white/80 disabled:opacity-30"
      >
        ‹
      </button>
      <span className="text-xs text-white/50 tabular-nums">
        {marketLabel(rungs[idx]!.market, rungs[idx]!.line)}
      </span>
      <button
        type="button"
        disabled={!next}
        aria-label="Next rung"
        data-testid="leg-rung-next"
        onClick={() => next && onSelect(next)}
        className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full bg-white/[0.08] text-white/80 disabled:opacity-30"
      >
        ›
      </button>
    </div>
  );
}

export function LegSheet({
  leg,
  picks = [],
  slate,
  injuries = [],
  openContext,
  onClose,
  onSelectLeg,
  liveView,
  liveBoard,
  legSnapshot,
  clvStore = null,
}: Props) {
  const catalog = openContext?.catalog?.length ? openContext.catalog : picks;
  const quoteBookie = openContext?.quoteBookie;

  const [selectedBookie, setSelectedBookie] = useState("");
  const [dragY, setDragY] = useState(0);
  const [touchStartY, setTouchStartY] = useState<number | null>(null);
  const [touchStartX, setTouchStartX] = useState<number | null>(null);

  const rungs = useMemo(() => (leg ? siblingRungs(catalog, leg) : []), [leg, catalog]);

  useEffect(() => {
    if (!leg) return;
    const def = legSheetDefaultBookie(leg, quoteBookie);
    setSelectedBookie(def?.bookie ?? "");
    setDragY(0);
  }, [leg, quoteBookie]);

  useEffect(() => {
    if (!leg) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [leg]);

  const bookieView = useMemo(
    () =>
      leg && selectedBookie
        ? legBookieQuoteView(leg, selectedBookie, catalog)
        : leg
          ? legBookieQuoteView(leg, quoteBookie ?? "", catalog)
          : null,
    [leg, selectedBookie, catalog, quoteBookie]
  );

  const bookieOptions = useMemo(() => (leg ? legSheetBookieOptions(leg) : []), [leg]);

  if (!leg || !bookieView) return null;
  const modelLeg = bookieView.modelLeg;
  const subtitle = slate ? legGameTipSubtitle(leg, slate) : null;
  const last10 =
    leg.recentTenVsLine ??
    modelLeg.recentTenVsLine ??
    modelLeg.recentVsLine ??
    leg.recentVsLine ??
    [];
  const last10Vals = modelLeg.lastTenStatValues ?? leg.lastTenStatValues;
  const last10Opponents =
    modelLeg.lastTenOpponentAbbrevs ?? leg.lastTenOpponentAbbrevs;
  const last10Dates = modelLeg.lastTenGameDates ?? leg.lastTenGameDates;
  const slateGame = slate?.find((g) => g.id === leg.gameId);
  const displayPrice = bookieView.displayPrice;
  const selectedLabel = selectedBookie ? bookieShortDisplayName(selectedBookie) : "";

  const whyLines = visibleLegReasons(modelLeg.reasons).slice(0, 4);
  const tierBookie = selectedBookie || modelLeg.bestBookie || undefined;
  const legTier = leg.legTier ? normalizeLegTier(leg.legTier) : classifyLegTier(modelLeg, tierBookie);
  const legNameClass = tierLegTitleLineClass(legTier);

  const movement = legLineMovement(legSnapshot, modelLeg, clvStore, {
    shownBookie: selectedBookie || undefined,
  });

  const valuePills = sortLegRowBadgeTags(
    displayLegRowTags(modelLeg, selectedBookie).filter(
      (t) => t === "Value" || t === "High probability"
    )
  );

  const priceAboveFair =
    displayPrice != null && displayPrice > 1
      ? legSheetPriceAboveFair(displayPrice, modelLeg.fairPrice)
      : null;

  const onTouchStart = (e: TouchEvent) => {
    setTouchStartY(e.touches[0].clientY);
    setTouchStartX(e.touches[0].clientX);
  };
  const onTouchMove = (e: TouchEvent) => {
    if (touchStartY == null) return;
    const dy = e.touches[0].clientY - touchStartY;
    if (dy > 0) setDragY(dy);
  };
  const onTouchEnd = (e: TouchEvent) => {
    if (touchStartX != null && onSelectLeg && rungs.length > 1) {
      const endX = e.changedTouches[0]?.clientX ?? touchStartX;
      const dx = endX - touchStartX;
      const idx = rungStepIndex(rungs, leg);
      if (Math.abs(dx) > 56 && Math.abs(dx) > Math.abs(dragY)) {
        if (dx < 0 && idx < rungs.length - 1) onSelectLeg(rungs[idx + 1]!);
        if (dx > 0 && idx > 0) onSelectLeg(rungs[idx - 1]!);
      }
    }
    if (dragY > 80) onClose();
    setDragY(0);
    setTouchStartY(null);
    setTouchStartX(null);
  };

  if (typeof document === "undefined") return null;
  const portalTarget = document.body;

  return createPortal(
    <MotionOverlay onClose={onClose}>
      <MotionPanel
        dragY={dragY}
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
      >
        <MotionHandleRow onClose={onClose} />

        <header className="min-h-[56px] pr-8 flex flex-col justify-center">
          <h2
            className="text-base font-semibold text-white theme-adaptive-title leading-tight flex items-start gap-1.5"
            data-leg-tier={legTier && legTier !== "none" ? legTier : undefined}
          >
            <span className={`min-w-0 flex-1 ${legNameClass}`}>{leg.playerName}</span>
            {legTitleShowsLiveDot(liveView) && (
              <span
                className="leg-title-live-dot inline-block w-1.5 h-1.5 rounded-full bg-sky-400 mt-1 shrink-0"
                data-testid="leg-title-live-dot"
                aria-hidden
              />
            )}
          </h2>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 mt-1">
            <LegProgress
              view={liveView}
              valueAtBookie={hasValueAtBookie(leg, selectedBookie)}
              className="w-full max-w-[220px]"
            />
            <InjuryStatusBadge status={injuryStatusForPlayer(injuries, leg.playerId)} />
          </div>
          <p className="text-sm text-white/55 mt-0.5">
            {marketLabel(modelLeg.market, modelLeg.line)}
          </p>
          {bookieView.lineShift && (
            <p className="text-[11px] text-white/45 mt-0.5">{bookieView.lineShift}</p>
          )}
          {subtitle && <p className="text-[11px] text-white/40 mt-0.5">{subtitle}</p>}
          <LegLiveGameStatus
            board={liveBoard}
            slateGame={slateGame}
            liveView={liveView}
            className="mt-1"
            reserveWhenLive={false}
          />
        </header>

        {onSelectLeg && (
          <RungNav rungs={rungs} activeId={leg.id} onSelect={onSelectLeg} />
        )}

        <section
          className="mt-3 grid grid-cols-2 gap-3 items-start border-b border-white/[0.06] pb-3"
          data-testid="leg-sheet-price-row"
        >
          <div className="min-w-0">
            <dt className="text-white/35 text-[11px]">Price</dt>
            {displayPrice != null && displayPrice > 1 ? (
              <dd
                className={`text-lg font-bold tabular-nums leading-tight ${
                  priceAboveFair ? "text-price-green" : "text-red-400"
                }`}
                data-testid="leg-sheet-price"
              >
                ${displayPrice.toFixed(2)}
              </dd>
            ) : (
              <dd className="text-sm text-white/45">—</dd>
            )}
            {valuePills.length > 0 && (
              <div className="flex flex-wrap gap-1 mt-1">
                {valuePills.map((pill) => (
                  <span key={pill} className={ui.badge}>
                    {pill}
                  </span>
                ))}
              </div>
            )}
            {!bookieView.offered && selectedLabel && (
              <p className="text-[10px] text-red-400/90 mt-1">Not at {selectedLabel}</p>
            )}
          </div>
          <div>
            <dt className="text-white/35 text-[11px]">Fair</dt>
            <dd className="font-medium tabular-nums text-price-green text-lg leading-tight">
              ${modelLeg.fairPrice.toFixed(2)}
            </dd>
            {movement ? (
              <div className="mt-1">
                <LineMovementBadge badge={movement} testId="leg-sheet-line-movement" />
              </div>
            ) : null}
          </div>
        </section>

        {bookieOptions.length > 0 && (
          <section className="mt-3" data-testid="leg-sheet-bookie-select">
            <label className="block text-[11px] text-white/45 mb-1" htmlFor="leg-bookie">
              Bookie
            </label>
            <select
              id="leg-bookie"
              value={selectedBookie}
              onChange={(e) => setSelectedBookie(e.target.value)}
              className="w-full bg-white/[0.06] border border-white/[0.08] rounded-xl px-3 py-2.5 text-sm text-white outline-none"
            >
              {bookieOptions.map((o) => (
                <option key={o.bookie} value={o.bookie} className="bg-[#121821]">
                  {bookieShortDisplayName(o.bookie)} — ${o.price.toFixed(2)}
                </option>
              ))}
            </select>
          </section>
        )}

        {last10.length > 0 && (
          <section className="mt-4">
            <p className="text-[11px] text-white/45 mb-2">Last 10</p>
            <div
              className="relative min-h-[220px] sm:min-h-[240px]"
              style={{ minHeight: `${CHART_PX}px` }}
            >
              <LastTenBarChart
                ticks={last10}
                values={last10Vals}
                opponents={last10Opponents}
                dates={last10Dates}
                line={modelLeg.line}
              />
            </div>
          </section>
        )}

        {whyLines.length > 0 && (
          <section className="mt-4 space-y-1.5">
            <p className="text-[11px] text-white/45">Why</p>
            {whyLines.map((line) => {
              const uiLine = legReasonLineUi(line);
              return (
                <p key={line} className={uiLine.className}>
                  {uiLine.prefix}
                  {line}
                </p>
              );
            })}
          </section>
        )}
      </MotionPanel>
    </MotionOverlay>,
    portalTarget
  );
}

function MotionOverlay({
  children,
  onClose,
}: {
  children: ReactNode;
  onClose: () => void;
}) {
  return (
    <div
      className="fixed inset-0 pointer-events-auto"
      style={{ zIndex: OVERLAY_Z.sheet }}
      role="dialog"
      aria-modal="true"
      data-testid="leg-sheet"
    >
      <button
        type="button"
        className="absolute inset-0 bg-black/60"
        aria-label="Close leg details"
        onClick={onClose}
      />
      <div className="absolute inset-x-0 bottom-0 flex justify-center pointer-events-none">
        <div className="w-full max-w-phone pointer-events-auto">{children}</div>
      </div>
    </div>
  );
}

function MotionPanel({
  children,
  dragY,
  onTouchStart,
  onTouchMove,
  onTouchEnd,
}: {
  children: ReactNode;
  dragY: number;
  onTouchStart: (e: React.TouchEvent) => void;
  onTouchEnd: (e: React.TouchEvent) => void;
  onTouchMove: (e: React.TouchEvent) => void;
}) {
  return (
    <div
      className="w-full border-t border-white/[0.08] shadow-[0_-8px_40px_rgba(0,0,0,0.45)]"
      style={{ backgroundColor: "#121821" }}
      onClick={(e) => e.stopPropagation()}
    >
      <div
        className="rounded-t-[20px] px-4 pt-1 pb-6 max-h-[80vh] overflow-y-auto overscroll-contain w-full"
        style={{ transform: dragY ? `translateY(${dragY}px)` : undefined }}
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
      >
        {children}
      </div>
    </div>
  );
}

function MotionHandleRow({ onClose }: { onClose: () => void }) {
  return (
    <div className="relative flex justify-center pt-1 pb-3">
      <div className="w-9 h-1 bg-white/15 rounded-full" aria-hidden />
      <button
        type="button"
        onClick={onClose}
        className="absolute right-0 top-0 p-2 text-white/45 text-lg leading-none"
        aria-label="Close"
      >
        ✕
      </button>
    </div>
  );
}