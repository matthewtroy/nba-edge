import type { GameLogCacheFile } from "./game-log-cache.js";
import { buildRosterIndex } from "./injury-match.js";
import { normalizePlayerName } from "./player-names.js";
import { readRostersFromDataBranch } from "./rosters-file.js";
import type { Market, PickLeg, SlateGame } from "./types.js";
import { parseOddsKey } from "./odds.js";
import { bestHistoryQuoteForKey, historyQuotePrice } from "./history-odds-quote.js";
import type { HistoryOddsQuote } from "./history-odds-quote.js";

function cacheNameToId(cache: GameLogCacheFile, name: string): string | null {
  const norm = normalizePlayerName(name);
  for (const [id, row] of Object.entries(cache)) {
    const label = row?.playerName;
    if (label && normalizePlayerName(label) === norm) return id;
  }
  return null;
}

function gameForTeam(slate: SlateGame[], teamName: string): SlateGame | undefined {
  return slate.find((g) => g.homeTeam === teamName || g.awayTeam === teamName);
}

type HistoryOddsBootstrapInput = {
  slate: SlateGame[];
  historyOdds: Map<string, Record<string, HistoryOddsQuote>>;
  cache: GameLogCacheFile;
  rootDir: string;
  slateDate: string;
};

function historyOddsRosterContext(rootDir: string, cache: GameLogCacheFile) {
  const rosters = readRostersFromDataBranch(rootDir);
  const teamIds = [...new Set((rosters?.players ?? []).map((p) => p.teamId))];
  const rosterIndex = rosters
    ? buildRosterIndex(
        teamIds.map((teamId) => ({
          teamId,
          athletes: rosters.players
            .filter((p) => p.teamId === teamId)
            .map((p) => ({ id: p.playerId, name: p.name })),
        }))
      )
    : buildRosterIndex([]);
  const teamByPlayerId = new Map(
    (rosters?.players ?? []).map((p) => [p.playerId, p.teamName] as const)
  );
  return { rosterIndex, teamByPlayerId };
}

function pickLegFromHistoryKey(
  input: HistoryOddsBootstrapInput,
  ctx: ReturnType<typeof historyOddsRosterContext>,
  key: string,
  books: Record<string, HistoryOddsQuote>
): PickLeg | null {
  const parts = key.split("|");
  if (parts.length < 3) return null;
  const playerName = parts[0]!;
  const market = parts[1]! as Market;
  const line = Number(parts[2]);
  if (!Number.isFinite(line)) return null;
  const best = bestHistoryQuoteForKey(books);
  if (!best || best.price <= 1) return null;

  const norm = normalizePlayerName(playerName);
  const playerId =
    ctx.rosterIndex.idByName.get(norm) ??
    cacheNameToId(input.cache, playerName) ??
    null;
  if (!playerId) return null;

  const teamName = ctx.teamByPlayerId.get(playerId);
  if (!teamName) return null;
  const game = gameForTeam(input.slate, teamName);
  if (!game) return null;
  const home = game.homeTeam === teamName;
  const opponent = home ? game.awayTeam : game.homeTeam;

  const flat: Record<string, number> = {};
  for (const [bookie, quote] of Object.entries(books)) {
    flat[bookie] = historyQuotePrice(quote);
  }

  void parseOddsKey(playerName, market, line);
  return {
    id: `${playerId}-${market}-${line}`,
    gameId: game.id,
    team: teamName,
    opponent,
    playerId,
    playerName,
    headshotUrl: "",
    market,
    line,
    probability: 0.5,
    fairPrice: 2,
    takeAt: 2.16,
    bestPrice: best.price,
    bestBookie: best.bookie,
    bookiePrices: flat,
    oddsPulledAt: `${input.slateDate}T18:00:00.000Z`,
    tags: [],
    reasons: [],
  };
}

/** Minimal stem legs so runModel can rebuild full pick set from historical odds (no published picks.json). */
export function bootstrapStemPicksFromHistoryOdds(input: HistoryOddsBootstrapInput): PickLeg[] {
  const ctx = historyOddsRosterContext(input.rootDir, input.cache);
  const stems = new Map<string, PickLeg>();
  for (const [key, books] of input.historyOdds) {
    const leg = pickLegFromHistoryKey(input, ctx, key, books);
    if (!leg || stems.has(leg.playerId)) continue;
    stems.set(leg.playerId, leg);
  }
  return [...stems.values()];
}

const PLAYBOOK_POOL_MARKETS: Market[] = ["pts", "reb", "ast", "3pm"];

/** Lowest priced rung per player+market — playbook audit/backtest without published picks.json. */
export function picksFromHistoryOddsMap(input: HistoryOddsBootstrapInput): PickLeg[] {
  const ctx = historyOddsRosterContext(input.rootDir, input.cache);
  const byPlayerMarket = new Map<string, PickLeg>();
  for (const [key, books] of input.historyOdds) {
    const market = key.split("|")[1] as Market | undefined;
    if (!market || !PLAYBOOK_POOL_MARKETS.includes(market)) continue;
    const leg = pickLegFromHistoryKey(input, ctx, key, books);
    if (!leg) continue;
    const pk = `${leg.playerId}|${leg.market}`;
    const prev = byPlayerMarket.get(pk);
    if (!prev || leg.line < prev.line) byPlayerMarket.set(pk, leg);
  }
  return [...byPlayerMarket.values()];
}