import type { DataIndexFile } from "./data-index.js";
import type { OfficialCardFile } from "./official-card-time.js";
import { isForwardPreviewSlate } from "./slate-preview.js";
import { indexSlatePublished } from "./slate-viewer-official.js";

const PUBLISHED_FOR_GAME_DAY = new Set(["official", "locked_at_tip"]);

/** Published card stays the Picks slate until the next official Sydney publish (`nextPublishAt`). */
export function picksFolderUntilNextPublish(
  index: DataIndexFile | null | undefined,
  now = new Date()
): string | null {
  if (!index?.nextPublishAt) return null;
  const nextMs = Date.parse(index.nextPublishAt);
  if (!Number.isFinite(nextMs) || now.getTime() >= nextMs) return null;
  const published = index.dates
    .filter((d) => PUBLISHED_FOR_GAME_DAY.has(d.status))
    .sort((a, b) => a.date.localeCompare(b.date));
  return published.length ? published[published.length - 1]!.date : null;
}

export function shouldShowSlateBuildingScreen(opts: {
  index: DataIndexFile | null;
  slateDate: string;
  todayDate: string;
  slateEmpty: boolean;
  officialCard: OfficialCardFile | null;
  officialInUse: boolean;
  noGamesToday?: boolean;
  previewSlate?: boolean;
  /** Date on the viewer’s “next” tab (usually tomorrow’s folder). */
  nextSlateDate?: string | null;
}): boolean {
  const {
    index,
    slateDate,
    todayDate,
    slateEmpty,
    officialCard,
    officialInUse,
    noGamesToday,
    previewSlate,
    nextSlateDate,
  } = opts;
  if (!index) return false;

  if (indexSlatePublished(index, slateDate)) {
    return false;
  }

  if (
    nextSlateDate &&
    slateDate === nextSlateDate &&
    !officialInUse
  ) {
    return true;
  }

  if (
    officialCard?.publishedAt &&
    officialCard.slateDate === slateDate &&
    (officialInUse || Boolean(officialCard.legSnapshots && Object.keys(officialCard.legSnapshots).length))
  ) {
    return false;
  }

  if (noGamesToday && slateDate === todayDate && officialInUse) {
    return false;
  }

  if (previewSlate && !officialInUse) return true;

  if (isForwardPreviewSlate(index, slateDate, slateEmpty)) return true;

  if (slateDate !== todayDate && !officialInUse && slateEmpty) return true;

  if (noGamesToday && slateDate === todayDate && !officialInUse) {
    if (index.dates.some((d) => d.date === todayDate)) return false;
    return Boolean(index.nextPublishAt || index.games?.length);
  }

  if (slateEmpty && !officialCard && index.nextPublishAt && slateDate === todayDate) {
    return true;
  }

  return false;
}