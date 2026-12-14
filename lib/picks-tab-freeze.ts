import type { MultiBet, PickLeg } from "./types.js";
import { filterPicksWithSupportiveReasons } from "./picks-supportive-filter.js";
import { legPassesPicksNegativeGate } from "./leg-rules/negative-exclusions.js";
import { legPriceAtBookie } from "./single-bookie.js";
import { myBookieFeedKeys } from "./my-bookies.js";
import { resultsAngleLabel } from "./results-angle-label.js";
import type { CardLegResult } from "./settle-core.js";
import type { GradedProjectionLeg } from "./graded-leg.js";
import { normalizeResultsMarketKey } from "./extra-single-value-legs.js";
import type { StatRow } from "./results-types.js";
import { sameBookClvForRecord } from "./clv-aggregate.js";
import { legBeatClose } from "./clv-math.js";
import type { ClvStoreFile } from "./clv-store.js";
import { dedupePicksTabBestRungPerMarket } from "./picks-bookie-best-rung.js";
import { isQ1Market, q1ProductSurfacesEnabled } from "./q1-game-log-data.js";

/** Matches default Settings my bookie — Picks tab displayed price at publish. */
export const PICKS_TAB_RECORD_BOOKIE = "Sportsbet";
export const PICKS_TAB_RECORD_MIN_PRICE = 1.5;

export type PicksTabRungPosition = "lowest" | "higher";

export interface FrozenPicksTabLeg {
  id: string;
  playerId: string;
  playerName: string;
  gameId: string;
  market: string;
  line: number;
  price: number;
  bookie: string;
  rung: PicksTabRungPosition;
  angle: string;
}

export interface PicksTabLegRow {
  id: string;
  slateDate: string;
  playerName: string;
  market: string;
  line: number;
  result: CardLegResult;
  price: number;
  bookie: string;
  rung: PicksTabRungPosition;
  angle: string;
}

export function picksTabPriceBandLabel(price: number): string {
  if (price < 2) return "$1.50–2";
  if (price < 3) return "$2–3";
  if (price < 4) return "$3–4";
  return "$4+";
}

export function crossGameSgmLegIds(multis: MultiBet[]): Set<string> {
  const ids = new Set<string>();
  for (const m of multis) {
    if (m.type !== "crossGameSgm") continue;
    for (const id of m.legs) ids.add(id);
  }
  return ids;
}

function picksTabDisplayedQuote(
  leg: PickLeg,
  myBookie: string
): { price: number; bookie: string } | null {
  const price = legPriceAtBookie(leg, myBookie);
  if (price == null || price <= 1) return null;
  const keys = new Set(myBookieFeedKeys(myBookie).map((k) => k.toLowerCase()));
  let bookie = myBookie;
  for (const [raw, p] of Object.entries(leg.bookiePrices ?? {})) {
    if (p !== price || !keys.has(raw.toLowerCase())) continue;
    bookie = raw;
    break;
  }
  return { price, bookie };
}

export function picksTabRungPosition(
  leg: PickLeg,
  catalog: PickLeg[],
  myBookie: string
): PicksTabRungPosition {
  const qualifying = catalog.filter((p) => {
    if (p.playerId !== leg.playerId || p.market !== leg.market) return false;
    const q = picksTabDisplayedQuote(p, myBookie);
    return q != null && q.price + 1e-9 >= PICKS_TAB_RECORD_MIN_PRICE;
  });
  qualifying.sort((a, b) => a.line - b.line || a.id.localeCompare(b.id));
  const lowestLine = qualifying[0]?.line;
  if (lowestLine == null) return "lowest";
  return leg.line <= lowestLine + 1e-9 ? "lowest" : "higher";
}

/** Legs that would appear on Picks (default filters) at ≥$1.50, excluding cross-game SGM legs. */
export function eligiblePicksTabLegs(input: {
  picks: PickLeg[];
  multis: MultiBet[];
  myBookie?: string;
}): PickLeg[] {
  const myBookie = input.myBookie ?? PICKS_TAB_RECORD_BOOKIE;
  const cross = crossGameSgmLegIds(input.multis);
  let list = filterPicksWithSupportiveReasons(input.picks).filter(legPassesPicksNegativeGate);
  list = list.filter((l) => !cross.has(l.id));
  if (!q1ProductSurfacesEnabled()) {
    list = list.filter((l) => !isQ1Market(l.market));
  }
  return list.filter((l) => {
    const q = picksTabDisplayedQuote(l, myBookie);
    return q != null && q.price + 1e-9 >= PICKS_TAB_RECORD_MIN_PRICE;
  });
}

export function freezePicksTabLegs(input: {
  picks: PickLeg[];
  multis: MultiBet[];
  myBookie?: string;
}): FrozenPicksTabLeg[] {
  const myBookie = input.myBookie ?? PICKS_TAB_RECORD_BOOKIE;
  let eligible = eligiblePicksTabLegs({ ...input, myBookie });
  eligible = dedupePicksTabBestRungPerMarket(
    eligible,
    eligible,
    myBookie,
    {},
    undefined
  );
  return eligible.map((leg) => {
    const quote = picksTabDisplayedQuote(leg, myBookie)!;
    return {
      id: leg.id,
      playerId: leg.playerId,
      playerName: leg.playerName,
      gameId: leg.gameId,
      market: leg.market,
      line: leg.line,
      price: quote.price,
      bookie: quote.bookie,
      rung: picksTabRungPosition(leg, input.picks, myBookie),
      angle: resultsAngleLabel(leg.tags),
    };
  });
}

