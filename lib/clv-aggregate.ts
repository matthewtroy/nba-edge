import { legClvRatio, legBeatClose } from "./clv-math.js";
import type { ClvLegRecord } from "./clv-store.js";
import type { OfficialBetRow } from "./official-bet-settle.js";
import type { PickLeg } from "./types.js";
import { normalizeLegMarket } from "./odds.js";
import { CLV_TRACK_GROUPS, type ClvTrackGroup } from "./clv-groups.js";
import { resultsAngleLabel } from "./results-angle-label.js";
import { resultsPriceBandLabel } from "./results-price-band.js";

export const CLV_MIN_LEGS_FOR_JUDGMENT = 100;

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

export interface ClvSummarySlice {
  label: string;
  legs: number;
  beatClosePct: number | null;
  avgLegClv: number | null;
  avgBestLineClv: number | null;
  tooSmallToJudge?: boolean;
}

export interface ClosingLineResults {
  legsBeatClosePct: number | null;
  avgLegClv: number | null;
  byBetType: ClvBetTypeRow[];
  byMarket: ClvMarketRow[];
  adminByMarket: ClvMarketRow[];
  allPriced?: ClvSummarySlice;
  valueLegs?: ClvSummarySlice;
  highProbability?: ClvSummarySlice;
  officialBetLegs?: ClvSummarySlice;
  byAngle?: ClvMarketRow[];
  byPriceBand?: ClvMarketRow[];
  byGroup?: ClvSummarySlice[];
}

const GROUP_LABELS: Record<ClvTrackGroup, string> = {
  picks: "All picks",
  officialCard: "Official card",
  value: "Value",
  highProbability: "High probability",
  gamesSgm: "Games SGM",
  playbook: "Playbook",
};

function avg(nums: number[]): number | null {
  if (!nums.length) return null;
  return nums.reduce((a, b) => a + b, 0) / nums.length;
}

export function sameBookClvForRecord(rec: ClvLegRecord): number | null {
  if (rec.closeMissing) return null;
  if (rec.clvSameBook != null) return rec.clvSameBook;
  if (rec.closingPrice == null || rec.closingPrice <= 1 || rec.publishedPrice <= 1) return null;
  return legClvRatio(rec.publishedPrice, rec.closingPrice);
}

export function vsBestClvForRecord(rec: ClvLegRecord): number | null {
  if (rec.closeMissing) return null;
  if (rec.clvVsBestClose != null) return rec.clvVsBestClose;
  if (rec.closingBestPrice == null || rec.closingBestPrice <= 1 || rec.publishedPrice <= 1) {
    return null;
  }
  return legClvRatio(rec.publishedPrice, rec.closingBestPrice);
}

function clvSummarySlice(
  label: string,
  recs: ClvLegRecord[]
): ClvSummarySlice | null {
  const clvValues: number[] = [];
  const bestClv: number[] = [];
  let beat = 0;
  let withClose = 0;
  for (const rec of recs) {
    if (rec.closeMissing) continue;
    const same = sameBookClvForRecord(rec);
    const vsBest = vsBestClvForRecord(rec);
    if (same == null && vsBest == null) continue;
    withClose += 1;
    if (same != null) {
      clvValues.push(same);
      if (rec.closingPrice != null && legBeatClose(rec.publishedPrice, rec.closingPrice)) {
        beat += 1;
      }
    } else if (vsBest != null && legBeatClose(rec.publishedPrice, rec.closingBestPrice!)) {
      beat += 1;
    }
    if (vsBest != null) bestClv.push(vsBest);
  }
  if (!withClose) return null;
  return {
    label,
    legs: withClose,
    beatClosePct: beat / withClose,
    avgLegClv: avg(clvValues),
    avgBestLineClv: avg(bestClv),
    tooSmallToJudge: withClose < CLV_MIN_LEGS_FOR_JUDGMENT,
  };
}

