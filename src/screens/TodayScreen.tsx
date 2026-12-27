import { useMemo } from "react";
import type { DataBundle } from "../hooks/useData";
import type { LiveTrackingState } from "../hooks/useLiveTracking";
import { liveMultiKey } from "@lib/live-tracking";
import type { MultiType, PickLeg } from "@lib/types";
import type { LegTapHandler } from "@lib/leg-sheet-open";
import { MultiCard } from "../components/MultiCard";
import { LongshotNotBuiltCard } from "../components/LongshotNotBuiltCard";
import { BestSgmHomeCard } from "../components/BestSgmHomeCard";
import { DateSwitcher } from "../components/DateSwitcher";
import { TomorrowSlateTease } from "../components/TomorrowSlateTease";
import { slateHasFeedOdds, slateOddsAvailabilityNote } from "@lib/slate-odds-ui";
import { picksByIdFromOfficialSnapshots } from "@lib/official-leg-snapshot";
import { injuriesForBadges } from "@lib/injury-display";
import { cachedLegRowReasonInjuryOpts } from "../lib/leg-reason-opts-cache";
import { adminDraftPreviewActive } from "@lib/admin-draft-preview";
import { shouldShowSlateBuildingScreen } from "@lib/slate-building-mode";
import { viewerUsesOfficialCard } from "@lib/slate-viewer-official";
import { DraftPreviewBanner } from "../components/DraftPreviewBanner";
import { useAdminMode } from "../hooks/useAdminMode";
import { AdminOpsStrip } from "../components/AdminOpsStrip";
import { BreakingAnglesPanel } from "../components/BreakingAnglesPanel";
const ORDER = [
  "mainPlay",
  "booster",
  "doubleUp",
  "boostSgm",
  "q1Multi",
  "longshot",
] as const;

interface Props {
  data: DataBundle;
  slateDate: string;
  todayDate: string;
  tomorrowDate: string | null;
  viewerTodayYmd: string;
  noGamesToday?: boolean;
  settledTabLabel?: string | null;
  viewerTimeZone?: string;
  onIndexRefreshed?: (index: import("@lib/data-index").DataIndexFile) => void;
  onSlateDateChange: (d: string) => void;
  onLegTap: LegTapHandler;
  onCopy: (t: string) => void;
  onShareError: (message: string) => void;
  showQ1: boolean;
  showLongshots: boolean;
  myBookie?: string;
  liveTracking: LiveTrackingState;
  viewerEmail?: string | null;
}

