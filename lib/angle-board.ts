import type { InjuryEntry, PickLeg } from "./types.js";
import { PLAYBOOK_TAG_PREFIX, playbookPlayFromLeg } from "./playbook/apply.js";
import { legRuleChipFromLeg } from "./leg-display.js";
import { computeLegStrength } from "./leg-strength.js";
import { legBestMyBookieQuote } from "./my-bookies.js";
import { absenceFreshnessFromLeg } from "./playbook/new-absence.js";
import type { AngleFirstContext } from "./angle-first-official.js";
import { edgeFairPrice } from "./leg-edge-fair.js";

export type AngleBoardRow = {
  legId: string;
  playerName: string;
  market: string;
  line: number;
  rule: string;
  strength: number;
  reasons: string[];
  freshness?: string;
  bestBookie?: string;
  bestPrice?: number;
  fair: number;
  edgePct: number;
  weak?: boolean;
};

export function legHasAngle(leg: PickLeg): boolean {
  if (leg.tags.some((t) => t.startsWith(PLAYBOOK_TAG_PREFIX))) return true;
  const chip = legRuleChipFromLeg(leg);
  return Boolean(chip && !/price only/i.test(chip));
}

export function buildAngleBoard(input: {
  picks: PickLeg[];
  injuries?: InjuryEntry[];
  logsByPlayer?: Map<string, import("./types.js").PlayerGameLog[]>;
  ctx?: AngleFirstContext;
  slateDate?: string;
  filterStat?: string;
  filterRule?: string;
  rootDir?: string;
}): AngleBoardRow[] {
  const rows: AngleBoardRow[] = [];
  for (const leg of input.picks) {
    if (!legHasAngle(leg)) continue;
    if (input.filterStat && leg.market !== input.filterStat) continue;
    const play = playbookPlayFromLeg(leg);
    if (input.filterRule && play !== input.filterRule) continue;
    const strength = computeLegStrength({ ...input, leg });
    const quote = legBestMyBookieQuote(leg.bookiePrices, input.rootDir);
    const fair = edgeFairPrice(leg);
    const price = quote?.price ?? leg.bestPrice ?? 0;
    const edgePct = price > 1 && fair > 1 ? ((price / fair - 1) * 100) : 0;
    rows.push({
      legId: leg.id,
      playerName: leg.playerName,
      market: leg.market,
      line: leg.line,
      rule: play ?? legRuleChipFromLeg(leg) ?? "angle",
      strength: strength.score,
      reasons: strength.reasons,
      freshness: absenceFreshnessFromLeg(leg.tags),
      bestBookie: quote?.bookie ?? leg.bestBookie,
      bestPrice: price > 1 ? price : undefined,
      fair,
      edgePct: Math.round(edgePct * 10) / 10,
      weak: Boolean(strength.weakReason),
    });
  }
  return rows.sort((a, b) => b.strength - a.strength || b.edgePct - a.edgePct);
}