function sliceForRecords(
  clvLegs: Record<string, ClvLegRecord>,
  pred: (rec: ClvLegRecord) => boolean
): ClvLegRecord[] {
  return Object.values(clvLegs).filter(pred);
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
    const same = sameBookClvForRecord(rec);
    const vsBest = vsBestClvForRecord(rec);
    if (same == null && vsBest == null) continue;
    withClose += 1;
    if (same != null) {
      clvValues.push(same);
      if (rec.closingPrice != null && legBeatClose(rec.publishedPrice, rec.closingPrice)) {
        beat += 1;
      }
    } else if (vsBest != null && rec.closingBestPrice != null) {
      if (legBeatClose(rec.publishedPrice, rec.closingBestPrice)) beat += 1;
    }
    const leg = legsById.get(rec.legId);
    const m = leg ? normalizeLegMarket(leg.market) : rec.market ?? "unknown";
    const clvForMarket = same ?? vsBest;
    if (clvForMarket != null) {
      const arr = byMarket.get(m) ?? [];
      arr.push(clvForMarket);
      byMarket.set(m, arr);
    }
  }

  const byMarketRows: ClvMarketRow[] = [...byMarket.entries()].map(([market, vals]) => {
    let beatM = 0;
    let n = 0;
    for (const rec of Object.values(clvLegs)) {
      const leg = legsById.get(rec.legId);
      const m = leg ? normalizeLegMarket(leg.market) : rec.market ?? "unknown";
      if (m !== market) continue;
      const same = sameBookClvForRecord(rec);
      const c = rec.closingPrice ?? rec.closingBestPrice;
      if (same == null && c == null) continue;
      n += 1;
      if (same != null && rec.closingPrice != null) {
        if (legBeatClose(rec.publishedPrice, rec.closingPrice)) beatM += 1;
      }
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
        const same = rec ? sameBookClvForRecord(rec) : null;
        const fallback =
          !same && rec
            ? vsBestClvForRecord(rec)
            : null;
        const clv = same ?? fallback;
        if (!rec || clv == null) continue;
        legRatios.push(1 + clv);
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

  const allPriced = clvSummarySlice("All priced legs", Object.values(clvLegs));
  const valueLegs = clvSummarySlice(
    "Value",
    sliceForRecords(
      clvLegs,
      (r) => r.tags?.includes("Value") === true || Boolean(r.groups?.includes("value"))
    )
  );
  const highProbability = clvSummarySlice(
    "High probability",
    sliceForRecords(
      clvLegs,
      (r) =>
        r.tags?.includes("High probability") === true || Boolean(r.groups?.includes("highProbability"))
    )
  );
  const officialBetLegs = clvSummarySlice(
    "Official bet legs",
    sliceForRecords(clvLegs, (r) => r.officialBet === true || Boolean(r.groups?.includes("officialCard")))
  );
  const angleBuckets = new Map<string, ClvLegRecord[]>();
  const priceBuckets = new Map<string, ClvLegRecord[]>();
  for (const rec of Object.values(clvLegs)) {
    const leg = legsById.get(rec.legId);
    const angle = resultsAngleLabel(leg?.tags ?? rec.tags);
    const pb = resultsPriceBandLabel(rec.publishedPrice);
    const aArr = angleBuckets.get(angle) ?? [];
    aArr.push(rec);
    angleBuckets.set(angle, aArr);
    const pArr = priceBuckets.get(pb) ?? [];
    pArr.push(rec);
    priceBuckets.set(pb, pArr);
  }
  const marketRowFromRecs = (key: string, recs: ClvLegRecord[]): ClvMarketRow => {
    const vals: number[] = [];
    let beatM = 0;
    let n = 0;
    for (const rec of recs) {
      const same = sameBookClvForRecord(rec);
      const clv = same ?? vsBestClvForRecord(rec);
      if (clv == null) continue;
      n += 1;
      vals.push(clv);
      const c = rec.closingPrice ?? rec.closingBestPrice;
      if (c != null && legBeatClose(rec.publishedPrice, c)) beatM += 1;
    }
    return {
      market: key,
      legs: n,
      beatClosePct: n ? beatM / n : null,
      avgClv: avg(vals),
    };
  };
  const byAngle = [...angleBuckets.entries()].map(([k, recs]) => marketRowFromRecs(k, recs));
  const byPriceBand = [...priceBuckets.entries()].map(([k, recs]) => marketRowFromRecs(k, recs));

  const byGroup = CLV_TRACK_GROUPS.map((g) =>
    clvSummarySlice(GROUP_LABELS[g], sliceForRecords(clvLegs, (r) => Boolean(r.groups?.includes(g))))
  ).filter((s): s is ClvSummarySlice => s != null);

  return {
    legsBeatClosePct: withClose ? beat / withClose : null,
    avgLegClv: avg(clvValues),
    byBetType,
    byMarket: byMarketRows,
    adminByMarket: byMarketRows,
    ...(allPriced ? { allPriced } : {}),
    ...(valueLegs ? { valueLegs } : {}),
    ...(highProbability ? { highProbability } : {}),
    ...(officialBetLegs ? { officialBetLegs } : {}),
    ...(byAngle.some((r) => r.legs > 0) ? { byAngle } : {}),
    ...(byPriceBand.some((r) => r.legs > 0) ? { byPriceBand } : {}),
    ...(byGroup.length ? { byGroup } : {}),
  };
}