import { BET_LABELS } from "./official-bet-settle.js";
import type { MultiType } from "./types.js";

export const SUSPECT_CLOSE_GAP = 0.3;

export type ScorecardLegResult = "won" | "lost" | "void" | "pending";

export type ScorecardPricePoint = { price: number; at?: string };

export type ScorecardLeg = {
  id: string;
  playerName: string;
  market: string;
  line: number;
  fairAtPublish: number;
  publishPrice: number;
  firstScout?: ScorecardPricePoint;
  secondScout?: ScorecardPricePoint;
  publishAt?: string;
  earlyClose?: ScorecardPricePoint;
  finalClose?: ScorecardPricePoint;
  /** Other my-bookie prices at the close that was used. */
  otherBookieClosePrices?: number[];
  closeLine?: number;
  result: ScorecardLegResult;
};

export type ScorecardBet = {
  slateDate: string;
  source: "official" | "draft";
  type: string;
  label: string;
  bookie: string;
  stake: number;
  /** Combined price shown on the card. */
  shownPrice: number;
  legs: ScorecardLeg[];
  /** When results.json already settled the bet, keep that P&L. */
  settled?: {
    result: ScorecardLegResult;
    profitUnits: number | null;
    stakeUnits: number;
  };
};

export type ScorecardTypeRow = {
  type: string;
  bets: number;
  wins: number;
  units: number;
  pnl: number;
  roi: number | null;
  meanBetClv: number | null;
  beatClosePct: number | null;
  meanFirstScoutToClose: number | null;
  suspectCloses: number;
  excludedFromMeans: number;
  earlyCloseFallbacks: number;
};

export type FairSplitRow = {
  side: "Over fair" | "Under fair";
  legs: number;
  hitRate: number | null;
  meanClv: number | null;
  roi: number | null;
  suspectCloses: number;
};

export type BetScorecardWindow = {
  id: "7" | "30" | "all";
  label: string;
  rows: ScorecardTypeRow[];
};

export type BetScorecard = {
  generatedAt: string;
  today: string;
  windows: BetScorecardWindow[];
  mainPlayFairSplit: { window: string; rows: FairSplitRow[] }[];
  bets: number;
  draftBets: number;
  note: string;
};

export function priceProduct(prices: number[]): number {
  return prices.reduce((product, price) => product * price, 1);
}

/** Bet CLV = publish combined / close combined − 1. */
export function betClvFromCombined(publishCombined: number, closeCombined: number): number {
  return publishCombined / closeCombined - 1;
}

export function median(values: number[]): number | null {
  const nums = values.filter((n) => Number.isFinite(n)).sort((a, b) => a - b);
  if (!nums.length) return null;
  const mid = Math.floor(nums.length / 2);
  if (nums.length % 2) return nums[mid]!;
  return (nums[mid - 1]! + nums[mid]!) / 2;
}

export function closeIsSuspect(input: {
  takenPrice: number;
  otherBookiePrices?: number[];
  takenLine: number;
  closeLine?: number;
}): { suspect: boolean; reason?: string } {
  if (input.closeLine != null && Math.abs(input.closeLine - input.takenLine) > 1e-9) {
    return { suspect: true, reason: "line does not match" };
  }
  const others = (input.otherBookiePrices ?? []).filter((p) => p > 1);
  const mid = median(others);
  if (mid != null && mid > 0 && Math.abs(input.takenPrice - mid) / mid > SUSPECT_CLOSE_GAP) {
    return {
      suspect: true,
      reason: "taken price more than 30% from the median of my other bookies",
    };
  }
  return { suspect: false };
}

export type LegCloseChoice = { price: number; source: "final" | "early" };

export function legCloseChoice(leg: ScorecardLeg): LegCloseChoice | null {
  if (leg.finalClose && leg.finalClose.price > 1) {
    return { price: leg.finalClose.price, source: "final" };
  }
  if (leg.earlyClose && leg.earlyClose.price > 1) {
    return { price: leg.earlyClose.price, source: "early" };
  }
  return null;
}

function standingLegs(bet: ScorecardBet): ScorecardLeg[] {
  return bet.legs.filter((leg) => leg.result !== "void");
}

