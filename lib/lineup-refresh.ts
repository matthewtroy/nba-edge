import fs from "fs";
import path from "path";
import type { SlateGame } from "./types.js";
import { normalizePlayerName } from "./player-names.js";
import {
  confirmedLineupDue,
  loadStoredConfirmedLineups,
  loadStoredDepthChartStarters,
  parseEspnDepthChartStarters,
  parseNbaLiveBoxscoreStarters,
} from "./projected-starters.js";

/** ESPN team id → NBA.com team id. Stable league ids, not a slate. */
const ESPN_TO_NBA_TEAM: Record<string, number> = {
  "1": 1610612737,
  "2": 1610612738,
  "3": 1610612740,
  "4": 1610612741,
  "5": 1610612739,
  "6": 1610612742,
  "7": 1610612743,
  "8": 1610612765,
  "9": 1610612744,
  "10": 1610612745,
  "11": 1610612754,
  "12": 1610612746,
  "13": 1610612747,
  "14": 1610612748,
  "15": 1610612749,
  "16": 1610612750,
  "17": 1610612751,
  "18": 1610612752,
  "19": 1610612753,
  "20": 1610612755,
  "21": 1610612756,
  "22": 1610612757,
  "23": 1610612758,
  "24": 1610612759,
  "25": 1610612760,
  "26": 1610612762,
  "27": 1610612764,
  "28": 1610612761,
  "29": 1610612763,
  "30": 1610612766,
};

function nbaTeamId(espnTeamId: string): number | undefined {
  return ESPN_TO_NBA_TEAM[espnTeamId];
}

export function espnTeamForNba(nbaId: number): string | undefined {
  for (const [espn, nba] of Object.entries(ESPN_TO_NBA_TEAM)) {
    if (nba === nbaId) return espn;
  }
  return undefined;
}

/** NBA.com live scoreboard games that are final, keyed back to ESPN team ids. */
export function finalsFromNbaScoreboard(
  board: unknown
): { id: string; homeTeamId: string; awayTeamId: string; status: string }[] {
  const games =
    (board as { scoreboard?: { games?: Record<string, unknown>[] } } | null)?.scoreboard?.games ??
    [];
  const out: { id: string; homeTeamId: string; awayTeamId: string; status: string }[] = [];
  for (const game of games) {
    const statusNum = Number(game.gameStatus ?? 0);
    const text = String(game.gameStatusText ?? "");
    if (statusNum !== 3 && !/final/i.test(text)) continue;
    const homeNba = Number((game.homeTeam as { teamId?: number } | undefined)?.teamId);
    const awayNba = Number((game.awayTeam as { teamId?: number } | undefined)?.teamId);
    const homeTeamId = espnTeamForNba(homeNba);
    const awayTeamId = espnTeamForNba(awayNba);
    if (!homeTeamId || !awayTeamId) continue;
    out.push({
      id: String(game.gameId ?? ""),
      homeTeamId,
      awayTeamId,
      status: "final",
    });
  }
  return out;
}

