import { useMemo, useState } from "react";
import type { PickLeg, InjuryEntry, SlateGame } from "@lib/types";
import type { DataBundle } from "../hooks/useData";
import type { LiveTrackingState } from "../hooks/useLiveTracking";
import { buildAngleBoard } from "@lib/angle-board";
import { buildAngleFirstContext } from "@lib/angle-first-official";
import type { LegTapHandler } from "@lib/leg-sheet-open";
import { PickLegRow } from "./PickLegRow";
import { injuriesForBadges } from "@lib/injury-display";
import { ui } from "../lib/card-type-scale";
import type { ReasonAtTipSnapshot } from "@lib/types";
import { enrichLegStrengthOnPicks } from "@lib/leg-strength";
import { cachedLegRowReasonInjuryOpts } from "../lib/leg-reason-opts-cache";

type Props = {
  data: DataBundle;
  slateDate: string;
  myBookie: string;
  onLegTap: LegTapHandler;
  reasonsAtTip?: ReasonAtTipSnapshot[];
  pricesPending?: boolean;
  liveTracking?: LiveTrackingState;
};

export function AngleBoard({
  data,
  slateDate,
  myBookie,
  onLegTap,
  reasonsAtTip,
  pricesPending = false,
  liveTracking,
}: Props) {
  const [stat, setStat] = useState("");
  const [rule, setRule] = useState("");

  const boardData = useMemo(() => {
    const picks = structuredClone(data.picks);
    const ctx = buildAngleFirstContext({
      picks,
      injuries: data.injuries,
    });
    enrichLegStrengthOnPicks({
      picks,
      injuries: data.injuries,
      ctx,
      slateDate,
    });
    return { picks, ctx };
  }, [data.picks, data.injuries, slateDate]);

  const rows = useMemo(
    () =>
      buildAngleBoard({
        picks: boardData.picks,
        injuries: data.injuries,
        ctx: boardData.ctx,
        slateDate,
        filterStat: stat || undefined,
        filterRule: rule || undefined,
      }),
    [boardData, data.injuries, slateDate, stat, rule]
  );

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

  const legsById = useMemo(() => {
    const m = new Map<string, PickLeg>();
    for (const p of boardData.picks) m.set(p.id, p);
    return m;
  }, [boardData.picks]);

  return (
    <section className="mb-5" data-testid="angle-board">
      <div className="flex items-baseline justify-between gap-2 mb-2">
        <h2 className="text-sm font-semibold text-white/90">Angle board</h2>
        <span className="text-[10px] text-white/40">{rows.length} legs</span>
      </div>
      <div className="flex flex-wrap gap-2 mb-3">
        <label className="text-[10px] text-white/45 flex items-center gap-1">
          Stat
          <select
            className="bg-white/10 rounded px-1 py-0.5 text-[10px]"
            data-testid="angle-board-filter-stat"
            value={stat}
            onChange={(e) => setStat(e.target.value)}
          >
            <option value="">All</option>
            {[
              ["pts", "pts"],
              ["reb", "reb"],
              ["ast", "ast"],
              ["3pm", "3pm"],
              ["dd", "Double-double"],
              ["td", "Triple-double"],
            ].map(([m, label]) => (
              <option key={m} value={m}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label className="text-[10px] text-white/45 flex items-center gap-1">
          Rule
          <select
            className="bg-white/10 rounded px-1 py-0.5 text-[10px]"
            data-testid="angle-board-filter-rule"
            value={rule}
            onChange={(e) => setRule(e.target.value)}
          >
            <option value="">All</option>
            {["R1", "R2", "R3", "R4", "R6", "R7"].map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </label>
      </div>
      <section
        className={`${ui.card} overflow-hidden ${ui.legRowsStack} !p-0 !pt-0`}
        data-testid="angle-board-leg-list"
      >
        {rows.slice(0, 80).map((row) => {
          const leg = legsById.get(row.legId);
          if (!leg) return null;
          const liveView = liveTracking?.legViews.get(leg.id);
          const board = liveTracking?.snapshot?.games.find(
            (g) => g.gameId === leg.gameId
          );
          const trackPlaceholder =
            !liveView && board != null && board.phase !== "scheduled";
          return (
            <div key={row.legId} className="relative">
              <PickLegRow
                leg={leg}
                injuries={badgeInjuries}
                slate={data.slate as SlateGame[]}
                myBookie={myBookie}
                onTap={onLegTap}
                liveView={liveView}
                liveBoard={board}
                trackPlaceholder={trackPlaceholder}
                reasonsAtTip={reasonsAtTip}
                legReasonInjuryOpts={legReasonInjuryOpts}
                pricesPending={pricesPending}
                hideRuleChip
              />
            </div>
          );
        })}
      </section>
    </section>
  );
}