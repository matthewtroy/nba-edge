import type { Market, PickLeg, PlayerGameLog } from "./types.js";
import {
  logsForModelRates,
  perMinuteRates,
  projectedMinutes,
  projectBaseline,
} from "./baseline.js";
import { siblingRungs } from "./leg-rungs.js";
import { mainLineRungIndex } from "./playbook/near-line-card-rung-limits.js";
import { legPriceAtBookie } from "./single-bookie.js";
import { seasonHitFractionAtLine, hitCountAtLineLast10 } from "./leg-history.js";

export const LINE_CONTEXT_HEADLINE_RE =
  /^projects [\d.]+\s+(pts|reb|ast|3pm)\s+vs\b/i;

function statLabel(market: Market): string {
  if (market === "3pm") return "3pm";
  if (market.startsWith("q1")) {
    if (market === "q1pts") return "Q1 pts";
    if (market === "q1reb") return "Q1 reb";
    return "Q1 ast";
  }
  return market;
}

export function projectedStatForLeg(
  leg: PickLeg,
  logs: PlayerGameLog[]
): number | null {
  const played = logsForModelRates(logs);
  const rates = perMinuteRates(played);
  if (!rates) return null;
  const mins = leg.projectedMinutes ?? projectedMinutes(played);
  if (mins <= 0) return null;
  const proj = projectBaseline(rates, mins);
  if (leg.market === "3pm") return proj.threes;
  if (leg.market === "pts" || leg.market === "reb" || leg.market === "ast") {
    return proj[leg.market];
  }
  if (leg.market === "q1pts") return null;
  if (leg.market === "q1reb") return null;
  if (leg.market === "q1ast") return null;
  return null;
}

function hitRatePhrase(
  leg: PickLeg,
  logs: PlayerGameLog[],
  market: Market,
  line: number
): string | undefined {
  const l10 =
    hitCountAtLineLast10(logs, market, line) ??
    (() => {
      const ticks = leg.recentTenVsLine?.filter((t) => t !== "na") ?? [];
      if (ticks.length < 3) return null;
      return {
        hits: ticks.filter((t) => t === "hit").length,
        total: ticks.length,
      };
    })();
  const parts: string[] = [];
  if (l10) {
    parts.push(`${line}+ in ${l10.hits} of last ${l10.total}`);
  }
  const season = seasonHitFractionAtLine(logs, market, line);
  if (season && season.total >= 5) {
    parts.push(`${season.hits}/${season.total} season`);
  }
  if (!parts.length) return undefined;
  return parts.join(" · ");
}

function longshotRungSuffix(
  leg: PickLeg,
  catalog: PickLeg[],
  bookie: string
): string {
  const rungs = siblingRungs(catalog.length ? catalog : [leg], leg);
  if (rungs.length < 2) return "";
  const mainIdx = mainLineRungIndex(rungs, bookie, catalog.length ? catalog : rungs);
  if (mainIdx == null) return "";
  const legIdx = rungs.findIndex((r) => r.id === leg.id);
  if (legIdx < 0 || legIdx - mainIdx < 2) return "";
  const price = legPriceAtBookie(leg, bookie);
  if (price != null && price + 1e-9 >= 2) return " · Longshot rung";
  return "";
}

/** Opening headline: projection vs line, hit rates, projected minutes. */
export function buildLineContextHeadline(input: {
  leg: PickLeg;
  logs: PlayerGameLog[];
  catalog?: PickLeg[];
  bookie?: string;
}): string {
  const { leg, logs } = input;
  const catalog = input.catalog ?? [leg];
  const bookie = input.bookie ?? "Sportsbet";
  const market = leg.market;
  const line = leg.line;
  const label = statLabel(market);
  const proj = projectedStatForLeg(leg, logs);
  const chunks: string[] = [];
  if (proj != null && (market === "pts" || market === "reb" || market === "ast" || market === "3pm")) {
    const gap = proj - line;
    const gapText =
      gap >= 0
        ? `(+${gap.toFixed(1)} above line)`
        : `(needs +${Math.abs(gap).toFixed(1)})`;
    chunks.push(`Projects ${proj.toFixed(1)} ${label} vs ${line} line ${gapText}`);
  } else {
    chunks.push(`${label} line ${line}`);
  }
  const hits = hitRatePhrase(leg, logs, market, line);
  if (hits) chunks.push(hits);
  const mins = Math.round(leg.projectedMinutes ?? projectedMinutes(logsForModelRates(logs)));
  if (mins > 0) chunks.push(`${mins} min`);
  let text = chunks.join(" · ");
  text += longshotRungSuffix(leg, catalog, bookie);
  return text;
}

export function isLineContextHeadline(text: string): boolean {
  return LINE_CONTEXT_HEADLINE_RE.test(text.trim());
}