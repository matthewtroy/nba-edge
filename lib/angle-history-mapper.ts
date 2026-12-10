import type { HistoryLeg, PickLeg, PlayerGameLog } from "./types.js";
import { coalescePts } from "./types.js";
import { gradeLegFromBox } from "./grading.js";
import {
  buildAngleFirstContext,
  classifyLegAngleFirst,
  type AngleLegClassification,
} from "./angle-first-official.js";
import { matchupCountsAsAngle } from "./angle-first-config.js";
import type { DefenseRatingsBundle } from "./defense-ratings.js";
import type { InjuryEntry } from "./types.js";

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

function gameLogToBox(log: PlayerGameLog): {
  minutes: number;
  pts: number;
  reb: number;
  ast: number;
  threes: number;
  q1?: { pts: number; reb: number; ast: number };
} {
  return {
    minutes: log.minutes,
    pts: coalescePts(log.pts),
    reb: log.reb,
    ast: log.ast,
    threes: log.threes ?? 0,
    q1: undefined,
  };
}

/** History legs when present; otherwise grade each priced pick from PIT game log on slate date. */
export function settledRowsForSlatePicks(input: {
  date: string;
  historyLegs: HistoryLeg[];
  picks: PickLeg[];
  injuries?: InjuryEntry[];
  logsByPlayer?: Map<string, PlayerGameLog[]>;
  defense?: DefenseRatingsBundle;
  playerMeta?: Map<string, { defendingTeamId?: string; position?: string }>;
}): SettledAngleRow[] {
  const fromHistory = settledAngleRows(input);
  const covered = new Set(
    fromHistory.filter((r) => r.matchedPick && r.result !== "other").map((r) => r.id)
  );
  const ctx = buildAngleFirstContext({
    picks: input.picks,
    injuries: input.injuries,
    logsByPlayer: input.logsByPlayer,
    defense: input.defense,
    playerMeta: input.playerMeta,
  });
  const extras: SettledAngleRow[] = [];
  for (const pick of input.picks) {
    if (covered.has(pick.id)) continue;
    if (!pick.bestPrice || pick.bestPrice <= 1) continue;
    const logs = input.logsByPlayer?.get(pick.playerId);
    const onDate = logs?.find((g) => g.date === input.date || g.date?.startsWith(input.date));
    if (!onDate) continue;
    const grade = gradeLegFromBox(pick, gameLogToBox(onDate));
    if (grade === "void") continue;
    const result = grade === "hit" ? "hit" : "miss";
    const profitUnits = result === "hit" ? pick.bestPrice - 1 : -1;
    const cls = classifyLegAngleFirst(pick, ctx);
    extras.push({
      id: pick.id,
      date: input.date,
      market: pick.market,
      line: pick.line,
      result,
      modelP: pick.probability,
      profitUnits,
      classification: cls,
      matchedPick: true,
    });
    covered.add(pick.id);
  }
  return [...fromHistory.filter((r) => r.matchedPick), ...extras];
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

export type EvidenceBucket = "ABSENCE" | "ROLE" | "MATCHUP_ONLY" | "PRICE_ONLY";

export type EvidenceBucketRow = {
  bucket: EvidenceBucket;
  market: string;
  legs: number;
  hits: number;
  hitRate: number;
  avgModelP: number;
  roi: number;
  clvSamples: number;
  clvAvg: number;
};

export function evidenceBucketForClassification(
  cls: AngleLegClassification
): EvidenceBucket {
  const kinds = new Set(cls.angles.map((a) => a.kind));
  const matchupOnly =
    kinds.size === 1 && kinds.has("MATCHUP") && matchupCountsAsAngle();
  if (kinds.has("ABSENCE")) return "ABSENCE";
  if (kinds.has("ROLE")) return "ROLE";
  if (matchupOnly) return "MATCHUP_ONLY";
  if (cls.priceOnly || !cls.officialOk || kinds.size === 0) return "PRICE_ONLY";
  if (kinds.has("MATCHUP") && !matchupCountsAsAngle()) return "PRICE_ONLY";
  return "PRICE_ONLY";
}

export function summarizeEvidenceTable(rows: SettledAngleRow[]): {
  combined: Record<EvidenceBucket, Omit<EvidenceBucketRow, "market" | "bucket">>;
  byMarket: EvidenceBucketRow[];
  note: string;
} {
  const acc = (
    bucket: EvidenceBucket,
    market: string,
    modelP: number,
    hit: boolean,
    profit: number,
    clv?: number
  ) => {
    const key = `${bucket}|${market}`;
    const cur = byKey.get(key) ?? {
      bucket,
      market,
      legs: 0,
      hits: 0,
      hitRate: 0,
      avgModelP: 0,
      roi: 0,
      clvSamples: 0,
      clvAvg: 0,
      _pSum: 0,
      _clvSum: 0,
    };
    cur.legs += 1;
    if (hit) cur.hits += 1;
    cur._pSum += modelP;
    cur.roi += profit;
    if (clv != null && Number.isFinite(clv)) {
      cur.clvSamples += 1;
      cur._clvSum += clv;
    }
    byKey.set(key, cur);
  };

  const byKey = new Map<
    string,
    EvidenceBucketRow & { _pSum: number; _clvSum: number }
  >();

  for (const r of rows) {
    if (r.result === "other" || !r.matchedPick) continue;
    const bucket = evidenceBucketForClassification(r.classification);
    const hit = r.result === "hit";
    acc(bucket, r.market, r.modelP, hit, r.profitUnits);
  }

  const byMarket: EvidenceBucketRow[] = [];
  const combined: Record<
    EvidenceBucket,
    Omit<EvidenceBucketRow, "market" | "bucket">
  > = {
    ABSENCE: { legs: 0, hits: 0, hitRate: 0, avgModelP: 0, roi: 0, clvSamples: 0, clvAvg: 0 },
    ROLE: { legs: 0, hits: 0, hitRate: 0, avgModelP: 0, roi: 0, clvSamples: 0, clvAvg: 0 },
    MATCHUP_ONLY: {
      legs: 0,
      hits: 0,
      hitRate: 0,
      avgModelP: 0,
      roi: 0,
      clvSamples: 0,
      clvAvg: 0,
    },
    PRICE_ONLY: {
      legs: 0,
      hits: 0,
      hitRate: 0,
      avgModelP: 0,
      roi: 0,
      clvSamples: 0,
      clvAvg: 0,
    },
  };

  for (const row of byKey.values()) {
    const finalized: EvidenceBucketRow = {
      bucket: row.bucket,
      market: row.market,
      legs: row.legs,
      hits: row.hits,
      hitRate: row.legs ? row.hits / row.legs : 0,
      avgModelP: row.legs ? row._pSum / row.legs : 0,
      roi: row.roi,
      clvSamples: row.clvSamples,
      clvAvg: row.clvSamples ? row._clvSum / row.clvSamples : 0,
    };
    byMarket.push(finalized);
    const c = combined[finalized.bucket];
    c.legs += finalized.legs;
    c.hits += finalized.hits;
    c.roi += finalized.roi;
    c.avgModelP += finalized.avgModelP * finalized.legs;
    c.clvSamples += finalized.clvSamples;
    c.clvAvg += finalized.clvAvg * finalized.clvSamples;
  }

  for (const b of Object.keys(combined) as EvidenceBucket[]) {
    const c = combined[b];
    c.hitRate = c.legs ? c.hits / c.legs : 0;
    c.avgModelP = c.legs ? c.avgModelP / c.legs : 0;
    c.clvAvg = c.clvSamples ? c.clvAvg / c.clvSamples : 0;
  }

  const note =
    "CLV not on history legs; ROI uses 1u best price at settle. Small-sample buckets flagged in doc.";

  return { combined, byMarket, note };
}

export function summarizeValueOnlyEvidence(
  picks: PickLeg[],
  rows: SettledAngleRow[]
): Record<
  EvidenceBucket,
  { legs: number; hits: number; hitRate: number; avgModelP: number; roi: number }
> {
  const pickById = new Map(picks.map((p) => [p.id, p]));
  const empty = {
    ABSENCE: { legs: 0, hits: 0, hitRate: 0, avgModelP: 0, roi: 0 },
    ROLE: { legs: 0, hits: 0, hitRate: 0, avgModelP: 0, roi: 0 },
    MATCHUP_ONLY: { legs: 0, hits: 0, hitRate: 0, avgModelP: 0, roi: 0 },
    PRICE_ONLY: { legs: 0, hits: 0, hitRate: 0, avgModelP: 0, roi: 0 },
  };
  for (const r of rows) {
    if (r.result === "other" || !r.matchedPick) continue;
    const pick = pickById.get(r.id);
    if (!pick?.bestPrice || pick.bestPrice <= 1) continue;
    const ev = pick.probability * pick.bestPrice - 1;
    if (ev < 0.08 - 1e-9) continue;
    const bucket = evidenceBucketForClassification(r.classification);
    const b = empty[bucket];
    b.legs += 1;
    b.roi += r.profitUnits;
    b.avgModelP += r.modelP;
    if (r.result === "hit") b.hits += 1;
  }
  for (const b of Object.values(empty)) {
    b.hitRate = b.legs ? b.hits / b.legs : 0;
    b.avgModelP = b.legs ? b.avgModelP / b.legs : 0;
  }
  return empty;
}