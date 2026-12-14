import type { PickLeg } from "./types.js";
import { legOddsLookupKey } from "./odds.js";
import { normalizePlayerName } from "./player-names.js";
import { dropStaleBookiePrices } from "./price-sanity.js";

/** Drop a player's old rungs when the latest pull priced that player and left the rung out. */
export function pricesFromLatestPull(
  prior: Map<string, Record<string, number>>,
  latest: Map<string, Record<string, number>>,
  bookiesRefreshed?: Set<string>
): Map<string, Record<string, number>> {
  const out = new Map(prior);
  const pulledPlayers = new Set([...latest.keys()].map((key) => key.split("|")[0] ?? ""));
  for (const key of out.keys()) {
    const player = key.split("|")[0] ?? "";
    if (pulledPlayers.has(player) && !latest.has(key)) out.delete(key);
  }
  for (const [key, prices] of latest) out.set(key, { ...prices });

  // Per-bookmaker last_update: strip refreshed bookies that no longer quote a rung.
  if (bookiesRefreshed?.size) {
    return dropStaleBookiePrices(out, latest, bookiesRefreshed);
  }
  return out;
}

export function legStillOnLatestPull(leg: PickLeg, latestKeys: Set<string> | undefined): boolean {
  if (!latestKeys || latestKeys.size === 0) return true;
  const keys = [
    legOddsLookupKey(leg.playerName, leg.market, leg.line),
    `${leg.playerName}|${leg.market}|${leg.line}`,
    `${normalizePlayerName(leg.playerName)}|${leg.market}|${leg.line}`,
  ];
  if (keys.some((key) => latestKeys.has(key))) return true;
  const priced = Object.values(leg.bookiePrices ?? {}).some((price) => price > 1);
  return !priced;
}

/** A rung with a stored price that the latest pull did not quote stays off cards. */
export function filterCardLegsToLatestPull(
  legs: PickLeg[],
  latestKeys: Set<string> | undefined
): PickLeg[] {
  return legs.filter((leg) => legStillOnLatestPull(leg, latestKeys));
}
