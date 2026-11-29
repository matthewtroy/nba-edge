import { legClvRatio, legBeatClose } from "./clv-math.js";
import type { ClvLegRecord } from "./clv-store.js";
import type { OfficialBetRow } from "./official-bet-settle.js";
import type { PickLeg } from "./types.js";
import { normalizeLegMarket } from "./odds.js";

export interface ClvMarketRow {
  market: string;
  legs: number;
  beatClosePct: number | null;
  avgClv: number | null;
}

export interface ClvBetTypeRow {
  betType: string;
  bets: number;
  beatClosePct: number | null;
  avgClv: number | null;
}

export interface ClosingLineResults {
  legsBeatClosePct: number | null;
  avgLegClv: number | null;
  byBetType: ClvBetTypeRow[];
  byMarket: ClvMarketRow[];
  adminByMarket: ClvMarketRow[];
}

function avg(nums: number[]): number | null {
  if (!nums.length) return null;
  return nums.reduce((a, b) => a + b, 0) / nums.length;
}

export function aggregateClosingLine(
  clvLegs: Record<string, ClvLegRecord>,
  legsById: Map<string, PickLeg>,
  officialBets: OfficialBetRow[]
): ClosingLineResults {
  const clvValues: number[] = [];
  let beat = 0;
  let withClose = 0;
  const byMarket = new Map<string, number[]>();

  for (const rec of Object.values(clvLegs)) {
    const close = rec.closingPrice ?? rec.closingBestPrice;
    if (close == null || rec.publishedPrice <= 1) continue;
    withClose += 1;
    const clv = legClvRatio(rec.publishedPrice, close);
    if (clv != null) clvValues.push(clv);
    if (legBeatClose(rec.publishedPrice, close)) beat += 1;
    const leg = legsById.get(rec.legId);
    const m = leg ? normalizeLegMarket(leg.market) : "unknown";
    const arr = byMarket.get(m) ?? [];
    if (clv != null) arr.push(clv);
    byMarket.set(m, arr);
  }

  const byMarketRows: ClvMarketRow[] = [...byMarket.entries()].map(([market, vals]) => {
    let beatM = 0;
    let n = 0;
    for (const rec of Object.values(clvLegs)) {
      const leg = legsById.get(rec.legId);
      if (!leg || normalizeLegMarket(leg.market) !== market) continue;
      const c = rec.closingPrice ?? rec.closingBestPrice;
      if (c == null) continue;
      n += 1;
      if (legBeatClose(rec.publishedPrice, c)) beatM += 1;
    }
    return {
      market,
      legs: vals.length,
      beatClosePct: n ? beatM / n : null,
      avgClv: avg(vals),
    };
  });

  const byBetType: ClvBetTypeRow[] = officialBets
    .filter((b) => b.result !== "pending")
    .reduce<ClvBetTypeRow[]>((acc, bet) => {
      const legRatios: number[] = [];
      for (const id of bet.legIds ?? []) {
        const rec = clvLegs[id];
        const close = rec?.closingPrice ?? rec?.closingBestPrice;
        if (!rec || close == null) continue;
        const clv = legClvRatio(rec.publishedPrice, close);
        if (clv != null) legRatios.push(1 + clv);
      }
      if (!legRatios.length) return acc;
      const label = bet.label ?? bet.betType ?? "other";
      let row = acc.find((x) => x.betType === label);
      if (!row) {
        row = { betType: label, bets: 0, beatClosePct: null, avgClv: null };
        acc.push(row);
      }
      row.bets += 1;
      const prod = legRatios.reduce((p, r) => p * r, 1) - 1;
      const beats = prod > 0;
      const prevBeat = (row.beatClosePct ?? 0) * (row.bets - 1);
      row.beatClosePct = (prevBeat + (beats ? 1 : 0)) / row.bets;
      const prevAvg = (row.avgClv ?? 0) * (row.bets - 1);
      row.avgClv = (prevAvg + prod) / row.bets;
      return acc;
    }, []);

  return {
    legsBeatClosePct: withClose ? beat / withClose : null,
    avgLegClv: avg(clvValues),
    byBetType,
    byMarket: byMarketRows,
    adminByMarket: byMarketRows,
  };
}