async function fetchJson(url: string): Promise<unknown | null> {
  try {
    const res = await fetch(url, {
      headers: {
        Accept: "application/json",
        Referer: "https://www.nba.com/",
        "User-Agent": "nba-edge-lineup-refresh",
      },
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

/**
 * Cross-check depth charts and, inside 30 minutes of tip, confirmed NBA.com
 * lineups. Stored files win: this does not call ESPN or NBA in CI, or when the
 * file for that team is already on disk.
 */
export async function refreshLineupsForSlate(input: {
  rootDir: string;
  slateDate: string;
  slate: SlateGame[];
  players: { id: string; name: string; teamId: string }[];
  now: Date;
}): Promise<void> {
  if (process.env.CI || process.env.NBA_EDGE_SKIP_LINEUP_FETCH === "1") return;
  const teamIds = [...new Set(input.slate.flatMap((g) => [g.homeTeamId, g.awayTeamId]))];
  await refreshDepthCharts(input.rootDir, teamIds);
  const due = input.slate.filter((g) => confirmedLineupDue(g.startTime, input.now));
  if (!due.length) return;
  await refreshConfirmedLineups(input, due);
}

async function refreshDepthCharts(rootDir: string, teamIds: string[]): Promise<void> {
  const missing = teamIds.filter((id) => !loadStoredDepthChartStarters(rootDir, id)?.length);
  if (!missing.length) return;
  const combinedPath = path.join(rootDir, "public", "data", "depth-charts.json");
  let combined: Record<string, string[]> = {};
  if (fs.existsSync(combinedPath)) {
    try {
      combined = JSON.parse(fs.readFileSync(combinedPath, "utf8")) as Record<string, string[]>;
    } catch {
      combined = {};
    }
  }
  let wrote = false;
  for (const teamId of missing) {
    const body = await fetchJson(
      `https://site.api.espn.com/apis/site/v2/sports/basketball/nba/teams/${teamId}/depthcharts`
    );
    if (!body) continue;
    const starters = parseEspnDepthChartStarters(body);
    if (starters.length < 5) continue;
    combined[teamId] = starters;
    wrote = true;
  }
  if (!wrote) return;
  fs.mkdirSync(path.dirname(combinedPath), { recursive: true });
  fs.writeFileSync(combinedPath, JSON.stringify(combined, null, 2));
  console.log(`starters: stored depth charts for ${Object.keys(combined).length} teams`);
}

async function refreshConfirmedLineups(
  input: {
    rootDir: string;
    slateDate: string;
    players: { id: string; name: string; teamId: string }[];
  },
  due: SlateGame[]
): Promise<void> {
  const stored = loadStoredConfirmedLineups(input.rootDir, input.slateDate);
  const need = due.filter((g) => !stored.get(g.homeTeamId)?.length || !stored.get(g.awayTeamId)?.length);
  if (!need.length) return;
  const board = await fetchJson("https://cdn.nba.com/static/json/liveData/scoreboard/todaysScoreboard.json");
  const games = ((board as { scoreboard?: { games?: unknown[] } } | null)?.scoreboard?.games ??
    []) as Record<string, unknown>[];
  const byNba = new Map<string, string>();
  for (const game of games) {
    const gameId = String(game.gameId ?? "");
    const home = (game.homeTeam as { teamId?: number } | undefined)?.teamId;
    const away = (game.awayTeam as { teamId?: number } | undefined)?.teamId;
    if (!gameId) continue;
    if (home) byNba.set(String(home), gameId);
    if (away) byNba.set(String(away), gameId);
  }
  const out: Record<string, string[]> = {};
  for (const [teamId, ids] of stored) out[teamId] = ids;
  const nameToId = new Map<string, string>();
  for (const p of input.players) nameToId.set(`${p.teamId}|${normalizePlayerName(p.name)}`, p.id);
  for (const game of need) {
    for (const espnTeamId of [game.homeTeamId, game.awayTeamId]) {
      if (out[espnTeamId]?.length) continue;
      const nbaId = nbaTeamId(espnTeamId);
      const nbaGameId = nbaId ? byNba.get(String(nbaId)) : undefined;
      if (!nbaGameId) continue;
      const box = await fetchJson(
        `https://cdn.nba.com/static/json/liveData/boxscore/boxscore_${nbaGameId}.json`
      );
      if (!box) continue;
      for (const side of parseNbaLiveBoxscoreStarters(box)) {
        const matchedTeam = espnTeamForNba(Number(side.nbaTeamId));
        if (matchedTeam !== espnTeamId) continue;
        const ids = side.names
          .map((name) => nameToId.get(`${espnTeamId}|${normalizePlayerName(name)}`))
          .filter((id): id is string => Boolean(id));
        if (ids.length) out[espnTeamId] = ids;
      }
    }
  }
  if (!Object.keys(out).length) return;
  const file = path.join(input.rootDir, "public", "data", input.slateDate, "confirmed-lineups.json");
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(out, null, 2));
  console.log(`starters: confirmed lineups stored for ${input.slateDate}`);
}
