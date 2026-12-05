import { useEffect, useMemo, useState, type ReactNode, type TouchEvent } from "react";
import { createPortal } from "react-dom";
import type { InjuryEntry, PickLeg, SlateGame } from "@lib/types";
import { legGameTipSubtitle } from "@lib/leg-game-label";
import { rungStepIndex, siblingRungs } from "@lib/leg-rungs";
import { bookieMarketLabel } from "@lib/market-label";
import { legReasonLineUi } from "../lib/leg-reason-ui";
import { legSheetRiskLines, sortLegRowBadgeTags, visibleLegReasons } from "@lib/leg-display";
import { displayLegRowTags, hasValueAtBookie } from "@lib/value-at-bookie";
import { ui } from "../lib/card-type-scale";
import { legBookieQuoteView } from "@lib/leg-bookie-quote";
import { InjuryStatusBadge, injuryStatusForPlayer } from "./InjuryStatusBadge";
import type { LiveLegView } from "@lib/live-leg";
import { LegProgress } from "./LegProgress";
import { legTitleShowsLiveDot } from "@lib/live-leg-ui";
import { bookieShortDisplayName } from "@lib/bookie-display";
import { formatBettablePrice } from "@lib/bettable-price";
import { BestLineBookieChip } from "./BestLineBookieChip";
import type { LiveGameBoard } from "@lib/live-source";
import { LegLiveGameStatus } from "./LegLiveGameStatus";
import type { OfficialLegSnapshot } from "@lib/official-card-time";
import type { ClvStoreFile } from "@lib/clv-store";
import { OVERLAY_Z } from "@lib/overlay-z-index";
import type { LegSheetOpenContext } from "@lib/leg-sheet-open";
import {
  legSheetBookieOptions,
  legSheetDefaultBookie,
  legSheetPriceAboveFair,
} from "@lib/leg-sheet-quote";
import { formatLegSheetEdgePct, legSheetEdgeVsFairPercent } from "@lib/leg-sheet-display";
import { PlayerAvatar } from "./PlayerAvatar";
import { LegSheetStats } from "./LegSheetStats";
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

const SECTION_CARD =
  "rounded-xl border border-white/[0.08] bg-white/[0.02] p-3";

type LegSheetTab = "overview" | "stats";

function defendingTeamIdForLeg(
  leg: PickLeg,
  slateGame: SlateGame | undefined
): string | undefined {
  if (!slateGame) return undefined;
  if (leg.team === slateGame.homeTeam) return slateGame.awayTeamId;
  if (leg.team === slateGame.awayTeam) return slateGame.homeTeamId;
  return undefined;
}

