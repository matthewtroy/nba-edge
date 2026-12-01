import type { PickLeg } from "../types.js";
import { playbookPlayFromLeg } from "./apply.js";
import { exactLinePreTipPrice } from "./exact-line-price.js";
import type { HistoryOddsQuote } from "../history-odds-quote.js";
import type { PlaybookPlayId } from "./types.js";

/** Minimum pre-tip AU exact-line decimal for playbook scoring rungs. */
export const PLAYBOOK_MIN_RUNG_PRICE = 1.5;

export type PlaybookRungSelection = {
  firstRungLegIds: Set<string>;
  allQualifyingLegIds: Set<string>;
  /** Player-stat-situation groups with tagged legs but no rung at or above PLAYBOOK_MIN_RUNG_PRICE. */
  noQualifyingRungGroups: number;
};

function situationStatKey(play: PlaybookPlayId, pick: PickLeg): string {
  return `${play}|${pick.reasonLine ?? ""}|${pick.playerId}|${pick.market}`;
}

export function selectPlaybookRungs(input: {
  picks: PickLeg[];
  historyOdds?: Map<string, Record<string, HistoryOddsQuote>> | null;
}): PlaybookRungSelection {
  const firstRungLegIds = new Set<string>();
  const allQualifyingLegIds = new Set<string>();
  const groups = new Map<
    string,
    { legs: { id: string; line: number; price: number }[] }
  >();

  for (const pick of input.picks) {
    const play = playbookPlayFromLeg(pick);
    if (!play) continue;
    const quote = exactLinePreTipPrice(pick, input.historyOdds);
    const price = quote?.price ?? 0;
    const key = situationStatKey(play, pick);
    const g = groups.get(key) ?? { legs: [] };
    g.legs.push({ id: pick.id, line: pick.line, price });
    groups.set(key, g);
    if (quote && price + 1e-9 >= PLAYBOOK_MIN_RUNG_PRICE) {
      allQualifyingLegIds.add(pick.id);
    }
  }

  let noQualifyingRungGroups = 0;
  for (const g of groups.values()) {
    const qualifying = g.legs.filter((l) => l.price + 1e-9 >= PLAYBOOK_MIN_RUNG_PRICE);
    if (!qualifying.length) {
      noQualifyingRungGroups += 1;
      continue;
    }
    qualifying.sort((a, b) => a.line - b.line || a.price - b.price);
    firstRungLegIds.add(qualifying[0]!.id);
  }

  return { firstRungLegIds, allQualifyingLegIds, noQualifyingRungGroups };
}

export function qualifiesPlaybookRungPrice(price: number): boolean {
  return price + 1e-9 >= PLAYBOOK_MIN_RUNG_PRICE;
}