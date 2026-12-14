import { execSync } from "child_process";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { readHistoryOddsMap, readHistoryInjuries } from "./history-odds-map.js";
import { readHistorySlate } from "./history-slate.js";
import { bootstrapStemPicksFromHistoryOdds } from "./offline-slate-bootstrap.js";
import type {
  HistoryLeg,
  InjuryEntry,
  MultiBet,
  MultiNotBuilt,
  PickLeg,
  PlayerGameLog,
  SlateGame,
} from "./types.js";
import type { DefenseRatingsBundle } from "./defense-ratings.js";
import type { GameLogCacheFile } from "./game-log-cache.js";
import { stampLegacyLogSources } from "./game-log-cache.js";
import { buildDefenseRatings } from "./defense-ratings.js";
import {
  buildPlayerPositionRanks,
  type PlayerPositionRankMap,
} from "./player-position-rank.js";
import { pitScopedGameLogCache } from "./point-in-time-audit.js";
import { runModel, type ModelPlayer } from "../scripts/model-engine.js";
import { parseOddsKey } from "./odds.js";
import { bestHistoryQuoteForKey, historyQuotePrice } from "./history-odds-quote.js";
import type { HistoryOddsQuote } from "./history-odds-quote.js";
import { computeCalibration } from "./grading.js";
import { legPriceAtBookie } from "./single-bookie.js";
import { freezeLegTier, type LegTier } from "./leg-tier.js";
import { cardTierForLegs } from "./card-tier.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export function fromDataBranch(rel: string): string {
  return execSync(`git show origin/data:${rel}`, {
    cwd: ROOT,
    encoding: "utf8",
    maxBuffer: 96 * 1024 * 1024,
  });
}

function tryFromData(rel: string): string | null {
  try {
    return fromDataBranch(rel);
  } catch {
    return null;
  }
}