export function TodayScreen({
  data,
  slateDate,
  todayDate,
  tomorrowDate,
  viewerTodayYmd,
  viewerTimeZone,
  noGamesToday,
  settledTabLabel,
  onIndexRefreshed,
  onSlateDateChange,
  onLegTap,
  onCopy,
  onShareError,
  showQ1,
  showLongshots,
  myBookie,
  liveTracking,
  viewerEmail,
}: Props) {
  const official = data.officialCard;
  const useOfficial = viewerUsesOfficialCard({
    index: data.index,
    officialCard: official,
    slateDate,
    slateTipDate: data.meta.slateTipDate ?? official?.slateDate,
  });

  const picksById = useOfficial
    ? picksByIdFromOfficialSnapshots(official!.legSnapshots, data.picks)
    : new Map(data.picks.map((p) => [p.id, p]));

  const displayMultis = useOfficial && official ? official.multis : data.multis;
  const headerOddsPull =
    official?.oddsLastPulled && useOfficial
      ? official.oddsLastPulled
      : data.meta.oddsLastPulled;
  const oddsForCard = headerOddsPull;
  const publishedAt = official?.publishedAt ?? official?.lockedAt;
  const republishedAt = official?.republishedAt;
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

  const slateFairOnly = !slateHasFeedOdds(data.picks);
  const slateOddsNote = slateOddsAvailabilityNote(data.meta, data.picks);

  const legSnapshots = useOfficial && official?.legSnapshots ? official.legSnapshots : undefined;
  const clvStore = data.clvStore;

  const longshotNotBuiltReason = useMemo(() => {
    if (!showLongshots) return null;
    if (displayMultis.some((m) => m.type === "longshot")) return null;
    const fromJson = data.multisNotBuilt?.find((n) => n.type === "longshot");
    return fromJson?.reason ?? null;
  }, [showLongshots, displayMultis, data.multisNotBuilt]);

  const multis = useMemo(
    () =>
      [...displayMultis]
        .filter((m) => {
          if (m.type === "crossGameSgm") return false; // retired
          if (m.type === "longshot" && !showLongshots) return false;
          if (m.type === "q1Multi" && !showQ1) return false;
          return true;
        })
        .sort((a, b) => {
          const ai = ORDER.indexOf(a.type as (typeof ORDER)[number]);
          const bi = ORDER.indexOf(b.type as (typeof ORDER)[number]);
          return (ai < 0 ? 999 : ai) - (bi < 0 ? 999 : bi);
        }),
    [displayMultis, showLongshots, showQ1]
  );

  const building = shouldShowSlateBuildingScreen({
    index: data.index,
    slateDate,
    todayDate,
    slateEmpty: !data.slate.length,
    officialCard: official,
    officialInUse: useOfficial,
    noGamesToday,
    previewSlate: data.previewSlate,
    nextSlateDate: tomorrowDate,
  });
  const isAdmin = useAdminMode(viewerEmail);
  const adminDraftPreview = adminDraftPreviewActive({
    isAdmin,
    officialInUse: useOfficial,
    building,
  });

  return (
    <div className="pb-24">
      <div className="mb-3">
        <DateSwitcher
          todayDate={todayDate}
          viewerTodayYmd={viewerTodayYmd}
          nextSlateDate={tomorrowDate}
          selected={slateDate}
          onSelect={onSlateDateChange}
          viewerTimeZone={viewerTimeZone}
          firstTabLabel={settledTabLabel}
        />
      </div>

      {adminDraftPreview ? (
        <DraftPreviewBanner
          index={data.index}
          publishSkipReason={data.meta.publishSkipReason}
          officialReportUnapplied={data.meta.officialReportUnapplied}
          draftScoutedAt={data.meta.draftCard?.scoutedAt}
        />
      ) : null}

      {isAdmin ? <BreakingAnglesPanel angles={data.breakingAngles ?? []} /> : null}
      {isAdmin ? <AdminOpsStrip data={data} /> : null}

      {building && !adminDraftPreview ? (
        <TomorrowSlateTease
          index={data.index}
          slateDate={slateDate}
          todayDate={todayDate}
          viewerTodayYmd={viewerTodayYmd}
          viewerTimeZone={viewerTimeZone}
          slateEmpty={!data.slate.length}
          slate={data.slate}
          officialCard={official}
          officialInUse={useOfficial}
          noGamesToday={noGamesToday}
          previewSlate={data.previewSlate}
          nextSlateDate={tomorrowDate}
          onIndexRefreshed={onIndexRefreshed}
        />
      ) : (
        (building && adminDraftPreview) || !building
          ? (
            <>
            {longshotNotBuiltReason ? (
              <LongshotNotBuiltCard reason={longshotNotBuiltReason} />
            ) : null}
            {multis.map((m) => {
              const multiType = m.type as MultiType | string;
              const cardFairOnly =
                multiType === "q1Multi" || (slateFairOnly && multiType !== "q1Multi");
              const previewAsPublished = adminDraftPreview && !cardFairOnly;
              if (m.type === "boostSgm") {
                return (
                  <BestSgmHomeCard
                    key={`${m.type}-${m.legs.join()}`}
                    officialMulti={m}
                    data={data}
                    legSnapshots={legSnapshots}
                    clvStore={clvStore}
                    picksById={picksById}
                    injuries={badgeInjuries}
                    slate={data.slate}
                    myBookie={myBookie}
                    fairOnly={cardFairOnly}
                    slateOddsNote={slateOddsNote}
                    useOfficial={useOfficial}
                    publishedAt={useOfficial ? publishedAt : undefined}
                    republishedAt={useOfficial ? republishedAt : undefined}
                    slateDate={data.meta.slateTipDate ?? slateDate}
                    oddsLastPulled={oddsForCard}
                    adminDraftPreview={adminDraftPreview}
                    previewAsPublished={previewAsPublished}
                    onLegTap={onLegTap}
                    onCopy={onCopy}
                    onShareError={onShareError}
                    liveTracking={liveTracking}
                    reasonsAtTip={data.meta.reasonsAtTip}
                  />
                );
              }
              return (
                <MultiCard
                  key={`${m.type}-${m.variant ?? ""}-${m.legs.join()}`}
                  multi={m}
                  picksById={picksById}
                  injuries={badgeInjuries}
                  slate={data.slate}
                  compact
                  preferredBookie={myBookie}
                  lockedBookie={
                    previewAsPublished || (useOfficial && !cardFairOnly)
                      ? m.bestBookie
                      : undefined
                  }
                  publishedAt={useOfficial ? publishedAt : undefined}
                  republishedAt={useOfficial ? republishedAt : undefined}
                  slateDate={data.meta.slateTipDate ?? slateDate}
                  officialDisplayOnly={previewAsPublished || (useOfficial && !cardFairOnly)}
                  hideBookieSelect={
                    m.type === "q1Multi" || (slateFairOnly && !useOfficial && !previewAsPublished)
                  }
                  oddsLastPulled={oddsForCard}
                  fairOnly={cardFairOnly}
                  oddsNote={m.type === "q1Multi" ? undefined : slateOddsNote}
                  discordCopy={useOfficial}
                  disableShare={adminDraftPreview}
                  liveCatalog={data.picks}
                  onLegTap={onLegTap}
                  onCopy={onCopy}
                  onShareError={onShareError}
                  legViews={liveTracking.legViews}
                  liveBetView={liveTracking.betViews.get(liveMultiKey(m))}
                  liveSnapshot={liveTracking.snapshot}
                  reasonsAtTip={data.meta.reasonsAtTip}
                  legReasonInjuryOpts={legReasonInjuryOpts}
                  legSnapshots={legSnapshots}
                  clvStore={clvStore}
                />
              );
            })}
            </>
          )
          : null
      )}
    </div>
  );
}