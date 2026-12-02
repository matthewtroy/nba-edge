import { useEffect, useMemo, useState } from "react";
import type { GradedProjectionLeg } from "@lib/graded-leg";
import type { MultiBet, PickLeg, SlateGame } from "@lib/types";
import {
  LIVE_POLL_MS,
  createEspnDirectProvider,
  stableSnapshotKey,
  subscribeLiveSource,
  type LiveSourceSnapshot,
} from "@lib/live-source";
import { liveBetViewsForMultis, liveViewsForLegs } from "@lib/live-tracking";
import type { LiveBetView } from "@lib/live-bet";
import type { LiveLegView } from "@lib/live-leg";

export interface LiveTrackingState {
  snapshot: LiveSourceSnapshot | null;
  legViews: Map<string, LiveLegView>;
  betViews: Map<string, LiveBetView>;
  error?: string;
}

export type LiveTrackingMaps = Pick<LiveTrackingState, "legViews" | "betViews">;

export function useLiveTracking(
  slateDate: string,
  slate: SlateGame[],
  legs: PickLeg[],
  multis: MultiBet[],
  enabled = true,
  gradedLegs?: GradedProjectionLeg[] | null
): LiveTrackingState {
  const [snapshot, setSnapshot] = useState<LiveSourceSnapshot | null>(null);
  const [error, setError] = useState<string | undefined>();

  const gameIds = useMemo(() => slate.map((g) => g.id), [slate]);

  useEffect(() => {
    if (!enabled || !slateDate || !gameIds.length) return;
    const provider = createEspnDirectProvider();
  const unsub = subscribeLiveSource({
      provider,
      slateGames: slate,
      gameIds,
      pollMs: LIVE_POLL_MS,
      onSnapshot: (snap) => {
        setSnapshot(snap);
        setError(undefined);
      },
      onError: (e) => {
        setError(e instanceof Error ? e.message : "Live fetch failed");
      },
    });
    return unsub;
  }, [enabled, slateDate, gameIds.join("|")]);

  const snapshotKey = snapshot ? stableSnapshotKey(snapshot) : "";
  const legViews = useMemo(
    () =>
      liveViewsForLegs(legs, slate, snapshot, {
        slateDate,
        gradedLegs: gradedLegs ?? undefined,
      }),
    [legs, slate, snapshotKey, snapshot, slateDate, gradedLegs]
  );
  const betViews = useMemo(
    () => liveBetViewsForMultis(multis, legViews),
    [multis, legViews]
  );

  return { snapshot, legViews, betViews, error };
}