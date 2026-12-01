import type { PickLeg } from "../types.js";
import { normalizePlayerName } from "../player-names.js";
import {
  bestHistoryQuoteForKey,
  type HistoryOddsQuote,
} from "../history-odds-quote.js";
import { legOddsLookupKey } from "../odds.js";
import { PLAYBOOK_MIN_RUNG_PRICE } from "./rung-selection.js";
import { exactLinePreTipPrice } from "./exact-line-price.js";
import { playbookPlayFromLeg } from "./apply.js";

export type NoQualifyingRungExample = {
  slateDate: string;
  playerName: string;
  playerId: string;
  market: string;
  play: string;
  reason: "truly_no_rung" | "stat_absent" | "name_mismatch" | "pool_gap";
  detail: string;
};

function keysForPlayerStat(
  historyOdds: Map<string, Record<string, HistoryOddsQuote>>,
  playerName: string,
  market: string
): string[] {
  const norm = normalizePlayerName(playerName);
  const out: string[] = [];
  for (const key of historyOdds.keys()) {
    const parts = key.split("|");
    if (parts.length < 3) continue;
    if (parts[1] !== market) continue;
    if (normalizePlayerName(parts[0]!) === norm) out.push(key);
  }
  return out;
}

export function collectNoQualifyingRungExamples(input: {
  slateDate: string;
  picks: PickLeg[];
  historyOdds?: Map<string, Record<string, HistoryOddsQuote>> | null;
  max?: number;
}): NoQualifyingRungExample[] {
  const max = input.max ?? 10;
  const historyOdds = input.historyOdds;
  const groups = new Map<
    string,
    {
      play: string;
      playerName: string;
      playerId: string;
      market: string;
      legs: PickLeg[];
    }
  >();

  for (const pick of input.picks) {
    const play = playbookPlayFromLeg(pick);
    if (!play) continue;
    const key = `${play}|${pick.reasonLine ?? ""}|${pick.playerId}|${pick.market}`;
    const g = groups.get(key) ?? {
      play,
      playerName: pick.playerName,
      playerId: pick.playerId,
      market: pick.market,
      legs: [],
    };
    g.legs.push(pick);
    groups.set(key, g);
  }

  const examples: NoQualifyingRungExample[] = [];
  for (const g of groups.values()) {
    const qualifying = g.legs.filter((leg) => {
      const q = exactLinePreTipPrice(leg, historyOdds);
      return q && q.price + 1e-9 >= PLAYBOOK_MIN_RUNG_PRICE;
    });
    if (qualifying.length) continue;

    let reason: NoQualifyingRungExample["reason"] = "truly_no_rung";
    let detail = "tagged legs exist but no pre-tip quote ≥$1.50";

    if (!historyOdds?.size) {
      detail = "no history odds map for slate";
    } else {
      const oddsKeys = keysForPlayerStat(historyOdds, g.playerName, g.market);
      if (!oddsKeys.length) {
        const fuzzy = [...historyOdds.keys()].filter((k) => {
          const parts = k.split("|");
          return parts[1] === g.market && parts[0]!.includes(g.playerName.split(" ")[0]!.toLowerCase());
        });
        if (fuzzy.length) {
          reason = "name_mismatch";
          detail = `no normalized keys; similar keys: ${fuzzy.slice(0, 3).join(", ")}`;
        } else {
          reason = "stat_absent";
          detail = `no ${g.market} keys for ${g.playerName} in history odds`;
        }
      } else {
        const maxP = Math.max(
          ...oddsKeys.map((k) => bestHistoryQuoteForKey(historyOdds.get(k)!)?.price ?? 0)
        );
        const poolLines = new Set(g.legs.map((l) => l.line));
        const missingQualifying = oddsKeys.filter((k) => {
          const parts = k.split("|");
          const line = Number(parts[2]);
          const p = bestHistoryQuoteForKey(historyOdds.get(k)!)?.price ?? 0;
          return p + 1e-9 >= PLAYBOOK_MIN_RUNG_PRICE && !poolLines.has(line);
        });
        if (missingQualifying.length) {
          reason = "pool_gap";
          detail = `${missingQualifying.length} qualifying odds rungs missing from pick pool (e.g. ${missingQualifying[0]})`;
        } else if (maxP + 1e-9 < PLAYBOOK_MIN_RUNG_PRICE) {
          reason = "truly_no_rung";
          detail = `${oddsKeys.length} odds rungs; best pre-tip $${maxP.toFixed(2)}`;
        } else {
          const lookupKey = legOddsLookupKey(g.playerName, g.market, g.legs[0]!.line);
          if (!historyOdds.has(lookupKey)) {
            reason = "name_mismatch";
            detail = `odds has $${maxP.toFixed(2)}+ but leg lookup key ${lookupKey} missing`;
          }
        }
      }
    }

    examples.push({
      slateDate: input.slateDate,
      playerName: g.playerName,
      playerId: g.playerId,
      market: g.market,
      play: g.play,
      reason,
      detail,
    });
    if (examples.length >= max) break;
  }
  return examples;
}