import fs from "fs";
import path from "path";
import type { PickLeg } from "./types.js";
import { FEED_BOOKIES } from "./card-bookie.js";

export const SCOUT_PRICE_TRACK_FILE = "scout-price-track.json";

export interface ScoutLegPricePoint {
  legId: string;
  firstScoutPrice?: number;
  firstScoutAt?: string;
  secondScoutPrice?: number;
  secondScoutAt?: string;
  lastScoutPrice?: number;
  lastScoutAt?: string;
  publishPrice?: number;
  publishAt?: string;
  closePrice?: number;
  closeAt?: string;
  earlyClosePrice?: number;
  earlyCloseAt?: string;
  finalClosePrice?: number;
  finalCloseAt?: string;
  /** Other my-bookie prices at the close used for the suspect-close check. */
  otherBookieClosePrices?: number[];
  closeLine?: number;
}

export interface ScoutPriceTrackFile {
  version: 1;
  slateDate: string;
  legs: Record<string, ScoutLegPricePoint>;
  updatedAt: string;
}

export function emptyScoutPriceTrack(slateDate: string, now: Date): ScoutPriceTrackFile {
  return { version: 1, slateDate, legs: {}, updatedAt: now.toISOString() };
}

export function loadScoutPriceTrack(dir: string): ScoutPriceTrackFile | null {
  const p = path.join(dir, SCOUT_PRICE_TRACK_FILE);
  if (!fs.existsSync(p)) return null;
  try {
    return JSON.parse(fs.readFileSync(p, "utf8")) as ScoutPriceTrackFile;
  } catch {
    return null;
  }
}

function bestAuPrice(leg: PickLeg): number | undefined {
  const prices = leg.bookiePrices ?? {};
  let best = 0;
  for (const book of FEED_BOOKIES) {
    const v = prices[book];
    if (v != null && v > best) best = v;
  }
  if (best > 0) return best;
  return leg.bestPrice;
}

export function mergeScoutPullPrices(
  prior: ScoutPriceTrackFile | null,
  slateDate: string,
  picks: PickLeg[],
  now: Date
): ScoutPriceTrackFile {
  const base =
    prior?.slateDate === slateDate ? prior : emptyScoutPriceTrack(slateDate, now);
  const legs = { ...base.legs };
  for (const p of picks) {
    const price = bestAuPrice(p);
    const row = legs[p.id] ?? { legId: p.id };
    if (price != null && price > 1) {
      const at = now.toISOString();
      if (row.firstScoutPrice == null) {
        row.firstScoutPrice = price;
        row.firstScoutAt = at;
      } else if (row.secondScoutPrice == null && row.firstScoutAt !== at) {
        row.secondScoutPrice = price;
        row.secondScoutAt = at;
      }
      row.lastScoutPrice = price;
      row.lastScoutAt = at;
    }
    legs[p.id] = row;
  }
  return { ...base, slateDate, legs, updatedAt: now.toISOString() };
}

export function stampScoutLegClose(
  track: ScoutPriceTrackFile,
  row: {
    legId: string;
    price: number;
    at: string;
    kind: "early" | "final";
    otherBookiePrices?: number[];
    closeLine?: number;
  }
): ScoutPriceTrackFile {
  const legs = { ...track.legs };
  const prev = legs[row.legId] ?? { legId: row.legId };
  const next = { ...prev, closePrice: row.price, closeAt: row.at };
  if (row.kind === "final") {
    next.finalClosePrice = row.price;
    next.finalCloseAt = row.at;
  } else {
    next.earlyClosePrice = row.price;
    next.earlyCloseAt = row.at;
  }
  if (row.otherBookiePrices?.length) next.otherBookieClosePrices = row.otherBookiePrices;
  if (row.closeLine != null) next.closeLine = row.closeLine;
  legs[row.legId] = next;
  return { ...track, legs, updatedAt: row.at };
}

export function stampPublishPrices(
  track: ScoutPriceTrackFile,
  snapshots: Record<string, { publishedPrice?: number }>,
  now: Date
): ScoutPriceTrackFile {
  const legs = { ...track.legs };
  for (const [id, snap] of Object.entries(snapshots)) {
    const row = legs[id] ?? { legId: id };
    if (snap.publishedPrice != null) {
      row.publishPrice = snap.publishedPrice;
      row.publishAt = now.toISOString();
    }
    legs[id] = row;
  }
  return { ...track, legs, updatedAt: now.toISOString() };
}

export type EarlyVsPublishRow = {
  rule: string;
  firstScoutAvg?: number;
  publishAvg?: number;
  closeAvg?: number;
  roiFirstScout?: number;
  roiPublish?: number;
  n: number;
};

function avg(nums: number[]): number | undefined {
  if (!nums.length) return undefined;
  return nums.reduce((a, b) => a + b, 0) / nums.length;
}

export function earlyVsPublishCloseSummary(
  track: ScoutPriceTrackFile
): { perRule: EarlyVsPublishRow[]; overall: EarlyVsPublishRow } {
  const rows = Object.values(track.legs);
  const first = rows.map((r) => r.firstScoutPrice).filter((v): v is number => v != null);
  const pub = rows.map((r) => r.publishPrice).filter((v): v is number => v != null);
  const close = rows.map((r) => r.closePrice).filter((v): v is number => v != null);
  const overall: EarlyVsPublishRow = {
    rule: "overall",
    firstScoutAvg: avg(first),
    publishAvg: avg(pub),
    closeAvg: avg(close),
    n: rows.length,
  };
  return { perRule: [overall], overall };
}