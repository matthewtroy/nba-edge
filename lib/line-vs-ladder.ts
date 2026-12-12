import type { PickLeg } from "./types.js";
import { picksTabRungPosition, type PicksTabRungPosition } from "./picks-tab-freeze.js";
import { isMainPlayStatLine } from "./starter-eligibility.js";
import { RECORD_START_SLATE } from "./record-start-slate.js";
import { legPriceAtBookie } from "./single-bookie.js";

/** System / record window anchor (~e45e724, 6 Dec 2026 slate). */
export const LINE_VS_LADDER_CUTOFF_SLATE = RECORD_START_SLATE;

/** Proposed Main Play LINE-only band at the build bookie (exact line). */
export const MAIN_PLAY_LINE_ONLY_PRICE_MIN = 1.6;
export const MAIN_PLAY_LINE_ONLY_PRICE_MAX = 2.2;

export type PublishedLineKind = "LINE" | "LADDER";

export function publishedLineKindFromRung(rung: PicksTabRungPosition): PublishedLineKind {
  return rung === "lowest" ? "LINE" : "LADDER";
}

/** Lowest $1.50+ rung on the publish bookie ladder vs stepped alternate. */
export function classifyPublishedLineKind(
  leg: PickLeg,
  catalog: PickLeg[],
  publishBookie: string
): PublishedLineKind {
  const rung = picksTabRungPosition(leg, catalog, publishBookie);
  return publishedLineKindFromRung(rung);
}

export function mainPlayLineOnlyCandidate(
  leg: PickLeg,
  catalog: PickLeg[],
  publishBookie: string,
  opts?: { exclude3pm?: boolean }
): boolean {
  if (opts?.exclude3pm && leg.market === "3pm") return false;
  if (!isMainPlayStatLine(leg.market, leg.line)) return false;
  if (classifyPublishedLineKind(leg, catalog, publishBookie) !== "LINE") return false;
  const price = legPriceAtBookie(leg, publishBookie);
  if (price == null || price <= 1) return false;
  return price + 1e-9 >= MAIN_PLAY_LINE_ONLY_PRICE_MIN && price <= MAIN_PLAY_LINE_ONLY_PRICE_MAX + 1e-9;
}