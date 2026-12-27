import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { InjuryEntry, MultiBet, PickLeg, ReasonAtTipSnapshot, SlateGame } from "@lib/types";
import type { OfficialLegSnapshot } from "@lib/official-card-time";
import type { ClvStoreFile } from "@lib/clv-store";
import type { LiveLegView } from "@lib/live-leg";
import type { LiveBetView } from "@lib/live-bet";
import type { LiveSourceSnapshot } from "@lib/live-source";
import { multiCardLiveBorderClass } from "@lib/live-leg-ui";
import { legStatesForMulti } from "@lib/live-tracking";
import { BetProgress } from "./BetProgress";
import { FEED_BOOKIES, isFeedBookie } from "@lib/card-bookie";
import { MultiLegRow } from "./MultiLegRow";
import type { LegTapHandler } from "@lib/leg-sheet-open";
import { renderMultiCardCopyText } from "@lib/multi-card-text";
import {
  useMultiBookieSelect,
  type MultiBookieStorageScope,
} from "../hooks/useMultiBookieSelect";
import { BookieBottomSheet } from "./BookieBottomSheet";
import type { CaptureMultiCardShareInput } from "../lib/share-multi-image";
import { useShareMultiPngCache } from "../hooks/useShareMultiPngCache";
import {
  ShareMultiFallbackSheet,
  sharePngFile,
} from "./ShareMultiFallbackSheet";
import { gameStartTimeSydney } from "@lib/sydney";
import { multiCardTitle, type MultiCardTitleOptions } from "@lib/multi-combined";
import { legPriceAtBookieWithCatalog } from "@lib/single-bookie";
import { useMultiLegEdits } from "../hooks/useMultiLegEdits";
import { ErrorBoundary } from "./ErrorBoundary";
import { useCrossGameSelection } from "../hooks/useCrossGameSelection";
import { CrossGameChips } from "./CrossGameChips";
import { ui } from "../lib/card-type-scale";
import { MultiCardHeader } from "./MultiCardHeader";
import { formatGameOddsAge } from "@lib/odds-freshness-ui";
import {
  feedBookieOptionsForMulti,
  formatFeedBookieOptionLabel,
} from "@lib/feed-bookie-options";
import type { BookiePriceOpts } from "@lib/single-bookie";
import { multiCardBookieHeaderLabel } from "@lib/multi-card-bookie-header";
import { slateMatchupAbbrev } from "@lib/team-abbrev";
import { formatLiveGameScoreboardLine } from "@lib/live-game-status";
import { officialStakeUnits } from "@lib/pricing-config";
import { tierCardShellClass } from "@lib/tier-materials";
import { cardShellTierForLegs } from "@lib/card-tier";

interface Props {
  multi: MultiBet;
  picksById: Map<string, PickLeg>;
  injuries: InjuryEntry[];
  slate?: SlateGame[];
  preferredBookie?: string;
  lockedBookie?: string;
  publishedAt?: string;
  oddsLastPulled?: string;
  discordCopy?: boolean;
  fairOnly?: boolean;
  oddsNote?: string;
  hideBookieSelect?: boolean;
  officialDisplayOnly?: boolean;
  liveCatalog?: PickLeg[];
  compact?: boolean;
  slateDate?: string;
  bookieStorageScope?: MultiBookieStorageScope;
  republishedAt?: string;
  onLegTap: LegTapHandler;
  onCopy: (text: string) => void;
  onShareError?: (message: string) => void;
  /** Draft admin preview — hide share until publish. */
  disableShare?: boolean;
  /** Off-screen PNG — hides Copy/Share/bookie chevron; keeps header bookie line */
  shareCapture?: boolean;
  legViews?: Map<string, LiveLegView>;
  liveBetView?: LiveBetView;
  liveSnapshot?: LiveSourceSnapshot | null;
  reasonsAtTip?: ReasonAtTipSnapshot[];
  legReasonInjuryOpts?: import("@lib/leg-row-reasons").LegRowReasonOpts;
  legSnapshots?: Record<string, OfficialLegSnapshot>;
  clvStore?: ClvStoreFile | null;
}

