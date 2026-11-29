import type { HistoryLeg, PickLeg } from "./types.js";
import {
  buildAngleFirstContext,
  classifyLegAngleFirst,
  type AngleLegClassification,
} from "./angle-first-official.js";
import type { DefenseRatingsBundle } from "./defense-ratings.js";
import type { InjuryEntry, PlayerGameLog } from "./types.js";

export type SettledAngleRow = {
  id: string;
  date: string;
  market: string;
  line: number;
  result: "hit" | "miss" | "other";
  modelP: number;
  profitUnits: number;
  classification: AngleLegClassification;
  matchedPick: boolean;
};

export function historyLegHit(leg: HistoryLeg): "hit" | "miss" | "other" {
  if (leg.result === "hit" || leg.result === "won") return "hit";
  if (leg.result === "miss" || leg.result === "lost") return "miss";
  return "other";
}

export function matchHistoryToPick(
  h: HistoryLeg,
  picks: PickLeg[]
): PickLeg | undefined {
  if (h.id) {
    const byId = picks.find((p) => p.id === h.id);
    if (byId) return byId;
  }
  if (h.playerId && h.market != null && h.line != null) {
    return picks.find(
      (p) =>
        p.playerId === h.playerId &&
        p.market === h.market &&
        p.line === h.line &&
        (!h.gameId || p.gameId === h.gameId)
    );
  }
  return undefined;
}

export function settledAngleRows(input: {
  date: string;
  historyLegs: HistoryLeg[];
  picks: PickLeg[];
  injuries?: InjuryEntry[];
  logsByPlayer?: Map<string, PlayerGameLog[]>;
  defense?: DefenseRatingsBundle;
  playerMeta?: Map<string, { defendingTeamId?: string; position?: string }>;
}): SettledAngleRow[] {
  const ctx = buildAngleFirstContext({
    picks: input.picks,
    injuries: input.injuries,
    logsByPlayer: input.logsByPlayer,
    defense: input.defense,
    playerMeta: input.playerMeta,
  });
  return input.historyLegs
    .filter((h) => h.date === input.date)
  .map((h) => {
    const pick = matchHistoryToPick(h, input.picks);
    const cls = pick
      ? classifyLegAngleFirst(pick, ctx)
      : { officialOk: false, priceOnly: false, angles: [], peckingBlocked: false };
    const hit = historyLegHit(h);
    const profitUnits = hit === "hit" ? (pick?.bestPrice ?? 2) - 1 : hit === "miss" ? -1 : 0;
    return {
      id: h.id,
      date: h.date,
      market: h.market ?? pick?.market ?? "?",
      line: h.line ?? pick?.line ?? 0,
      result: hit,
      modelP: pick?.probability ?? h.probability,
      profitUnits,
      classification: cls,
      matchedPick: pick != null,
    };
  });
}

export function summarizeSettledRows(rows: SettledAngleRow[]): {
  angle: { n: number; hits: number; roi: number };
  priceOnly: { n: number; hits: number; roi: number };
  byMarket: Record<string, { angleN: number; priceOnlyN: number; angleRoi: number }>;
} {
  const byMarket: Record<string, { angleN: number; priceOnlyN: number; angleRoi: number }> = {};
  let angleN = 0;
  let angleHits = 0;
  let angleRoi = 0;
  let priceN = 0;
  let priceHits = 0;
  let priceRoi = 0;
  for (const r of rows) {
    if (r.result === "other") continue;
    const m = r.market;
    byMarket[m] = byMarket[m] ?? { angleN: 0, priceOnlyN: 0, angleRoi: 0 };
    if (r.classification.officialOk) {
      angleN += 1;
      angleRoi += r.profitUnits;
      if (r.result === "hit") angleHits += 1;
      byMarket[m].angleN += 1;
      byMarket[m].angleRoi += r.profitUnits;
    } else if (r.classification.priceOnly) {
      priceN += 1;
      priceRoi += r.profitUnits;
      if (r.result === "hit") priceHits += 1;
      byMarket[m].priceOnlyN += 1;
    }
  }
  return {
    angle: { n: angleN, hits: angleHits, roi: angleRoi },
    priceOnly: { n: priceN, hits: priceHits, roi: priceRoi },
    byMarket,
  };
}