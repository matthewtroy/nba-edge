import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { injuryWhatsNewItems } from "@lib/injuries-whats-new";
import { viewerTimeZone } from "@lib/viewer-slate";
import type { DataBundle } from "./useData";
import {
  buildInjuriesTabSeenSnapshot,
  injuriesTabScopeKey,
  readInjuriesTabSeenSnapshot,
  unseenInjuryHighlights,
  writeInjuriesTabSeenSnapshot,
  type InjuryPanelContext,
  type UnseenInjuryHighlight,
} from "@lib/injuries-tab-seen";
import {
  logsByPlayerFromCache,
  namesByPlayerFromCache,
  positionsByPlayerFromCache,
  teamPlayerIdsByTeamFromCache,
} from "@lib/game-log-cache-ui";

function panelContextFromBundles(input: {
  today: DataBundle;
  next: DataBundle;
  tomorrowDate: string | null;
  todayDate: string;
  now: Date;
}): InjuryPanelContext {
  const includeNext =
    !!input.tomorrowDate &&
    input.tomorrowDate !== input.todayDate &&
    !input.next.loading;
  return {
    todayDate: input.todayDate,
    tomorrowDate: input.tomorrowDate,
    today: {
      slate: input.today.slate,
      injuries: input.today.injuries,
      injuriesAtTip: input.today.meta.injuriesAtTip,
      picks: input.today.picks,
    },
    next: includeNext
      ? {
          slate: input.next.slate,
          injuries: input.next.injuries,
          injuriesAtTip: input.next.meta.injuriesAtTip,
          picks: input.next.picks,
        }
      : null,
    now: input.now,
    logsByPlayer: logsByPlayerFromCache(input.today.gameLogCache),
    teamPlayerIdsByTeam: teamPlayerIdsByTeamFromCache(input.today.gameLogCache),
    namesByPlayer: namesByPlayerFromCache(input.today.gameLogCache),
    positionByPlayer: positionsByPlayerFromCache(input.today.gameLogCache),
  };
}

export function useInjuriesTabUnseen(input: {
  today: DataBundle;
  next: DataBundle;
  todayDate: string;
  tomorrowDate: string | null;
  injuriesTabOpen: boolean;
}) {
  const now = useMemo(() => new Date(), []);
  const scopeKey = injuriesTabScopeKey(input.todayDate, input.tomorrowDate);
  const ctx = useMemo(
    () =>
      panelContextFromBundles({
        today: input.today,
        next: input.next,
        tomorrowDate: input.tomorrowDate,
        todayDate: input.todayDate,
        now,
      }),
    [input.today, input.next, input.tomorrowDate, input.todayDate, now]
  );

  const [snapshot, setSnapshot] = useState(() => readInjuriesTabSeenSnapshot(scopeKey));

  useEffect(() => {
    setSnapshot(readInjuriesTabSeenSnapshot(scopeKey));
  }, [scopeKey]);

  const highlights = useMemo(
    () => unseenInjuryHighlights(snapshot, ctx),
    [snapshot, ctx]
  );
  const count = highlights.length;

  const highlightByKey = useMemo(() => {
    const map = new Map<string, UnseenInjuryHighlight>();
    for (const row of highlights) map.set(row.injuryKey, row);
    return map;
  }, [highlights]);

  const markSeen = useCallback(() => {
    const next = buildInjuriesTabSeenSnapshot(scopeKey, ctx);
    writeInjuriesTabSeenSnapshot(next);
    setSnapshot(next);
  }, [scopeKey, ctx]);

  const wasOpenRef = useRef(false);
  useEffect(() => {
    if (input.injuriesTabOpen) {
      wasOpenRef.current = true;
      return;
    }
    if (wasOpenRef.current) {
      markSeen();
      wasOpenRef.current = false;
    }
  }, [input.injuriesTabOpen, markSeen]);

  const timeZone = viewerTimeZone();
  const whatsNew = useMemo(
    () => injuryWhatsNewItems(highlights, ctx, timeZone),
    [highlights, ctx, timeZone]
  );

  return { count, highlights, highlightByKey, whatsNew, markSeen };
}