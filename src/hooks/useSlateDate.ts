import { useCallback, useEffect, useMemo, useState } from "react";
import type { DataIndexFile } from "@lib/data-index";
import { resolveSlateTabDates, slateTabDateAllowed } from "@lib/slate-tab-dates";
import { picksFolderUntilNextPublish } from "@lib/slate-building-mode";
import {
  localDateFromIso,
  viewerTimeZone,
} from "@lib/viewer-slate";

const STORAGE_KEY = "nba-edge-slate-date";

export function weekdayShort(ymd: string, timeZone = viewerTimeZone()): string {
  const noon =
    ymd.length >= 10
      ? new Date(`${ymd}T12:00:00Z`)
      : new Date();
  return noon.toLocaleDateString("en-AU", { timeZone, weekday: "short" });
}

function storageAllowedDate(
  index: DataIndexFile,
  date: string,
  tabs: { today: string; tomorrow: string | null }
): boolean {
  return slateTabDateAllowed(index, date, tabs);
}

export function useSlateDate(index: DataIndexFile | null) {
  const timeZone = viewerTimeZone();
  const [clock, setClock] = useState(0);

  const bump = useCallback(() => setClock((c) => c + 1), []);

  useEffect(() => {
    const onVis = () => {
      if (document.visibilityState === "visible") bump();
    };
    window.addEventListener("focus", bump);
    document.addEventListener("visibilitychange", onVis);
    const id = window.setInterval(bump, 60_000);
    return () => {
      window.removeEventListener("focus", bump);
      document.removeEventListener("visibilitychange", onVis);
      window.clearInterval(id);
    };
  }, [bump]);

  const viewerSegment = useMemo(() => {
    if (!index) {
      return {
        today: "",
        tomorrow: null as string | null,
        viewerTodayYmd: "",
        noGamesToday: false,
        settledTabLabel: null as string | null,
      };
    }
    return resolveSlateTabDates(index, new Date(), timeZone);
  }, [index, timeZone, clock]);

  const defaultPick =
    (index ? picksFolderUntilNextPublish(index) : null) ||
    viewerSegment.today ||
    index?.defaultDate ||
    "";

  const [date, setDateState] = useState(defaultPick);

  useEffect(() => {
    if (!index?.todayDate) return;
    const tabs = {
      today: viewerSegment.today,
      tomorrow: viewerSegment.tomorrow,
    };
    const stored = sessionStorage.getItem(STORAGE_KEY);
    if (stored && storageAllowedDate(index, stored, tabs)) {
      setDateState(stored);
      return;
    }
    setDateState(defaultPick);
  }, [
    index?.updatedAt,
    index?.defaultDate,
    index?.todayDate,
    index?.dates,
    index?.nextSlateDate,
    defaultPick,
    viewerSegment.today,
    viewerSegment.tomorrow,
  ]);

  const setDate = useCallback((d: string) => {
    setDateState(d);
    sessionStorage.setItem(STORAGE_KEY, d);
  }, []);

  return {
    date,
    setDate,
    segment: {
      today: viewerSegment.today,
      tomorrow: viewerSegment.tomorrow,
      viewerTodayYmd: viewerSegment.viewerTodayYmd,
    },
    noGamesToday: viewerSegment.noGamesToday,
    settledTabLabel: viewerSegment.settledTabLabel ?? null,
    timeZone,
    defaultDate: index?.defaultDate ?? "",
    slateLocalLabel: (folderDate: string) => {
      const entry = index?.dates.find((d) => d.date === folderDate);
      if (entry?.firstTipIso) {
        return localDateFromIso(entry.firstTipIso, timeZone);
      }
      return folderDate;
    },
  };
}