/** Frozen slate with picksTabLegs on the card but no graded picksTab in results yet. */
export function slateNeedsPicksTabGrading(
  card: { picksTabLegs?: FrozenPicksTabLeg[] } | null,
  prev: { picksTab?: PicksTabResultsBlock } | null
): boolean {
  if (!card?.picksTabLegs?.length) return false;
  if ((prev?.picksTab?.legs?.length ?? 0) > 0) return false;
  if ((prev?.picksTab?.record?.legs ?? 0) > 0) return false;
  return true;
}

export function picksTabLegRowsFromFreeze(
  slateDate: string,
  frozen: FrozenPicksTabLeg[],
  graded: GradedProjectionLeg[]
): PicksTabLegRow[] {
  const byId = new Map(graded.map((g) => [g.id, g]));
  const rows: PicksTabLegRow[] = [];
  for (const s of frozen) {
    const g = byId.get(s.id);
    if (!g || g.result === "pending") continue;
    rows.push({
      id: s.id,
      slateDate,
      playerName: s.playerName,
      market: s.market,
      line: s.line,
      result: g.result,
      price: s.price,
      bookie: s.bookie,
      rung: s.rung,
      angle: s.angle,
    });
  }
  return rows;
}

function emptyStat(): StatRow {
  return { won: 0, lost: 0, void: 0, staked: 0, profit: 0, roi: null };
}

function finishRoi(row: StatRow): void {
  row.staked = Math.round(row.staked * 10000) / 10000;
  row.profit = Math.round(row.profit * 10000) / 10000;
  row.roi = row.staked > 0 ? row.profit / row.staked : null;
}

function addLegResult(row: StatRow & { legs?: number }, result: CardLegResult, stake: number, price: number): void {
  row.legs = (row.legs ?? 0) + 1;
  if (result === "won") {
    row.won += 1;
    row.staked += stake;
    row.profit += stake * (price - 1);
  } else if (result === "lost") {
    row.lost += 1;
    row.staked += stake;
    row.profit -= stake;
  } else if (result === "void") {
    row.void += 1;
  }
}

export interface PicksTabResultsBlock {
  record: StatRow & {
    legs: number;
    hitRate: number | null;
    avgPrice: number | null;
    beatClosePct: number | null;
    avgLegClv: number | null;
  };
  byAngleKind: Record<string, StatRow & { legs: number }>;
  byMarket: Record<string, StatRow & { legs: number }>;
  byPriceBand: Record<string, StatRow & { legs: number }>;
  byRung: Record<string, StatRow & { legs: number }>;
  legs: PicksTabLegRow[];
}

export function aggregatePicksTabStats(
  legs: PicksTabLegRow[],
  clvStore?: ClvStoreFile
): PicksTabResultsBlock {
  const record = {
    ...emptyStat(),
    legs: 0,
    hitRate: null as number | null,
    avgPrice: null as number | null,
    beatClosePct: null as number | null,
    avgLegClv: null as number | null,
  };
  const byAngleKind: PicksTabResultsBlock["byAngleKind"] = {};
  const byMarket: PicksTabResultsBlock["byMarket"] = {};
  const byPriceBand: PicksTabResultsBlock["byPriceBand"] = {};
  const byRung: PicksTabResultsBlock["byRung"] = {};

  let priceSum = 0;
  let clvSum = 0;
  let clvN = 0;
  let beatN = 0;
  let beatDenom = 0;

  for (const leg of legs) {
    if (leg.result === "pending") continue;
    const stake = 1;
    record.legs += 1;
    if (leg.result === "won") {
      record.won += 1;
      record.staked += stake;
      record.profit += stake * (leg.price - 1);
    } else if (leg.result === "lost") {
      record.lost += 1;
      record.staked += stake;
      record.profit -= stake;
    } else if (leg.result === "void") {
      record.void += 1;
    }
    priceSum += leg.price;

    const angleKind = leg.angle === "Other" ? "Non-angle" : "Angle";
    const aRow = byAngleKind[angleKind] ?? { ...emptyStat(), legs: 0 };
    addLegResult(aRow, leg.result, stake, leg.price);
    finishRoi(aRow);
    byAngleKind[angleKind] = aRow;

    const mKey = normalizeResultsMarketKey(leg.market);
    const mRow = byMarket[mKey] ?? { ...emptyStat(), legs: 0 };
    addLegResult(mRow, leg.result, stake, leg.price);
    finishRoi(mRow);
    byMarket[mKey] = mRow;

    const pb = picksTabPriceBandLabel(leg.price);
    const pRow = byPriceBand[pb] ?? { ...emptyStat(), legs: 0 };
    addLegResult(pRow, leg.result, stake, leg.price);
    finishRoi(pRow);
    byPriceBand[pb] = pRow;

    const rungKey = leg.rung === "lowest" ? "Lowest $1.50+ rung" : "Higher rung";
    const rRow = byRung[rungKey] ?? { ...emptyStat(), legs: 0 };
    addLegResult(rRow, leg.result, stake, leg.price);
    finishRoi(rRow);
    byRung[rungKey] = rRow;

    const rec = clvStore?.legs[leg.id];
    if (rec) {
      const clv = sameBookClvForRecord(rec);
      if (clv != null) {
        clvSum += clv;
        clvN += 1;
      }
      if (rec.closingPrice != null && rec.publishedPrice > 1) {
        beatDenom += 1;
        if (legBeatClose(rec.publishedPrice, rec.closingPrice)) beatN += 1;
      }
    }
  }

  finishRoi(record);
  const decided = record.won + record.lost;
  record.hitRate = decided > 0 ? record.won / decided : null;
  record.avgPrice = record.legs ? priceSum / record.legs : null;
  record.avgLegClv = clvN ? clvSum / clvN : null;
  record.beatClosePct = beatDenom ? beatN / beatDenom : null;

  return { record, byAngleKind, byMarket, byPriceBand, byRung, legs };
}
