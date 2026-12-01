import type { PickLeg } from "../types.js";
import type { PlaybookPlayId } from "./types.js";
import { playbookPlayFromLeg } from "./apply.js";
import { absenceFreshnessFromLeg } from "./new-absence.js";

export type FreshnessSliceRow = {
  play: PlaybookPlayId;
  freshness: "NEW" | "ESTABLISHED";
  legs: number;
  hits: number;
  hitRate: number;
  impliedFromPrice: number;
  roi: number;
};

export function accumulatePlaybookFreshnessRows(
  picks: PickLeg[],
  rowById: Map<string, { result: "hit" | "miss" | "other"; price: number }>
): FreshnessSliceRow[] {
  const acc = new Map<string, FreshnessSliceRow>();
  for (const leg of picks) {
    const play = playbookPlayFromLeg(leg);
    const fresh = absenceFreshnessFromLeg(leg.tags) ?? "NEW";
    if (!play) continue;
    const key = `${play}|${fresh}`;
    const row =
      acc.get(key) ??
      ({
        play,
        freshness: fresh,
        legs: 0,
        hits: 0,
        hitRate: 0,
        impliedFromPrice: 0,
        roi: 0,
      } satisfies FreshnessSliceRow);
    const settled = rowById.get(leg.id);
    if (!settled || settled.result === "other" || settled.price <= 1) continue;
    row.legs += 1;
    row.impliedFromPrice += 1 / settled.price;
    const profit = settled.result === "hit" ? settled.price - 1 : -1;
    row.roi += profit;
    if (settled.result === "hit") row.hits += 1;
    acc.set(key, row);
  }
  return [...acc.values()].map((r) => ({
    ...r,
    hitRate: r.legs ? r.hits / r.legs : 0,
    impliedFromPrice: r.legs ? r.impliedFromPrice / r.legs : 0,
    roi: r.legs ? r.roi / r.legs : 0,
  }));
}

export function markdownFreshnessTable(rows: FreshnessSliceRow[]): string {
  const header =
    "| Rule | Freshness | Legs | Hit% | Implied | ROI |\n|------|-----------|-----:|-----:|--------:|----:|";
  const body = rows
    .sort((a, b) => a.play.localeCompare(b.play) || a.freshness.localeCompare(b.freshness))
    .map(
      (r) =>
        `| ${r.play} | ${r.freshness} | ${r.legs} | ${(r.hitRate * 100).toFixed(1)}% | ${(r.impliedFromPrice * 100).toFixed(1)}% | ${(r.roi * 100).toFixed(1)}% |`
    )
    .join("\n");
  return `${header}\n${body}`;
}