export const FORBIDDEN_MULTI_CARD_STRINGS = [
  "~1 in",
  "Stake",
  "My (",
  "legs @",
  "Bookie:",
  "Best mix",
  "Copy betslip",
  "Small slate",
  "cross-book",
  "Best across books",
  "Best multi odds",
  "once",
  "take at",
  "Take at",
] as const;

export function multiCardPlainText(multi: MultiBet, legs: PickLeg[] = []): string {
  return legs.length ? renderMultiCardCopyText(multi, legs) : multi.label;
}

export function MultiCard({
  multi,
  picksById,
  injuries,
  preferredBookie,
  lockedBookie,
  publishedAt,
  discordCopy = false,
  fairOnly = false,
  oddsNote,
  hideBookieSelect = false,
  officialDisplayOnly = false,
  liveCatalog,
  compact = true,
  onLegTap,
  onCopy,
  slate,
  oddsLastPulled,
  slateDate,
  bookieStorageScope = "today",
  republishedAt,
  disableShare = false,
  shareCapture = false,
  legViews,
  liveBetView: liveBetViewProp,
  liveSnapshot,
  reasonsAtTip,
  legReasonInjuryOpts,
  legSnapshots,
  clvStore = null,
}: Props) {
  const cardRef = useRef<HTMLElement>(null);
  const [bookieSheetOpen, setBookieSheetOpen] = useState(false);
  const allPicks = Array.from(picksById.values());
  const { resolveLeg, swapLeg, resetLeg, isEdited } = useMultiLegEdits(multi, allPicks);
  const legsAll = multi.legs
    .map((id) => resolveLeg(id))
    .filter(Boolean) as PickLeg[];
  const crossSel = useCrossGameSelection(multi, legsAll, slate, slateDate);
  const legs =
    multi.type === "crossGameSgm" ? crossSel.filteredLegs : legsAll;

  const titleOpts: MultiCardTitleOptions = {
    fairOnly: fairOnly || multi.type === "q1Multi",
    fairOnlyNote: oddsNote,
  };

  const priceCatalog = officialDisplayOnly && liveCatalog?.length ? liveCatalog : allPicks;
  const priceOpts: BookiePriceOpts | undefined =
    multi.type === "longshot" ? { allowNearest: false } : undefined;
  const { bookie, select, total } = useMultiBookieSelect(
    multi,
    legs,
    preferredBookie,
    officialDisplayOnly ? undefined : lockedBookie,
    priceCatalog,
    officialDisplayOnly ? lockedBookie : undefined,
    priceOpts,
    bookieStorageScope
  );
  const feedOptions = feedBookieOptionsForMulti(legs, priceCatalog, priceOpts);
  const rawBook = bookie ?? lockedBookie ?? multi.bestBookie;
  const displayBook = isFeedBookie(rawBook) ? rawBook : bookie ?? multi.bestBookie;

  const { headline, subline, cardBookie, fairOnly: titleFairOnly, takeAtTotal } = multiCardTitle(
    multi,
    legs,
    titleOpts
  );
  const showFairOnly = titleFairOnly || (hideBookieSelect && !shareCapture);

  const legBookie = showFairOnly ? "" : displayBook ?? cardBookie;

  const displayTitle = headline.includes(" @ ")
    ? headline.slice(0, headline.indexOf(" @ "))
    : headline;
  const missingAtBookie =
    legBookie && !showFairOnly
      ? legs.filter(
          (l) =>
            legPriceAtBookieWithCatalog(l, legBookie, priceCatalog, priceOpts) ==
            null
        ).length
      : 0;
  const headerTotal = showFairOnly
    ? takeAtTotal
    : missingAtBookie > 0
      ? undefined
      : total ?? undefined;
  const stakeUnits =
    multi.stakeUnits ??
    officialStakeUnits(multi.type, headerTotal ?? multi.bestBookieTotal ?? multi.combinedTakeAt);
  const pricedAtBookie = legs.length - missingAtBookie;
  const liveBetView = liveBetViewProp;
  const betLegStates = legStatesForMulti(multi, legViews);
  const liveBorder = multiCardLiveBorderClass(liveBetView);
  const liveBoardByGame = new Map(
    (liveSnapshot?.games ?? []).map((g) => [g.gameId, g] as const)
  );
  const headerBookie = showFairOnly
    ? undefined
    : multiCardBookieHeaderLabel({
        legBookie: legBookie || undefined,
        pricedCount: pricedAtBookie,
        legCount: legs.length,
        displayBook,
        fallback: cardBookie ?? subline,
        showFairOnly,
      });

  const bookieOptions = feedOptions.map((row) => ({
    value: row.bookie,
    label: formatFeedBookieOptionLabel(row),
  }));

  const captureInput = useMemo((): CaptureMultiCardShareInput | null => {
    if (shareCapture || disableShare || !legs.length) return null;
    return {
      multi,
      picksById,
      injuries,
      slate,
      preferredBookie: legBookie || preferredBookie,
      lockedBookie,
      publishedAt,
      oddsLastPulled,
      discordCopy,
      fairOnly,
      oddsNote,
      hideBookieSelect: hideBookieSelect || showFairOnly,
      officialDisplayOnly,
      liveCatalog,
      compact,
      slateDate,
      bookieStorageScope,
      republishedAt,
      shareLegs: legs,
      legViews,
      liveBetView,
      liveSnapshot,
    };
  }, [
    shareCapture,
    disableShare,
    legs,
    multi,
    picksById,
    injuries,
    slate,
    legBookie,
    preferredBookie,
    lockedBookie,
    publishedAt,
    oddsLastPulled,
    discordCopy,
    fairOnly,
    oddsNote,
    hideBookieSelect,
    showFairOnly,
    officialDisplayOnly,
    liveCatalog,
    compact,
    slateDate,
    bookieStorageScope,
    republishedAt,
    legViews,
    liveBetView,
    liveSnapshot,
  ]);

  const liveRefresh = Boolean(liveBetView || (legViews && legViews.size > 0));
  const { blob: shareBlob, runCapture } = useShareMultiPngCache(
    captureInput,
    !shareCapture && !disableShare,
    liveRefresh,
    undefined
  );

  const [fallbackBlob, setFallbackBlob] = useState<Blob | null>(null);
  const [fallbackOpen, setFallbackOpen] = useState(false);

  const shareCopyText = useMemo(
    () => renderMultiCardCopyText(multi, legs, legBookie || undefined, titleOpts),
    [multi, legs, legBookie, titleOpts]
  );

  const openFallback = useCallback((b: Blob | null) => {
    setFallbackBlob(b);
    setFallbackOpen(true);
  }, []);

  const shareImage = useCallback(() => {
    if (shareBlob) {
      void sharePngFile(shareBlob, multi.label).then((outcome) => {
        if (outcome === "fallback") openFallback(shareBlob);
      });
      return;
    }
    openFallback(null);
    void runCapture(false, false).then((b) => {
      if (b) setFallbackBlob(b);
    });
  }, [shareBlob, multi.label, openFallback, runCapture]);

  useEffect(() => {
    if (fallbackOpen && !fallbackBlob && shareBlob) {
      setFallbackBlob(shareBlob);
    }
  }, [fallbackOpen, fallbackBlob, shareBlob]);

  const displayCardTier =
    legs.length && legBookie ? cardShellTierForLegs(legs, legBookie) : null;

  return (
    <section
      ref={cardRef}
      className={`relative ${ui.card} ${compact ? "" : ""} ${liveBorder} ${tierCardShellClass(displayCardTier)}`}
      data-live-bet-state={liveBetView?.state}
      data-card-tier={displayCardTier ?? undefined}
      data-tier-static={shareCapture ? "" : undefined}
    >
      <MultiCardHeader
        title={displayTitle}
        total={headerTotal}
        bookie={headerBookie}
        pulledAt={legs.find((leg) => leg.oddsPulledAt)?.oddsPulledAt}
        stakeUnits={stakeUnits}
        cardTier={displayCardTier}
      />
      <BetProgress
        legStates={betLegStates}
        betView={liveBetView}
        compact={compact}
        className="mt-0.5"
      />

      {multi.type === "crossGameSgm" && !shareCapture && (
        <CrossGameChips
          chips={crossSel.chips}
          enabled={crossSel.enabled}
          onToggle={crossSel.toggle}
        />
      )}

      <div
        className={`${ui.legRowsStack} -mx-4`}
        data-testid="multi-card-leg-rows"
      >
        {multi.type === "crossGameSgm" ? (
          <CrossLegGroups
            multi={multi}
            slate={slate}
            crossSel={crossSel}
            resolveLeg={resolveLeg}
            legBookie={legBookie}
            showFairOnly={showFairOnly}
            injuries={injuries}
            allPicks={allPicks}
            isEdited={isEdited}
            onLegTap={onLegTap}
            swapLeg={swapLeg}
            resetLeg={resetLeg}
            compact={compact}
            oddsFallbackIso={oddsLastPulled}
            legViews={legViews}
            liveBoardByGame={liveBoardByGame}
          />
        ) : (
          multi.legs.map((anchorId) => {
            const leg = resolveLeg(anchorId);
            if (!leg) {
              return (
                <p key={anchorId} className="text-sm text-white/50 py-2">
                  This bet couldn&apos;t be displayed
                </p>
              );
            }
            return (
              <ErrorBoundary key={anchorId} name={`leg-${anchorId}`}>
                <MultiLegRow
                  leg={leg}
                  injuries={injuries}
                  picks={allPicks}
                  catalog={priceCatalog}
                  slate={slate}
                  bookie={legBookie}
                  priceOpts={priceOpts}
                  fairPriceInSlot={showFairOnly}
                  edited={isEdited(anchorId)}
                  compact={compact}
                  onSwap={() => swapLeg(anchorId)}
                  onReset={() => resetLeg(anchorId)}
                  onTap={onLegTap}
                  liveView={legViews?.get(anchorId)}
                  liveBoard={liveBoardByGame.get(leg.gameId)}
                  reasonsAtTip={reasonsAtTip}
                  legReasonInjuryOpts={legReasonInjuryOpts}
                  legSnapshot={legSnapshots?.[anchorId]}
                  clvStore={clvStore}
                />
              </ErrorBoundary>
            );
          })
        )}
      </div>

      {!shareCapture && (
        <footer className="mt-2 space-y-2" data-testid="multi-card-footer">
          {!showFairOnly &&
            !hideBookieSelect &&
            (!lockedBookie || officialDisplayOnly) && (
              <>
                <button
                  type="button"
                  className="w-full py-2 px-2.5 text-xs text-left text-white/70 bg-white/[0.04] rounded-lg hover:bg-white/[0.06] transition-colors"
                  data-testid="multi-card-bookie-row"
                  onClick={() => setBookieSheetOpen(true)}
                  aria-label={officialDisplayOnly ? "Preview bookie prices" : "Bookie"}
                >
                  {displayBook
                    ? formatFeedBookieOptionLabel(
                        feedOptions.find((r) => r.bookie === displayBook) ?? {
                          bookie: displayBook,
                          missing: missingAtBookie,
                          complete: missingAtBookie === 0,
                          total,
                        }
                      )
                    : "Select bookie"}
                  <span className="float-right text-white/35">▾</span>
                </button>
                <BookieBottomSheet
                  open={bookieSheetOpen}
                  title={officialDisplayOnly ? "Preview bookie" : "Bookie"}
                  options={bookieOptions}
                  value={displayBook ?? ""}
                  onSelect={select}
                  onClose={() => setBookieSheetOpen(false)}
                />
              </>
            )}
          <div className="flex gap-2" data-share-ui="actions">
            <button
              type="button"
              className={ui.copyBtn}
              onClick={() =>
                onCopy(
                  renderMultiCardCopyText(multi, legs, legBookie || undefined, titleOpts)
                )
              }
            >
              {discordCopy ? "Copy for Discord" : "Copy"}
            </button>
            {!disableShare ? (
              <button
                type="button"
                className={ui.copyBtn}
                data-testid="multi-card-share-btn"
                onClick={shareImage}
              >
                Share
              </button>
            ) : null}
          </div>
        </footer>
      )}
      <ShareMultiFallbackSheet
        open={fallbackOpen}
        blob={fallbackBlob}
        title={multi.label}
        copyText={shareCopyText}
        onCopyText={() => onCopy(shareCopyText)}
        onClose={() => setFallbackOpen(false)}
        onShareAgain={() => {
          if (fallbackBlob) {
            void sharePngFile(fallbackBlob, multi.label).then((outcome) => {
              if (outcome === "shared") setFallbackOpen(false);
            });
            return;
          }
          void runCapture(false, false).then((b) => {
            if (!b) return;
            setFallbackBlob(b);
            void sharePngFile(b, multi.label).then((outcome) => {
              if (outcome === "shared") setFallbackOpen(false);
            });
          });
        }}
      />
    </section>
  );
}

