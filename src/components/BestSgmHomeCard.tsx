import { useMemo } from "react";
import type { DataBundle } from "../hooks/useData";
import type { OfficialLegSnapshot } from "@lib/official-card-time";
import type { ClvStoreFile } from "@lib/clv-store";
import type { LiveTrackingState } from "../hooks/useLiveTracking";
import type { InjuryEntry, MultiBet, PickLeg, ReasonAtTipSnapshot, SlateGame } from "@lib/types";
import type { LegTapHandler } from "@lib/leg-sheet-open";
import { MultiCard } from "./MultiCard";
import {
  pickBestSgmFromTab,
  type BestSgmHomeRangeId,
} from "@lib/best-sgm-picker";
import { gameSgmAsMulti } from "@lib/games-sgm-ui";
import { DEFAULT_MIN_EDGE } from "@lib/multi-combined";
import { useBestSgmHomeRange } from "../hooks/useBestSgmHomeRange";
import { liveMultiKey } from "@lib/live-tracking";

interface Props {
  officialMulti: MultiBet;
  data: DataBundle;
  legSnapshots?: Record<string, OfficialLegSnapshot>;
  clvStore?: ClvStoreFile | null;
  picksById: Map<string, PickLeg>;
  injuries: InjuryEntry[];
  slate: SlateGame[];
  myBookie?: string;
  fairOnly: boolean;
  slateOddsNote?: string;
  useOfficial: boolean;
  publishedAt?: string;
  republishedAt?: string;
  slateDate?: string;
  oddsLastPulled?: string;
  adminDraftPreview: boolean;
  previewAsPublished: boolean;
  onLegTap: LegTapHandler;
  onCopy: (text: string) => void;
  onShareError: (message: string) => void;
  liveTracking: LiveTrackingState;
  reasonsAtTip?: ReasonAtTipSnapshot[];
}

export function BestSgmHomeCard({
  officialMulti,
  data,
  legSnapshots,
  clvStore = null,
  picksById,
  injuries,
  slate,
  myBookie,
  fairOnly,
  slateOddsNote,
  useOfficial,
  publishedAt,
  republishedAt,
  slateDate,
  oddsLastPulled,
  adminDraftPreview,
  previewAsPublished,
  onLegTap,
  onCopy,
  onShareError,
  liveTracking,
  reasonsAtTip,
}: Props) {
  const { rangeId, setRangeId, range, ranges } = useBestSgmHomeRange();

  const rangePick = useMemo(() => {
    if (rangeId === "best") return null;
    return pickBestSgmFromTab(slate, data.picks, DEFAULT_MIN_EDGE, data.picks, {
      oddsMin: range.oddsMin,
      oddsMax: range.oddsMax,
      minLegs: range.minLegs,
    });
  }, [data.picks, range.minLegs, range.oddsMax, range.oddsMin, rangeId, slate]);

  const displayMulti = useMemo(() => {
    if (rangeId === "best" || !rangePick) return officialMulti;
  const alt = gameSgmAsMulti(rangePick.card, rangePick.game, data.picks);
    return { ...alt, type: "boostSgm" as const, label: officialMulti.label };
  }, [data.picks, officialMulti, rangeId, rangePick]);

  const emptyRange = rangeId !== "best" && !rangePick;

  return (
    <div className="mb-4" data-testid="best-sgm-home-card">
      <div
        className="flex rounded-full border border-white/20 overflow-hidden text-[11px] mb-2 w-fit"
        data-testid="best-sgm-range-toggle"
      >
        {ranges.map((r) => (
          <button
            key={r.id}
            type="button"
            onClick={() => setRangeId(r.id as BestSgmHomeRangeId)}
            className={`px-3 py-1.5 ${
              rangeId === r.id ? "bg-white/15 text-white" : "text-white/55"
            }`}
          >
            {r.label}
          </button>
        ))}
      </div>
      {emptyRange ? (
        <p className="text-sm text-white/55 px-1" data-testid="best-sgm-range-empty">
          No SGM in this range tonight
        </p>
      ) : (
        <MultiCard
          multi={displayMulti}
          picksById={picksById}
          injuries={injuries}
          slate={slate}
          compact
          preferredBookie={myBookie}
          lockedBookie={
            previewAsPublished || (useOfficial && !fairOnly)
              ? displayMulti.bestBookie
              : undefined
          }
          publishedAt={useOfficial ? publishedAt : undefined}
          republishedAt={useOfficial ? republishedAt : undefined}
          slateDate={slateDate}
          officialDisplayOnly={previewAsPublished || (useOfficial && !fairOnly)}
          hideBookieSelect={fairOnly && !useOfficial && !previewAsPublished}
          oddsLastPulled={oddsLastPulled}
          fairOnly={fairOnly}
          oddsNote={slateOddsNote}
          discordCopy={useOfficial}
          disableShare={adminDraftPreview}
          liveCatalog={data.picks}
          onLegTap={onLegTap}
          onCopy={onCopy}
          onShareError={onShareError}
          legViews={liveTracking.legViews}
          liveBetView={liveTracking.betViews.get(liveMultiKey(displayMulti))}
          liveSnapshot={liveTracking.snapshot}
          reasonsAtTip={reasonsAtTip}
          legSnapshots={legSnapshots}
          clvStore={clvStore}
        />
      )}
    </div>
  );
}