import { execSync } from "child_process";
import path from "path";
import { fileURLToPath } from "url";
import type { HistoryLeg, InjuryEntry, MultiBet, PickLeg, SlateGame } from "./types.js";
import type { DefenseRatingsBundle } from "./defense-ratings.js";
import type { GameLogCacheFile } from "./game-log-cache.js";
import type { PlayerPositionRankMap } from "./player-position-rank.js";
import type { TrackingCacheFile } from "./player-tracking-cache.js";
import { stampLegacyLogSources } from "./game-log-cache.js";
import { runModel, type ModelPlayer } from "../scripts/model-engine.js";
import { parseOddsKey } from "./odds.js";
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

export function runOfflineSlate(date: string, cache: GameLogCacheFile): {
  picks: PickLeg[];
  multis: MultiBet[];
  slate: SlateGame[];
} {
  const slate = JSON.parse(fromDataBranch(`public/data/${date}/slate.json`)) as SlateGame[];
  const injuries = JSON.parse(fromDataBranch(`public/data/${date}/injuries.json`)) as InjuryEntry[];
  const published = JSON.parse(fromDataBranch(`public/data/${date}/picks.json`)) as PickLeg[];
  const defense = JSON.parse(fromDataBranch("public/data/defense-ratings.json")) as DefenseRatingsBundle;
  const positionRanksRaw = tryFromData("public/data/player-position-ranks.json");
  const positionRanks = positionRanksRaw
    ? (JSON.parse(positionRanksRaw) as PlayerPositionRankMap)
    : undefined;
  const trackingRaw = tryFromData(`public/data/tracking/${date}.json`);
  const oddsAt = published[0]?.oddsPulledAt ?? new Date().toISOString();
  const players = playersFromPicks(published, slate, cache);
  const rosterIds = new Set(players.map((p) => p.id));
  const { oddsMap, allOddsMap } = buildOddsFromPicks(published);

  const modelOut = runModel({
    rootDir: ROOT,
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
  });

  return { picks: modelOut.picks, multis: modelOut.multis, slate };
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