export function settleScorecardBet(bet: ScorecardBet): {
  result: ScorecardLegResult;
  settledPrice: number | null;
  profit: number | null;
} {
  if (bet.settled) {
    return {
      result: bet.settled.result,
      settledPrice: null,
      profit: bet.settled.profitUnits,
    };
  }
  const results = bet.legs.map((leg) => leg.result);
  if (!results.length || results.every((r) => r === "void")) {
    return { result: "void", settledPrice: null, profit: 0 };
  }
  if (results.some((r) => r === "pending")) {
    return { result: "pending", settledPrice: null, profit: null };
  }
  const active = standingLegs(bet);
  const settledPrice = priceProduct(active.map((leg) => leg.publishPrice));
  if (active.some((leg) => leg.result === "lost")) {
    return { result: "lost", settledPrice, profit: -bet.stake };
  }
  if (active.every((leg) => leg.result === "won")) {
    return { result: "won", settledPrice, profit: bet.stake * (settledPrice - 1) };
  }
  return { result: "lost", settledPrice, profit: -bet.stake };
}

export type BetCloseMath = {
  publishCombined: number | null;
  closeCombined: number | null;
  closeSource: "final" | "early" | null;
  clv: number | null;
  firstToClose: number | null;
  suspect: boolean;
  suspectCloses: number;
};

/** Combined prices are the product of leg prices at the same bookie (leg-product proxy for SGMs). */
export function betCloseMath(bet: ScorecardBet): BetCloseMath {
  const legs = standingLegs(bet);
  if (!legs.length) {
    return {
      publishCombined: null,
      closeCombined: null,
      closeSource: null,
      clv: null,
      firstToClose: null,
      suspect: false,
      suspectCloses: 0,
    };
  }
  let suspectCloses = 0;
  const publishPrices: number[] = [];
  const closePrices: number[] = [];
  const firstPrices: number[] = [];
  let usedEarly = false;
  let missingClose = false;
  let missingFirst = false;
  for (const leg of legs) {
    if (!(leg.publishPrice > 1)) {
      missingClose = true;
      continue;
    }
    publishPrices.push(leg.publishPrice);
    const close = legCloseChoice(leg);
    if (!close) {
      missingClose = true;
    } else {
      closePrices.push(close.price);
      if (close.source === "early") usedEarly = true;
      const suspect = closeIsSuspect({
        takenPrice: close.price,
        otherBookiePrices: leg.otherBookieClosePrices,
        takenLine: leg.line,
        closeLine: leg.closeLine,
      });
      if (suspect.suspect) suspectCloses += 1;
    }
    if (leg.firstScout && leg.firstScout.price > 1) firstPrices.push(leg.firstScout.price);
    else missingFirst = true;
  }
  const publishCombined = publishPrices.length === legs.length ? priceProduct(publishPrices) : null;
  const closeCombined =
    !missingClose && closePrices.length === legs.length ? priceProduct(closePrices) : null;
  const clv =
    publishCombined != null && closeCombined != null && closeCombined > 1
      ? betClvFromCombined(publishCombined, closeCombined)
      : null;
  const firstCombined =
    !missingFirst && firstPrices.length === legs.length ? priceProduct(firstPrices) : null;
  const firstToClose =
    firstCombined != null && closeCombined != null && closeCombined > 1
      ? betClvFromCombined(firstCombined, closeCombined)
      : null;
  return {
    publishCombined,
    closeCombined,
    closeSource: closeCombined == null ? null : usedEarly ? "early" : "final",
    clv,
    firstToClose,
    suspect: suspectCloses > 0,
    suspectCloses,
  };
}

function sydneyYmd(now: Date): string {
  return now.toLocaleDateString("en-CA", { timeZone: "Australia/Sydney" });
}

