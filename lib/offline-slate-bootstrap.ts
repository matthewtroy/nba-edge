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

/** Minimal stem legs so runModel can rebuild full pick set from historical odds (no published picks.json). */
export function bootstrapStemPicksFromHistoryOdds(input: {
  slate: SlateGame[];
  historyOdds: Map<string, Record<string, HistoryOddsQuote>>;
  cache: GameLogCacheFile;
  rootDir: string;
  slateDate: string;
}): PickLeg[] {
  const rosters = readRostersFromDataBranch(input.rootDir);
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

  const stems = new Map<string, PickLeg>();
  for (const [key, books] of input.historyOdds) {
    const parts = key.split("|");
    if (parts.length < 3) continue;
    const playerName = parts[0]!;
    const market = parts[1]! as Market;
    const line = Number(parts[2]);
    if (!Number.isFinite(line)) continue;
    const best = bestHistoryQuoteForKey(books);
    if (!best || best.price <= 1) continue;

    const norm = normalizePlayerName(playerName);
    const playerId =
      rosterIndex.idByName.get(norm) ?? cacheNameToId(input.cache, playerName) ?? null;
    if (!playerId) continue;

    if (stems.has(playerId)) continue;

    const teamName = teamByPlayerId.get(playerId);
    if (!teamName) continue;
    const game = gameForTeam(input.slate, teamName);
    if (!game) continue;
    const home = game.homeTeam === teamName;
    const opponent = home ? game.awayTeam : game.homeTeam;

    const flat: Record<string, number> = {};
    for (const [bookie, quote] of Object.entries(books)) {
      flat[bookie] = historyQuotePrice(quote);
    }

    const leg: PickLeg = {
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
    stems.set(playerId, leg);
    void parseOddsKey(playerName, market, line);
  }
  return [...stems.values()];
}