function HeroRungNav({
  rungs,
  activeId,
  headline,
  onSelect,
}: {
  rungs: PickLeg[];
  activeId: string;
  headline: string;
  onSelect: (leg: PickLeg) => void;
}) {
  const idx = rungs.findIndex((r) => r.id === activeId);
  const prev = idx > 0 ? rungs[idx - 1] : null;
  const next = idx >= 0 && idx < rungs.length - 1 ? rungs[idx + 1] : null;
  const showArrows = rungs.length > 1 && idx >= 0;
  return (
    <div
      className="flex items-center gap-2 min-h-[44px]"
      data-testid="leg-rung-nav"
    >
      {showArrows ? (
        <button
          type="button"
          disabled={!prev}
          aria-label="Previous rung"
          data-testid="leg-rung-prev"
          onClick={() => prev && onSelect(prev)}
          className="min-w-[44px] min-h-[44px] shrink-0 flex items-center justify-center rounded-full bg-white/[0.08] text-white/80 disabled:opacity-30 text-xl leading-none"
        >
          ‹
        </button>
      ) : (
        <span className="w-[44px] shrink-0" aria-hidden />
      )}
      <p
        className="flex-1 min-w-0 text-center text-xl sm:text-2xl font-semibold text-white leading-tight"
        data-testid="leg-sheet-headline"
      >
        {headline}
      </p>
      {showArrows ? (
        <button
          type="button"
          disabled={!next}
          aria-label="Next rung"
          data-testid="leg-rung-next"
          onClick={() => next && onSelect(next)}
          className="min-w-[44px] min-h-[44px] shrink-0 flex items-center justify-center rounded-full bg-white/[0.08] text-white/80 disabled:opacity-30 text-xl leading-none"
        >
          ›
        </button>
      ) : (
        <span className="w-[44px] shrink-0" aria-hidden />
      )}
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
  legSnapshot: _legSnapshot,
  clvStore: _clvStore = null,
}: Props) {
  const catalog = openContext?.catalog?.length ? openContext.catalog : picks;
  const quoteBookie = openContext?.quoteBookie;

  const [selectedBookie, setSelectedBookie] = useState("");
  const [dragY, setDragY] = useState(0);
  const [touchStartY, setTouchStartY] = useState<number | null>(null);
  const [touchStartX, setTouchStartX] = useState<number | null>(null);
  const [whyExpanded, setWhyExpanded] = useState(false);
  const [heroPulseKey, setHeroPulseKey] = useState(0);
  const [sheetTab, setSheetTab] = useState<LegSheetTab>("overview");

  const rungs = useMemo(() => (leg ? siblingRungs(catalog, leg) : []), [leg, catalog]);

  useEffect(() => {
    if (!leg) return;
    const def = legSheetDefaultBookie(leg, quoteBookie);
    setSelectedBookie(def?.bookie ?? "");
    setDragY(0);
    setWhyExpanded(false);
    setSheetTab("overview");
    setHeroPulseKey((k) => k + 1);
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
  const slateGame = slate?.find((g) => g.id === leg.gameId);
  const defendingTeamId = defendingTeamIdForLeg(leg, slateGame);
  const displayPrice = bookieView.displayPrice;
  const selectedLabel = selectedBookie ? bookieShortDisplayName(selectedBookie) : "";

  const allWhyLines = visibleLegReasons(modelLeg.reasons);
  const riskLines = legSheetRiskLines(modelLeg.reasons);
  const whyVisible = whyExpanded ? allWhyLines : allWhyLines.slice(0, 2);

  const valuePills = sortLegRowBadgeTags(
    displayLegRowTags(modelLeg, selectedBookie).filter(
      (t) => t === "Value" || t === "High probability"
    )
  );

  const priceAboveFair =
    displayPrice != null && displayPrice > 1
      ? legSheetPriceAboveFair(displayPrice, modelLeg.fairPrice)
      : null;

  const edgePct =
    displayPrice != null && displayPrice > 1
      ? legSheetEdgeVsFairPercent(displayPrice, modelLeg.fairPrice)
      : null;

  const headline = bookieMarketLabel(modelLeg.market, modelLeg.line);
  const bettableChipLabel =
    displayPrice != null && displayPrice > 1 && selectedLabel
      ? formatBettablePrice(selectedLabel, displayPrice, modelLeg.oddsPulledAt)
      : null;
  const showProgress =
    liveView != null &&
    liveView.state !== "pending" &&
    (liveView.state === "live" ||
      liveView.state === "won" ||
      liveView.state === "lost" ||
      liveView.state === "void");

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

  const onBookieChange = (bookie: string) => {
    setSelectedBookie(bookie);
    setHeroPulseKey((k) => k + 1);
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
        <div className="flex justify-center pt-2 sm:hidden" aria-hidden>
          <div className="w-9 h-1 bg-white/15 rounded-full" />
        </div>

        <header
          className="relative shrink-0 -mx-3 px-3 pt-1 pb-2 mb-2 bg-[#121821] border-b border-white/[0.06]"
          data-testid="leg-sheet-header"
        >
          <button
            type="button"
            onClick={onClose}
            className="absolute right-0 top-2 min-w-[44px] min-h-[44px] flex items-center justify-center text-white/50 text-lg leading-none"
            aria-label="Close"
          >
            ✕
          </button>
          <div className="flex gap-3 items-start pr-10">
            <PlayerAvatar
              name={leg.playerName}
              playerId={leg.playerId}
              headshotUrl={leg.headshotUrl}
              className="w-10 h-10 rounded-full bg-white/10 object-cover shrink-0"
            />
            <div className="flex-1 min-w-0">
              <h2 className="text-sm font-semibold text-white theme-adaptive-title leading-tight flex items-start gap-1.5">
                <span className="min-w-0 flex-1">{leg.playerName}</span>
                {legTitleShowsLiveDot(liveView) && (
                  <span
                    className="leg-title-live-dot inline-block w-1.5 h-1.5 rounded-full bg-sky-400 mt-1 shrink-0"
                    data-testid="leg-title-live-dot"
                    aria-hidden
                  />
                )}
              </h2>
              <div className="mt-1 space-y-1">
                {subtitle ? (
                  <p className="text-xs text-white/45 leading-snug">{subtitle}</p>
                ) : null}
                <LegLiveGameStatus
                  board={liveBoard}
                  slateGame={slateGame}
                  liveView={liveView}
                  className="!text-left !text-xs text-white/50"
                  reserveWhenLive={false}
                />
                {showProgress ? (
                  <LegProgress
                    view={liveView}
                    valueAtBookie={hasValueAtBookie(leg, selectedBookie)}
                    className="w-full max-w-full mt-1"
                  />
                ) : null}
                <div className="flex flex-wrap items-center gap-2">
                  <InjuryStatusBadge status={injuryStatusForPlayer(injuries, leg.playerId)} />
                  {bookieView.lineShift ? (
                    <span className="text-[10px] text-white/40">{bookieView.lineShift}</span>
                  ) : null}
                </div>
              </div>
            </div>
          </div>
        </header>

        <div
          className="flex gap-1 p-0.5 mb-2 shrink-0 rounded-lg bg-white/[0.04] border border-white/[0.06]"
          role="tablist"
          aria-label="Leg detail sections"
          data-testid="leg-sheet-tabs"
        >
          {(["overview", "stats"] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              role="tab"
              aria-selected={sheetTab === tab}
              data-testid={tab === "overview" ? "leg-sheet-tab-overview" : "leg-sheet-tab-stats"}
              className={`flex-1 min-h-[40px] rounded-md text-xs font-medium capitalize transition-colors ${
                sheetTab === tab
                  ? "bg-white/[0.12] text-white"
                  : "text-white/45 hover:text-white/70"
              }`}
              onClick={() => setSheetTab(tab)}
            >
              {tab}
            </button>
          ))}
        </div>

        {sheetTab === "overview" ? (
        <div
          className="flex flex-col min-h-0 flex-1 gap-2 overflow-hidden"
          data-testid="leg-sheet-overview"
        >
        <section
          className={`${SECTION_CARD} space-y-2 mb-0 shrink-0 leg-sheet-hero-animate`}
          data-testid="leg-sheet-hero"
          key={`hero-${leg.id}-${heroPulseKey}`}
        >
          {onSelectLeg ? (
            <HeroRungNav
              rungs={rungs}
              activeId={leg.id}
              headline={headline}
              onSelect={onSelectLeg}
            />
          ) : (
            <p
              className="text-xl sm:text-2xl font-semibold text-white text-center leading-tight"
              data-testid="leg-sheet-headline"
            >
              {headline}
            </p>
          )}

          <div
            className="flex items-end justify-between gap-3 flex-wrap"
            data-testid="leg-sheet-price-row"
          >
            <div className="min-w-0">
              {displayPrice != null && displayPrice > 1 ? (
                <>
                  <p
                    className={`text-2xl font-bold tabular-nums leading-none ${
                      priceAboveFair ? "text-price-green" : "text-red-400"
                    }`}
                    data-testid="leg-sheet-price"
                  >
                    ${displayPrice.toFixed(2)}
                  </p>
                  {bettableChipLabel ? (
                    <BestLineBookieChip label={bettableChipLabel} />
                  ) : null}
                </>
              ) : (
                <p className="text-sm text-white/45">—</p>
              )}
              {!bookieView.offered && selectedLabel ? (
                <p className="text-[10px] text-red-400/90 mt-1">Not at {selectedLabel}</p>
              ) : null}
              {valuePills.length > 0 ? (
                <div className="flex flex-wrap gap-1 mt-2">
                  {valuePills.map((pill) => (
                    <span key={pill} className={`${ui.badge} !text-[10px]`}>
                      {pill}
                    </span>
                  ))}
                </div>
              ) : null}
            </div>
            {edgePct != null ? (
              <p
                className={`shrink-0 text-xs font-medium tabular-nums px-2.5 py-1 rounded-full ${
                  edgePct > 0
                    ? "bg-price-green/15 text-price-green"
                    : edgePct < 0
                      ? "bg-red-400/15 text-red-400"
                      : "bg-white/10 text-white/55"
                }`}
                data-testid="leg-sheet-edge-pill"
              >
                {formatLegSheetEdgePct(edgePct)} vs fair
              </p>
            ) : null}
          </div>
          {bookieOptions.length > 1 ? (
            <label className="sr-only" htmlFor="leg-bookie">
              Bookmaker
            </label>
          ) : null}
          {bookieOptions.length > 1 ? (
            <select
              id="leg-bookie"
              value={selectedBookie}
              onChange={(e) => onBookieChange(e.target.value)}
              className="w-full min-h-[40px] bg-white/[0.06] border border-white/[0.08] rounded-lg px-2 py-1.5 text-xs text-white outline-none"
              data-testid="leg-sheet-bookie-select"
            >
              {bookieOptions.map((o) => (
                <option key={o.bookie} value={o.bookie} className="bg-[#121821]">
                  {bookieShortDisplayName(o.bookie)} — ${o.price.toFixed(2)}
                </option>
              ))}
            </select>
          ) : null}
        </section>

        {allWhyLines.length > 0 ? (
          <section
            className={`${SECTION_CARD} mb-0 min-h-0 flex-1 overflow-hidden`}
            data-testid="leg-sheet-why"
          >
            <p className="text-[10px] font-medium text-white/50 uppercase tracking-wide mb-1.5">
              Why
            </p>
            <ul className="space-y-1 text-[11px] leading-snug">
              {whyVisible.map((line, i) => {
                const uiLine = legReasonLineUi(line);
                const emphasise = i === 0 && !whyExpanded;
                return (
                  <li
                    key={line}
                    className={`${uiLine.className} ${emphasise ? "font-medium text-white/85" : ""}`}
                  >
                    {uiLine.prefix}
                    {line}
                  </li>
                );
              })}
            </ul>
            {allWhyLines.length > 2 && !whyExpanded ? (
              <button
                type="button"
                className="mt-1 min-h-[36px] text-xs text-sky-400/90"
                onClick={() => setWhyExpanded(true)}
                data-testid="leg-sheet-why-more"
              >
                Show more
              </button>
            ) : null}
          </section>
        ) : null}

        {riskLines.length > 0 ? (
          <section
            className={`${SECTION_CARD} mb-0 shrink-0 overflow-hidden`}
            data-testid="leg-sheet-risks"
          >
            <p className="text-[10px] font-medium text-white/50 uppercase tracking-wide mb-1">
              Risks
            </p>
            <ul className="space-y-0.5 text-[10px] text-white/45 line-clamp-2">
              {riskLines.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </section>
        ) : null}
        </div>
        ) : (
          <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain -mx-1 px-1">
            <LegSheetStats leg={leg} modelLeg={modelLeg} defendingTeamId={defendingTeamId} />
          </div>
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
        className="absolute inset-0 bg-black/55 backdrop-blur-sm"
        aria-label="Close leg details"
        onClick={onClose}
      />
      <div className="absolute inset-x-0 bottom-0 sm:inset-0 sm:flex sm:items-center sm:justify-center pointer-events-none sm:p-4">
        <div className="w-full max-w-phone sm:max-w-[560px] pointer-events-auto">{children}</div>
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
      className="w-full border-t sm:border border-white/[0.08] shadow-[0_-8px_40px_rgba(0,0,0,0.45)] sm:shadow-2xl sm:rounded-2xl overflow-hidden"
      style={{ backgroundColor: "#121821" }}
      onClick={(e) => e.stopPropagation()}
    >
      <div
        className="rounded-t-[20px] sm:rounded-2xl px-3 pt-1 pb-3 max-h-[min(844px,100dvh)] sm:max-h-[min(92vh,760px)] h-[min(844px,100dvh)] sm:h-auto overflow-hidden overflow-x-hidden flex flex-col w-full leg-sheet-panel-390"
        style={{ transform: dragY ? `translateY(${dragY}px)` : undefined }}
        data-testid="leg-sheet-panel"
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
      >
        {children}
      </div>
    </div>
  );
}