function readJsonLocalOrBranch<T>(dataRoot: string, rel: string): T {
  const local = path.join(dataRoot, rel.replace(/^public\/data\//, ""));
  if (fs.existsSync(local)) {
    return JSON.parse(fs.readFileSync(local, "utf8")) as T;
  }
  return JSON.parse(fromDataBranch(rel)) as T;
}

/** Prefer public/data/history/<date>/odds.json when present (local or data branch). */
export function loadOddsForOfflineSlate(
  date: string,
  dataRoot: string,
  published: PickLeg[]
): {
  oddsMap: Map<string, { price: number; bookie: string }>;
  allOddsMap: Map<string, Record<string, number>>;
} {
  const hist =
    readHistoryOddsMap(dataRoot, date) ??
    (() => {
      const rel = `public/data/history/${date}/odds.json`;
      const raw = tryFromData(rel);
      if (!raw) return null;
      try {
        const parsed = JSON.parse(raw) as Record<string, Record<string, HistoryOddsQuote>>;
        const map = new Map<string, Record<string, HistoryOddsQuote>>();
        for (const [k, v] of Object.entries(parsed)) map.set(k, v);
        return map;
      } catch {
        return null;
      }
    })();
  if (hist && hist.size > 0) {
    const oddsMap = new Map<string, { price: number; bookie: string }>();
    const allOddsMap = new Map<string, Record<string, number>>();
    for (const [key, books] of hist) {
      const best = bestHistoryQuoteForKey(books);
      if (best && best.price > 1) oddsMap.set(key, { price: best.price, bookie: best.bookie });
      const flat: Record<string, number> = {};
      for (const [bookie, quote] of Object.entries(books)) {
        flat[bookie] = historyQuotePrice(quote);
      }
      allOddsMap.set(key, flat);
    }
    return { oddsMap, allOddsMap };
  }
  return buildOddsFromPicks(published);
}

function buildOddsFromPicks(picks: PickLeg[]): {
  oddsMap: Map<string, { price: number; bookie: string }>;
  allOddsMap: Map<string, Record<string, number>>;
} {
  const oddsMap = new Map<string, { price: number; bookie: string }>();
  const allOddsMap = new Map<string, Record<string, number>>();
  for (const leg of picks) {
    const key = parseOddsKey(leg.playerName, leg.market, leg.line);
    if (leg.bestPrice != null && leg.bestBookie) {
      oddsMap.set(key, { price: leg.bestPrice, bookie: leg.bestBookie });
    }
    if (leg.bookiePrices && Object.keys(leg.bookiePrices).length) {
      allOddsMap.set(key, { ...leg.bookiePrices });
    }
  }
  return { oddsMap, allOddsMap };
}

function mulberry32(seed: number): () => number {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shufflePlayerLogsAmongRoster(
  players: ModelPlayer[],
  slateDate: string
): Map<string, PlayerGameLog[]> {
  const rng = mulberry32(
    [...slateDate].reduce((s, c) => s + c.charCodeAt(0), 0) ^ players.length
  );
  const pools = players.map((p) => [...p.gameLogs]);
  for (let i = pools.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [pools[i], pools[j]] = [pools[j]!, pools[i]!];
  }
  const out = new Map<string, PlayerGameLog[]>();
  players.forEach((p, i) => out.set(p.id, pools[i]!));
  return out;
}

function playerMetaFromPicks(
  picks: PickLeg[],
  slate: SlateGame[],
  cache: GameLogCacheFile
): Map<string, { teamId: string; position?: string }> {
  const meta = new Map<string, { teamId: string; position?: string }>();
  for (const leg of picks) {
    if (meta.has(leg.playerId)) continue;
    const game = slate.find((g) => g.id === leg.gameId);
    if (!game) continue;
    const home = game.homeTeam === leg.team;
    meta.set(leg.playerId, {
      teamId: home ? game.homeTeamId : game.awayTeamId,
      position: cache[leg.playerId]?.position,
    });
  }
  return meta;
}

function playersFromPicks(
  picks: PickLeg[],
  slate: SlateGame[],
  cache: GameLogCacheFile
): ModelPlayer[] {
  const seen = new Set<string>();
  const out: ModelPlayer[] = [];
  for (const leg of picks) {
    if (seen.has(leg.playerId)) continue;
    seen.add(leg.playerId);
    const game = slate.find((g) => g.id === leg.gameId);
    if (!game) continue;
    const home = game.homeTeam === leg.team;
    const logs = stampLegacyLogSources(cache[leg.playerId]?.logs ?? []);
    const mins = logs.reduce((s, g) => s + g.minutes, 0) / Math.max(1, logs.length);
    out.push({
      id: leg.playerId,
      name: leg.playerName,
      gameId: leg.gameId,
      teamName: leg.team,
      teamId: home ? game.homeTeamId : game.awayTeamId,
      opponent: leg.opponent,
      opponentTeamId: home ? game.awayTeamId : game.homeTeamId,
      position: "G",
      headshotUrl: leg.headshotUrl,
      seasonAvgMinutes: mins,
      gameLogs: logs,
    });
  }
  return out;
}

export type RunOfflineSlateOpts = {
  dataRoot?: string;
  /** Permute game logs across slate players — placebo / anti-leak check. */
  shufflePlayerLogs?: boolean;
  /** When set (PLAYBOOK PIT backtest), use this injury snapshot instead of history/final slate file. */
  injuries?: InjuryEntry[];
};

export function runOfflineSlate(
  date: string,
  cache: GameLogCacheFile,
  opts?: RunOfflineSlateOpts
): {
  picks: PickLeg[];
  multis: MultiBet[];
  multisPayload: { bets: MultiBet[]; notBuilt: MultiNotBuilt[] };
  slate: SlateGame[];
} {
  const dataRoot = opts?.dataRoot ?? ROOT;
  let slate: SlateGame[];
  try {
    slate = readJsonLocalOrBranch<SlateGame[]>(dataRoot, `public/data/${date}/slate.json`);
  } catch {
    const histSlate = readHistorySlate(dataRoot, date);
    if (!histSlate?.length) throw new Error(`no slate for ${date}`);
    slate = histSlate;
  }
  const historyInj = readHistoryInjuries<InjuryEntry[]>(dataRoot, date);
  let fileInjuries: InjuryEntry[] = [];
  if (!opts?.injuries && !historyInj) {
    try {
      fileInjuries = readJsonLocalOrBranch<InjuryEntry[]>(
        dataRoot,
        `public/data/${date}/injuries.json`
      );
    } catch {
      fileInjuries = [];
    }
  }
  const injuries = opts?.injuries ?? historyInj ?? fileInjuries;
  let published: PickLeg[] = [];
  try {
    published = readJsonLocalOrBranch<PickLeg[]>(dataRoot, `public/data/${date}/picks.json`);
  } catch {
    published = [];
  }
  if (!published.length) {
    const histOdds = readHistoryOddsMap(dataRoot, date);
    if (histOdds?.size) {
      published = bootstrapStemPicksFromHistoryOdds({
        slate,
        historyOdds: histOdds,
        cache,
        rootDir: ROOT,
        slateDate: date,
      });
    }
    if (!published.length) {
      throw new Error(`no published or bootstrap stem picks for ${date}`);
    }
  }
  const slateGameIds = new Set(slate.map((g) => g.id));
  const pitCache = pitScopedGameLogCache(cache, date, slateGameIds);
  const playerMeta = playerMetaFromPicks(published, slate, pitCache);
  const defense: DefenseRatingsBundle = buildDefenseRatings(pitCache, playerMeta);
  const positionRanks: PlayerPositionRankMap | undefined = buildPlayerPositionRanks(
    pitCache,
    playerMeta
  );
  const oddsAt = published[0]?.oddsPulledAt ?? new Date().toISOString();
  let players = playersFromPicks(published, slate, pitCache);
  if (opts?.shufflePlayerLogs) {
    const shuffled = shufflePlayerLogsAmongRoster(players, date);
    players = players.map((p) => ({ ...p, gameLogs: shuffled.get(p.id) ?? p.gameLogs }));
  }
  const rosterIds = new Set(players.map((p) => p.id));
  const { oddsMap, allOddsMap } = loadOddsForOfflineSlate(date, dataRoot, published);

  const modelOut = runModel({
    rootDir: ROOT,
    dataRoot,
    slate,
    injuries,
    players,
    rosterIds,
    oddsMap,
    allOddsMap,
    oddsPulledAt: oddsAt,
    minEdge: 1.08,
    defense,
    positionRanks,
    matchupSignalsEnabled: true,
    slateTipDate: date,
    persistInjuryCombineLog: false,
  });

  const notBuilt = modelOut.multisPayload?.notBuilt ?? [];
  return {
    picks: modelOut.picks,
    multis: modelOut.multis,
    multisPayload: { bets: modelOut.multis, notBuilt },
    slate,
  };
}

export function repricedProbabilityByLegId(dates: string[], cache: GameLogCacheFile): Map<string, number> {
  const map = new Map<string, number>();
  for (const date of dates) {
    try {
      const { picks } = runOfflineSlate(date, cache);
      for (const p of picks) map.set(p.id, p.probability);
    } catch (e) {
      console.warn(`offline slate ${date} skipped:`, e);
    }
  }
  return map;
}

export function historyLegsFromData(): HistoryLeg[] {
  const history = JSON.parse(fromDataBranch("public/data/history.json")) as { legs: HistoryLeg[] };
  return history.legs.filter((l) => l.result && l.result !== "void");
}

export function calibrationBeforeAfter(cache: GameLogCacheFile): {
  before: ReturnType<typeof computeCalibration>;
  after: ReturnType<typeof computeCalibration>;
  injuryBefore: ReturnType<typeof computeCalibration>;
  injuryAfter: ReturnType<typeof computeCalibration>;
  otherBefore: ReturnType<typeof computeCalibration>;
  otherAfter: ReturnType<typeof computeCalibration>;
} {
  const legs = historyLegsFromData();
  const dates = [...new Set(legs.map((l) => l.date).filter((d) => d.startsWith("2026-")))];
  const repriced = repricedProbabilityByLegId(dates, cache);
  const before = computeCalibration(legs);
  const afterLegs = legs.map((l) => ({
    ...l,
    probability: repriced.get(l.id) ?? l.probability,
  }));
  const after = computeCalibration(afterLegs);

  const injuryIds = injuryBoostedPickIds();
  const injLegs = legs.filter((l) => injuryIds.has(l.id));
  const othLegs = legs.filter((l) => !injuryIds.has(l.id));
  const injuryBefore = computeCalibration(injLegs);
  const injuryAfter = computeCalibration(
    injLegs.map((l) => ({ ...l, probability: repriced.get(l.id) ?? l.probability }))
  );
  const otherBefore = computeCalibration(othLegs);
  const otherAfter = computeCalibration(
    othLegs.map((l) => ({ ...l, probability: repriced.get(l.id) ?? l.probability }))
  );

  return { before, after, injuryBefore, injuryAfter, otherBefore, otherAfter };
}

export function injuryBoostedPickIds(): Set<string> {
  const ids = new Set<string>();
  const dates = ["2026-11-25", "2026-11-26", "2026-11-28", "2026-11-29", "2026-11-30"];
  for (const date of dates) {
    try {
      const picks = JSON.parse(fromDataBranch(`public/data/${date}/picks.json`)) as PickLeg[];
      for (const leg of picks) {
        const texts = (leg.reasons ?? []).map((r) => (typeof r === "string" ? r : r.text));
        if (texts.some((t) => isInjuryBoostLine(t))) ids.add(leg.id);
      }
    } catch {
      /* optional slate */
    }
  }
  return ids;
}

function isInjuryBoostLine(t: string): boolean {
  return /out.*→\s*\+|out:\s*\+\d/i.test(t);
}

export type MultiSnapshotRow = {
  bet: MultiBet | null;
  notBuiltReason?: string;
  legsDetail: string;
  combinedP: number | null;
  fair: number | null;
  shown: number | null;
  ev: number | null;
  cardTier: string;
};

const CARD_TYPES = ["mainPlay", "boostSgm", "crossGameSgm", "doubleUp", "q1Multi"] as const;

export function snapshotMultis(
  multis: MultiBet[],
  notBuilt: { type: string; reason: string }[],
  picksById: Map<string, PickLeg>
): Record<string, MultiSnapshotRow> {
  const out: Record<string, MultiSnapshotRow> = {};
  for (const type of CARD_TYPES) {
    const bet = multis.find((m) => m.type === type) ?? null;
    const nb = notBuilt.find((n) => n.type === type);
    if (!bet) {
      out[type] = {
        bet: null,
        notBuiltReason: nb?.reason,
        legsDetail: "—",
        combinedP: null,
        fair: null,
        shown: null,
        ev: null,
        cardTier: "—",
      };
      continue;
    }
    const bookie = bet.bestBookie ?? "";
    const legs = bet.legs
      .map((id) => picksById.get(id))
      .filter((l): l is PickLeg => l != null);
    const legsDetail = legs
      .map((l) => {
        const price = legPriceAtBookie(l, bookie) ?? l.bestPrice ?? 0;
        const tier = freezeLegTier(l, bookie);
        return `${l.playerName} ${l.market} ${l.line}+ · p ${l.probability.toFixed(3)} · fair ${l.fairPrice.toFixed(2)} · $${price.toFixed(2)} · ${tier}`;
      })
      .join("; ");
    const shown = bet.bestBookieTotal ?? null;
    const p = bet.combinedProbability;
    const ev = shown != null && shown > 1 ? p * shown - 1 : null;
    out[type] = {
      bet,
      legsDetail,
      combinedP: p,
      fair: bet.combinedFairPrice,
      shown,
      ev,
      cardTier: cardTierForLegs(legs, bookie) ?? "—",
    };
  }
  return out;
}

export function tierLegCounts(picks: PickLeg[], bookie?: string): Record<LegTier, number> {
  const counts: Record<LegTier, number> = {
    radiant: 0,
    diamond: 0,
    bronze: 0,
    none: 0,
  };
  for (const leg of picks) {
    const t = freezeLegTier(leg, bookie ?? leg.bestBookie ?? "");
    counts[t] += 1;
  }
  return counts;
}