function CrossLegGroups({
  multi,
  slate,
  crossSel,
  resolveLeg,
  legBookie,
  showFairOnly,
  injuries,
  allPicks,
  isEdited,
  onLegTap,
  swapLeg,
  resetLeg,
  compact,
  oddsFallbackIso,
  legViews,
  liveBoardByGame,
}: {
  multi: MultiBet;
  slate?: SlateGame[];
  crossSel: ReturnType<typeof useCrossGameSelection>;
  resolveLeg: (id: string) => PickLeg | undefined;
  legBookie: string;
  showFairOnly: boolean;
  injuries: InjuryEntry[];
  allPicks: PickLeg[];
  isEdited: (id: string) => boolean;
  onLegTap: LegTapHandler;
  swapLeg: (id: string) => void;
  resetLeg: (id: string) => void;
  compact: boolean;
  oddsFallbackIso?: string;
  legViews?: Map<string, LiveLegView>;
  liveBoardByGame: Map<string, import("@lib/live-source").LiveGameBoard>;
}) {
  const order = slate?.length
    ? slate.map((g) => g.id)
    : [...new Set(multi.legs.map((id) => resolveLeg(id)?.gameId).filter(Boolean))];
  const byGame = new Map<string, { anchorId: string; leg: PickLeg }[]>();
  for (const anchorId of multi.legs) {
    const leg = resolveLeg(anchorId);
    if (!leg || !crossSel.enabled.has(leg.gameId)) continue;
    const arr = byGame.get(leg.gameId) ?? [];
    arr.push({ anchorId, leg });
    byGame.set(leg.gameId, arr);
  }

  let first = true;
  return (
    <>
      {order.map((gameId) => {
        if (!gameId) return null;
        const rows = byGame.get(gameId);
        if (!rows?.length) return null;
        const game = slate?.find((g) => g.id === gameId);
        const matchup = game
          ? slateMatchupAbbrev(game)
          : rows[0]?.leg.team ?? "Game";
        const time = game ? gameStartTimeSydney(game) : "";
        const blowout =
          game?.spread != null && Math.abs(game.spread) >= 9;
        const board = gameId ? liveBoardByGame.get(gameId) : undefined;
        const block = (
          <MotionBlock
            key={gameId}
            spacingTop={!first}
            matchup={matchup}
            time={time}
            legCount={rows.length}
            blowout={blowout}
            liveStatus={
              board && game ? formatLiveGameScoreboardLine(board, game) ?? undefined : undefined
            }
            rows={rows}
            injuries={injuries}
            allPicks={allPicks}
            slate={slate}
            legBookie={legBookie}
            showFairOnly={showFairOnly}
            isEdited={isEdited}
            compact={compact}
            onLegTap={onLegTap}
            swapLeg={swapLeg}
            resetLeg={resetLeg}
            gameId={gameId}
            oddsFallbackIso={oddsFallbackIso}
            catalog={allPicks}
            legViews={legViews}
            liveBoard={board}
          />
        );
        first = false;
        return block;
      })}
    </>
  );
}