function addDays(ymd: string, days: number): string {
  const [y, m, d] = ymd.split("-").map(Number);
  const dt = new Date(Date.UTC(y!, (m ?? 1) - 1, d ?? 1));
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

function inWindow(slateDate: string, days: number | null, today: string): boolean {
  if (days == null) return slateDate <= today;
  return slateDate >= addDays(today, -(days - 1)) && slateDate <= today;
}

function mean(values: number[]): number | null {
  if (!values.length) return null;
  return values.reduce((sum, n) => sum + n, 0) / values.length;
}

const EXTRA_BET_LABELS: Record<string, string> = {
  alert: "Alert",
  "R1-ramp": "R1-ramp",
  "R1-rate": "R1-rate",
};

function typeLabel(bet: ScorecardBet): string {
  const known = EXTRA_BET_LABELS[bet.type] ?? (BET_LABELS as Record<string, string>)[bet.type];
  const base = known ?? bet.label ?? bet.type;
  return bet.source === "draft" ? `${base} (draft)` : base;
}

function rowFor(type: string, bets: ScorecardBet[]): ScorecardTypeRow {
  let wins = 0;
  let units = 0;
  let pnl = 0;
  let suspectCloses = 0;
  let excludedFromMeans = 0;
  let earlyCloseFallbacks = 0;
  const clvs: number[] = [];
  const moves: number[] = [];
  let beat = 0;
  let beatN = 0;
  for (const bet of bets) {
    const settled = settleScorecardBet(bet);
    const math = betCloseMath(bet);
    suspectCloses += math.suspectCloses;
    if (settled.result === "won") wins += 1;
    if (settled.result === "won" || settled.result === "lost" || settled.result === "void") {
      const stake = bet.settled?.stakeUnits ?? bet.stake;
      if (settled.profit != null && stake > 0) {
        units += stake;
        pnl += settled.profit;
      }
    }
    if (math.suspect) {
      excludedFromMeans += 1;
      continue;
    }
    if (math.closeSource === "early") earlyCloseFallbacks += 1;
    if (math.clv != null) {
      clvs.push(math.clv);
      beatN += 1;
      if (math.clv > 0) beat += 1;
    }
    if (math.firstToClose != null) moves.push(math.firstToClose);
  }
  return {
    type,
    bets: bets.length,
    wins,
    units,
    pnl,
    roi: units > 0 ? pnl / units : null,
    meanBetClv: mean(clvs),
    beatClosePct: beatN > 0 ? beat / beatN : null,
    meanFirstScoutToClose: mean(moves),
    suspectCloses,
    excludedFromMeans,
    earlyCloseFallbacks,
  };
}

const TYPE_ORDER = [
  "alert",
  "R1-ramp",
  "R1-rate",
  "mainPlay",
  "doubleUp",
  "booster",
  "longshot",
  "boostSgm",
  "crossGameSgm",
  "q1Multi",
];

/** Alert rows record the price at the moment we flagged the rung, for CLV. */
export function alertScorecardBet(input: {
  slateDate: string;
  playerName: string;
  market: string;
  line: number;
  bookie: string;
  alertPrice: number;
  fair: number;
  at: string;
  closePrice?: number;
  closeAt?: string;
}): ScorecardBet {
  return {
    slateDate: input.slateDate,
    source: "official",
    type: "alert",
    label: "Alert",
    bookie: input.bookie,
    stake: 1,
    shownPrice: input.alertPrice,
    legs: [
      {
        id: `alert-${input.playerName}-${input.market}-${input.line}`,
        playerName: input.playerName,
        market: input.market,
        line: input.line,
        fairAtPublish: input.fair,
        publishPrice: input.alertPrice,
        publishAt: input.at,
        ...(input.closePrice != null && input.closePrice > 1
          ? { finalClose: { price: input.closePrice, at: input.closeAt } }
          : {}),
        result: "pending",
      },
    ],
  };
}

/** Per-minute cap angles are their own scorecard rows. */
export function r1RateScorecardBet(input: {
  slateDate: string;
  playerName: string;
  sentence: string;
  market: string;
  line: number;
  bookie: string;
  price: number;
  fair: number;
}): ScorecardBet {
  return {
    slateDate: input.slateDate,
    source: "official",
    type: "R1-rate",
    label: input.sentence,
    bookie: input.bookie,
    stake: 1,
    shownPrice: input.price,
    legs: [
      {
        id: `r1-rate-${input.playerName}-${input.market}-${input.line}`,
        playerName: input.playerName,
        market: input.market,
        line: input.line,
        fairAtPublish: input.fair,
        publishPrice: input.price,
        result: "pending",
      },
    ],
  };
}

/** Ramp angles are their own scorecard rows so the minutes path is tracked. */
export function rampScorecardBet(input: {
  slateDate: string;
  playerName: string;
  sentence: string;
  market: string;
  line: number;
  bookie: string;
  price: number;
  fair: number;
}): ScorecardBet {
  return {
    slateDate: input.slateDate,
    source: "official",
    type: "R1-ramp",
    label: input.sentence,
    bookie: input.bookie,
    stake: 1,
    shownPrice: input.price,
    legs: [
      {
        id: `ramp-${input.playerName}-${input.market}-${input.line}`,
        playerName: input.playerName,
        market: input.market,
        line: input.line,
        fairAtPublish: input.fair,
        publishPrice: input.price,
        result: "pending",
      },
    ],
  };
}

function orderedGroups(bets: ScorecardBet[]): { type: string; bets: ScorecardBet[] }[] {
  const groups = new Map<string, ScorecardBet[]>();
  for (const bet of bets) {
    const key = `${bet.source}:${bet.type}`;
    const list = groups.get(key) ?? [];
    list.push(bet);
    groups.set(key, list);
  }
  const keys = [...groups.keys()].sort((a, b) => {
    const [srcA, typeA] = a.split(":");
    const [srcB, typeB] = b.split(":");
    const ia = TYPE_ORDER.indexOf(typeA ?? "");
    const ib = TYPE_ORDER.indexOf(typeB ?? "");
    const oa = ia === -1 ? 99 : ia;
    const ob = ib === -1 ? 99 : ib;
    if (oa !== ob) return oa - ob;
    if (srcA !== srcB) return srcA === "official" ? -1 : 1;
    return a.localeCompare(b);
  });
  return keys.map((key) => {
    const list = groups.get(key) ?? [];
    return { type: typeLabel(list[0]!), bets: list };
  });
}

function fairSide(leg: ScorecardLeg): "Over fair" | "Under fair" | null {
  if (!(leg.publishPrice > 1) || !(leg.fairAtPublish > 1)) return null;
  return leg.publishPrice + 1e-9 >= leg.fairAtPublish ? "Over fair" : "Under fair";
}

function fairSplit(bets: ScorecardBet[]): FairSplitRow[] {
  const buckets: Record<"Over fair" | "Under fair", ScorecardLeg[]> = {
    "Over fair": [],
    "Under fair": [],
  };
  for (const bet of bets) {
    if (bet.type !== "mainPlay") continue;
    for (const leg of bet.legs) {
      const side = fairSide(leg);
      if (side) buckets[side].push(leg);
    }
  }
  return (["Over fair", "Under fair"] as const).map((side) => {
    const legs = buckets[side];
    let won = 0;
    let lost = 0;
    let staked = 0;
    let pnl = 0;
    const clvs: number[] = [];
    let suspectCloses = 0;
    for (const leg of legs) {
      if (leg.result === "won" || leg.result === "lost") {
        staked += 1;
        if (leg.result === "won") {
          won += 1;
          pnl += leg.publishPrice - 1;
        } else {
          lost += 1;
          pnl -= 1;
        }
      }
      const close = legCloseChoice(leg);
      const suspect = close
        ? closeIsSuspect({
            takenPrice: close.price,
            otherBookiePrices: leg.otherBookieClosePrices,
            takenLine: leg.line,
            closeLine: leg.closeLine,
          }).suspect
        : false;
      if (suspect) {
        suspectCloses += 1;
        continue;
      }
      if (close && leg.publishPrice > 1) clvs.push(leg.publishPrice / close.price - 1);
    }
    const decided = won + lost;
    return {
      side,
      legs: legs.length,
      hitRate: decided > 0 ? won / decided : null,
      meanClv: mean(clvs),
      roi: staked > 0 ? pnl / staked : null,
      suspectCloses,
    };
  });
}

export function buildBetScorecard(bets: ScorecardBet[], now = new Date()): BetScorecard {
  const today = sydneyYmd(now);
  const windows: { id: "7" | "30" | "all"; label: string; days: number | null }[] = [
    { id: "7", label: "Last 7 days", days: 7 },
    { id: "30", label: "Last 30 days", days: 30 },
    { id: "all", label: "All", days: null },
  ];
  return {
    generatedAt: now.toISOString(),
    today,
    windows: windows.map((window) => {
      const slice = bets.filter((bet) => inWindow(bet.slateDate, window.days, today));
      const groups = orderedGroups(slice);
      const rows = groups.map((group) => rowFor(group.type, group.bets));
      if (slice.length) rows.push(rowFor("Overall", slice));
      return { id: window.id, label: window.label, rows };
    }),
    mainPlayFairSplit: windows.map((window) => ({
      window: window.label,
      rows: fairSplit(bets.filter((bet) => inWindow(bet.slateDate, window.days, today))),
    })),
    bets: bets.length,
    draftBets: bets.filter((bet) => bet.source === "draft").length,
    note:
      "Combined price is the product of leg prices at the same bookie (leg-product proxy for SGMs). " +
      "Bet CLV is publish combined / final combined close − 1. When the final close is missing, CLV uses the early close (~75 min before tip) and that fallback is counted. " +
      "A close is left out of the means when the taken price is more than 30% from the median of the other bookies, or the line does not match. " +
      "Void legs drop out of the multi the way bookies do. All-legs CLV stays a secondary market-movement line.",
  };
}

function pct(n: number | null): string {
  if (n == null || !Number.isFinite(n)) return "—";
  return `${(n * 100).toFixed(1)}%`;
}

function units(n: number): string {
  const sign = n > 0.004 ? "+" : n < -0.004 ? "−" : "";
  return `${sign}${Math.abs(n).toFixed(2)}`;
}

function cell(n: number | null, digits = 2): string {
  if (n == null || !Number.isFinite(n)) return "—";
  return n.toFixed(digits);
}

function typeTable(rows: ScorecardTypeRow[]): string {
  const header =
    "| Type | Bets | Wins | Units | P&L | ROI | Mean bet CLV | Beat close | First scout → close | Suspect closes |";
  const rule = "| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |";
  if (!rows.length) return `${header}\n${rule}\n| — | 0 | 0 | 0.00 | 0.00 | — | — | — | — | 0 |`;
  const body = rows.map((row) => {
    const excluded =
      row.excludedFromMeans > 0 ? ` (${row.excludedFromMeans} excluded from means)` : "";
    const early =
      row.earlyCloseFallbacks > 0 ? `; ${row.earlyCloseFallbacks} used early close` : "";
    return `| ${row.type} | ${row.bets} | ${row.wins} | ${row.units.toFixed(2)} | ${units(row.pnl)} | ${pct(row.roi)} | ${pct(row.meanBetClv)} | ${pct(row.beatClosePct)} | ${pct(row.meanFirstScoutToClose)} | ${row.suspectCloses}${excluded}${early} |`;
  });
  return [header, rule, ...body].join("\n");
}

function splitTable(rows: FairSplitRow[]): string {
  const header = "| Side at publish | Legs | Hit rate | Mean CLV | ROI | Suspect closes |";
  const rule = "| --- | ---: | ---: | ---: | ---: | ---: |";
  const body = rows.map(
    (row) =>
      `| ${row.side} | ${row.legs} | ${pct(row.hitRate)} | ${pct(row.meanClv)} | ${pct(row.roi)} | ${row.suspectCloses} |`
  );
  return [header, rule, ...body].join("\n");
}

export function renderBetScorecardMarkdown(card: BetScorecard): string {
  const when = new Date(card.generatedAt).toLocaleString("en-AU", {
    timeZone: "Australia/Sydney",
    hour12: false,
  });
  const parts = [
    "# Bet scorecard",
    "",
    `Generated ${when} Sydney. ${card.bets} recommended bets, ${card.draftBets} labelled draft.`,
    "",
    card.note,
    "",
  ];
  for (const window of card.windows) {
    parts.push(`## ${window.label}`, "", typeTable(window.rows), "");
  }
  parts.push("## Main Play legs vs fair at publish", "");
  for (const split of card.mainPlayFairSplit) {
    parts.push(`### ${split.window}`, "", splitTable(split.rows), "");
  }
  parts.push(
    "All-legs CLV is the secondary market-movement line on the Results tab. It is not this scorecard.",
    ""
  );
  return parts.join("\n");
}

export function scorecardTypeName(type: MultiType, draft = false): string {
  const base = BET_LABELS[type];
  return draft ? `${base} (draft)` : base;
}
