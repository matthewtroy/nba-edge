import { useMemo, useState } from "react";
import type { PickLeg } from "@lib/types";
import type { DataBundle } from "../hooks/useData";
import { buildAngleBoard } from "@lib/angle-board";
import { buildAngleFirstContext } from "@lib/angle-first-official";
import type { LegTapHandler } from "@lib/leg-sheet-open";

type Props = {
  data: DataBundle;
  slateDate: string;
  onLegTap: LegTapHandler;
};

export function AngleBoard({ data, slateDate, onLegTap }: Props) {
  const [stat, setStat] = useState("");
  const [rule, setRule] = useState("");
  const ctx = useMemo(
    () =>
      buildAngleFirstContext({
        picks: data.picks,
        injuries: data.injuries,
      }),
    [data.picks, data.injuries]
  );
  const rows = useMemo(
    () =>
      buildAngleBoard({
        picks: data.picks,
        injuries: data.injuries,
        ctx,
        slateDate,
        filterStat: stat || undefined,
        filterRule: rule || undefined,
      }),
    [data, ctx, slateDate, stat, rule]
  );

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
            {["pts", "reb", "ast", "3pm"].map((m) => (
              <option key={m} value={m}>
                {m}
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
      <ul className="space-y-2">
        {rows.slice(0, 80).map((row) => (
          <li key={row.legId}>
            <button
              type="button"
              className="w-full text-left rounded-lg bg-white/[0.05] border border-white/[0.06] px-3 py-2"
              onClick={() => {
                const leg = data.picks.find((p) => p.id === row.legId);
                if (leg) onLegTap(leg as PickLeg);
              }}
            >
              <div className="flex justify-between gap-2 items-start">
                <span className="text-xs font-medium">
                  {row.playerName} {row.market} {row.line}+
                </span>
                <span
                  className="text-[10px] tabular-nums text-amber-300/90"
                  data-testid={`angle-strength-${row.legId}`}
                >
                  {row.strength}
                </span>
              </div>
              <p className="text-[10px] text-white/45 mt-0.5">
                {row.rule}
                {row.freshness ? ` · ${row.freshness}` : ""}
                {row.bestBookie && row.bestPrice
                  ? ` · ${row.bestBookie} $${row.bestPrice.toFixed(2)}`
                  : ""}
                {row.fair ? ` · fair $${row.fair.toFixed(2)}` : ""}
                {row.edgePct ? ` · ${row.edgePct}% edge` : ""}
              </p>
              {row.reasons.length ? (
                <p className="text-[10px] text-emerald-400/80 mt-1">{row.reasons.join(" · ")}</p>
              ) : null}
              {row.weak ? (
                <p className="text-[10px] text-red-400/70 mt-0.5">Weak angle — recheck narrative</p>
              ) : null}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}