function MotionBlock(props: {
  spacingTop: boolean;
  matchup: string;
  time: string;
  legCount: number;
  blowout: boolean;
  liveStatus?: string;
  rows: { anchorId: string; leg: PickLeg }[];
  injuries: InjuryEntry[];
  allPicks: PickLeg[];
  slate?: SlateGame[];
  legBookie: string;
  showFairOnly: boolean;
  isEdited: (id: string) => boolean;
  compact: boolean;
  onLegTap: LegTapHandler;
  swapLeg: (id: string) => void;
  resetLeg: (id: string) => void;
  gameId: string;
  oddsFallbackIso?: string;
  catalog: PickLeg[];
  legViews?: Map<string, LiveLegView>;
  liveBoard?: import("@lib/live-source").LiveGameBoard;
}) {
  const oddsAge =
    props.gameId && props.catalog.length
      ? formatGameOddsAge(props.catalog, props.gameId, props.oddsFallbackIso)
      : undefined;
  return (
    <div className={props.spacingTop ? "" : ""} data-testid="cross-sgm-group">
      <div className="px-4 pb-0.5">
      <MotionGroupHeader
        matchup={props.matchup}
        time={props.time}
        legCount={props.legCount}
        blowout={props.blowout}
        oddsAge={oddsAge}
        liveStatus={props.liveStatus}
      />
      </div>
      {props.rows.map(({ anchorId, leg }) => (
        <ErrorBoundary key={anchorId} name={`leg-${anchorId}`}>
          <MultiLegRow
            leg={leg}
            injuries={props.injuries}
            picks={props.allPicks}
            catalog={props.allPicks}
            slate={props.slate}
            bookie={props.legBookie}
            fairPriceInSlot={props.showFairOnly}
            edited={props.isEdited(anchorId)}
            hideGameLine
            compact={props.compact}
            onSwap={() => props.swapLeg(anchorId)}
            onReset={() => props.resetLeg(anchorId)}
            onTap={props.onLegTap}
            liveView={props.legViews?.get(anchorId)}
            liveBoard={props.liveBoard}
            lineMovement={false}
          />
        </ErrorBoundary>
      ))}
    </div>
  );
}

