import type { DataIndexFile } from "./data-index.js";
import {
  nextSlateFolderDate,
  settledSlateTabLabel,
} from "./slate-tab-labels.js";
import {
  resolveViewerSlateSegment,
  viewerTimeZone,
} from "./viewer-slate.js";

export interface SlateTabDates {
  today: string;
  tomorrow: string | null;
  viewerTodayYmd: string;
  noGamesToday: boolean;
  settledTabLabel: string | null;
}

function distinctNextFolder(
  index: DataIndexFile,
  todayFolder: string,
  candidate: string | null | undefined
): string | null {
  if (candidate && candidate !== todayFolder) return candidate;
  const fromIndex = nextSlateFolderDate(index, todayFolder);
  if (fromIndex && fromIndex !== todayFolder) return fromIndex;
  const next = index.nextSlateDate;
  if (next && next !== todayFolder) return next;
  return null;
}

/** Viewer Today / next tab folder dates for DateSwitcher (independent of slate JSON on disk). */
export function resolveSlateTabDates(
  index: DataIndexFile,
  now = new Date(),
  timeZone = viewerTimeZone()
): SlateTabDates {
  const v = resolveViewerSlateSegment(index, now, timeZone);
  const tomorrowFromSegment = v.tomorrowFolder ?? index.tomorrowDate;
  const noGamesToday = v.todayFolder == null && index.dates.length > 0;
  const previousFolder = noGamesToday ? v.previousFolder : null;
  const todayResolved = v.todayFolder ?? previousFolder ?? index.todayDate;

  let tomorrowCandidate =
    (noGamesToday ? v.nextAfterViewerToday : null) ?? tomorrowFromSegment ?? null;
  if (tomorrowCandidate === todayResolved) tomorrowCandidate = null;

  const tomorrowResolved = distinctNextFolder(index, todayResolved, tomorrowCandidate);

  return {
    today: todayResolved,
    tomorrow: tomorrowResolved,
    viewerTodayYmd: v.viewerTodayYmd,
    noGamesToday,
    settledTabLabel:
      noGamesToday && previousFolder
        ? settledSlateTabLabel(previousFolder, timeZone)
        : null,
  };
}