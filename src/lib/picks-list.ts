import type { Market, MultiBet, PickLeg, SlateGame } from "@lib/types";
import { filterPicksWithSupportiveReasons } from "@lib/picks-supportive-filter";
import { hasValueAtBookie } from "@lib/value-at-bookie";
import { legPriceAtBookie } from "@lib/single-bookie";
import { legPassesPicksNegativeGate } from "@lib/leg-rules/negative-exclusions";
import type {
  PicksFilterState,
  PicksSortKey,
} from "../hooks/usePicksFilters";
import { isQ1Market, q1ProductSurfacesEnabled } from "@lib/q1-game-log-data";

function edgeAtBookie(leg: PickLeg, bookie: string): number {
  const p = legPriceAtBookie(leg, bookie);
  if (p == null || p <= 1) return -999;
  return p / leg.fairPrice - 1;
}

function l5HitRate(leg: PickLeg): number {
  const ticks = (leg.recentVsLine ?? []).slice(0, 5);
  if (!ticks.length) return -1;
  const hits = ticks.filter((t) => t === "hit").length;
  const rated = ticks.filter((t) => t !== "na").length;
  return rated ? hits / rated : -1;
}

function tipStartMs(leg: PickLeg, slate: SlateGame[]): number {
  const game = slate.find((g) => g.id === leg.gameId);
  if (!game?.startTime) return 0;
  return Date.parse(game.startTime);
}

function pickLegSortTie(a: PickLeg, b: PickLeg): number {
  const byName = a.playerName.localeCompare(b.playerName);
  if (byName) return byName;
  const byMarket = a.market.localeCompare(b.market);
  if (byMarket) return byMarket;
  return a.line - b.line;
}

export function marketsOnSlate(picks: PickLeg[]): Market[] {
  const set = new Set<Market>();
  for (const p of picks) set.add(p.market);
  return [...set].sort((a, b) => a.localeCompare(b));
}

export function multiLegIdSet(multis: MultiBet[]): Set<string> {
  const ids = new Set<string>();
  for (const m of multis) {
    for (const id of m.legs) ids.add(id);
  }
  return ids;
}

export function filterAndSortPicks(input: {
  picks: PickLeg[];
  slate: SlateGame[];
  multis: MultiBet[];
  myBookie: string;
  filters: PicksFilterState;
  /** No bookie prices yet: Value can't be judged, so every leg shows and Edge/Price sort by probability. */
  pricesPending?: boolean;
}): PickLeg[] {
  const { picks, slate, multis, myBookie, filters, pricesPending = false } = input;
  const inMulti = multiLegIdSet(multis);
  let list = [...filterPicksWithSupportiveReasons(picks)].filter(legPassesPicksNegativeGate);
  if (!q1ProductSurfacesEnabled()) {
    list = list.filter((l) => !isQ1Market(l.market));
  }

  if (!pricesPending) {
    list = list.filter((l) => legPriceAtBookie(l, myBookie) != null);
  }

  if (filters.multi === "inMulti") {
    list = list.filter((l) => inMulti.has(l.id));
  }
  if (filters.market !== "all") {
    list = list.filter((l) => l.market === filters.market);
  }
  if (filters.show === "value" && !pricesPending) {
    list = list.filter((l) => hasValueAtBookie(l, myBookie));
  } else if (filters.show === "high") {
    list = list.filter((l) => l.tags.includes("High probability"));
  }

  const dir = filters.sortAsc ? 1 : -1;
  const sortKey: PicksSortKey =
    pricesPending && (filters.sort === "edge" || filters.sort === "price") ? "prob" : filters.sort;
  list.sort((a, b) => {
    let primary = 0;
    switch (sortKey) {
      case "prob":
        primary = dir * (a.probability - b.probability);
        break;
      case "price": {
        const pa = legPriceAtBookie(a, myBookie) ?? a.bestPrice ?? 0;
        const pb = legPriceAtBookie(b, myBookie) ?? b.bestPrice ?? 0;
        primary = dir * (pa - pb);
        break;
      }
      case "l5":
        primary = dir * (l5HitRate(a) - l5HitRate(b));
        break;
      case "tip":
        primary = dir * (tipStartMs(a, slate) - tipStartMs(b, slate));
        break;
      case "edge":
      default:
        primary = dir * (edgeAtBookie(a, myBookie) - edgeAtBookie(b, myBookie));
    }
    if (primary !== 0) return primary;
    return pickLegSortTie(a, b);
  });
  return list;
}