function MotionGroupHeader({
  matchup,
  time,
  legCount,
  blowout,
  oddsAge,
  liveStatus,
}: {
  matchup: string;
  time: string;
  legCount: number;
  blowout: boolean;
  oddsAge?: string;
  liveStatus?: string;
}) {
  return (
    <div className="flex items-baseline justify-between gap-2 mb-1 px-0">
      <p className="text-[13px] font-semibold text-white theme-adaptive-title truncate">
        {matchup}
        {liveStatus ? (
          <span
            className="text-sky-400/90 font-normal text-[11px] ml-1.5 tabular-nums"
            data-testid="sgm-group-live-score"
          >
            {liveStatus}
          </span>
        ) : null}
        {oddsAge ? (
          <span className="text-white/40 font-normal text-[11px] ml-1.5">
            {oddsAge}
          </span>
        ) : null}
      </p>
      <p className="text-[11px] text-white/45 theme-adaptive-muted shrink-0 text-right">
        {time ? `${time} · ` : ""}
        SGM · {legCount}
        {legCount === 1 ? (
          <span className="text-amber-400/80 ml-1" data-testid="cross-sgm-one-leg">
            · no 2nd leg
          </span>
        ) : null}
        {blowout ? (
          <span className="text-red-400 ml-1">Blowout</span>
        ) : null}
      </p>
    </div>
  );
}