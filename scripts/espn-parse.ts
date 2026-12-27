import type { InjuryEntry, InjuryStatus, PlayerGameLog, SlateGame } from "../lib/types.js";
import { normalizeEspnGameStatus, slateStatusLabel } from "../lib/slate-espn-status.js";
import { toSydney } from "../lib/sydney.js";
import { normalizePlayerName } from "../lib/player-names.js";
import {
  dedupeInjurySlateRows,
  injurySlateMergeKey,
  isResolvedPlayerId,
} from "../lib/injury-slate-merge.js";
import { refineInjuryOfficialFlags } from "../lib/injury-official-coverage.js";
import { Q1_PER_QUARTER_GAME_LOGS_TRUSTED } from "../lib/q1-game-log-data.js";

const STATUS_MAP: Record<string, InjuryStatus> = {
  out: "Out",
  doubtful: "Doubtful",
  questionable: "Questionable",
  probable: "Probable",
  available: "Available",
  day: "Questionable",
};

export function formatYyyymmddInZone(d: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(d);
  const y = parts.find((p) => p.type === "year")?.value;
  const m = parts.find((p) => p.type === "month")?.value;
  const day = parts.find((p) => p.type === "day")?.value;
  return `${y}${m}${day}`;
}

export function parseScoreboard(
  raw: unknown,
  teamIdsPlayedYesterday: Set<string>
): SlateGame[] {
  const data = raw as {
    events?: {
      id: string;
      date: string;
      status?: { type?: { state?: string; name?: string } };
      competitions?: {
        id: string;
        date: string;
        competitors?: {
          id: string;
          homeAway: string;
          team?: { id: string; displayName?: string; abbreviation?: string };
        }[];
        odds?: { spread?: number; overUnder?: number; details?: string }[];
      }[];
    }[];
  };

  const games: SlateGame[] = [];
  for (const event of data.events ?? []) {
    const comp = event.competitions?.[0];
    if (!comp) continue;
    const state = event.status?.type?.state ?? "";
    const statusName = event.status?.type?.name ?? state;
    const home = comp.competitors?.find((c) => c.homeAway === "home");
    const away = comp.competitors?.find((c) => c.homeAway === "away");
    if (!home?.team || !away?.team) continue;

    let spread: number | undefined;
    let total: number | undefined;
    const odds = comp.odds?.[0];
    if (odds?.spread != null) spread = Number(odds.spread);
    if (odds?.overUnder != null) total = Number(odds.overUnder);

    const homeId = home.team.id ?? home.id;
    const awayId = away.team.id ?? away.id;

    games.push({
      id: event.id,
      startTime: comp.date ?? event.date,
      startTimeSydney: toSydney(comp.date ?? event.date),
      homeTeam: home.team.displayName ?? "Home",
      awayTeam: away.team.displayName ?? "Away",
      homeTeamId: homeId,
      awayTeamId: awayId,
      spread,
      total,
      homeB2B: teamIdsPlayedYesterday.has(homeId),
      awayB2B: teamIdsPlayedYesterday.has(awayId),
      status: slateStatusLabel(
        normalizeEspnGameStatus(state, statusName)
      ),
    });
  }
  return games;
}

const ET = "America/New_York";

export function dateFromYyyymmddEt(s: string): Date {
  const y = Number(s.slice(0, 4));
  const m = Number(s.slice(4, 6)) - 1;
  const d = Number(s.slice(6, 8));
  return new Date(Date.UTC(y, m, d, 12, 0, 0));
}

/** Previous ET calendar day for a scoreboard day label (YYYYMMDD). */
export function previousEtYyyymmdd(etYmd: string): string {
  const d = dateFromYyyymmddEt(etYmd);
  d.setUTCDate(d.getUTCDate() - 1);
  return formatYyyymmddInZone(d, ET);
}

/** Team ids with any game on an ET scoreboard day (scheduled or completed). */
export function teamIdsFromScoreboardDay(raw: unknown): Set<string> {
  const data = raw as { events?: { competitions?: { competitors?: { id: string; team?: { id: string } }[] }[] }[] };
  const ids = new Set<string>();
  for (const event of data.events ?? []) {
    const comp = event.competitions?.[0];
    for (const c of comp?.competitors ?? []) {
      ids.add(c.team?.id ?? c.id);
    }
  }
  return ids;
}

/** @deprecated Use teamIdsFromScoreboardDay — includes scheduled and completed games. */
export function teamIdsFromFinalGames(raw: unknown): Set<string> {
  return teamIdsFromScoreboardDay(raw);
}

export type FetchScoreboardByDate = (d: Date) => Promise<unknown>;

/** Per-board ET date B2B: board day D uses teams that played on ET day D−1. */
export function createB2bScoreboardParser(fetchScoreboard: FetchScoreboardByDate) {
  const teamsByEtYmd = new Map<string, Set<string>>();
  const boardFetch = new Map<string, Promise<unknown>>();

  async function teamsOnEtDay(etYmd: string): Promise<Set<string>> {
    if (teamsByEtYmd.has(etYmd)) return teamsByEtYmd.get(etYmd)!;
    let fetchP = boardFetch.get(etYmd);
    if (!fetchP) {
      fetchP = fetchScoreboard(dateFromYyyymmddEt(etYmd));
      boardFetch.set(etYmd, fetchP);
    }
    const raw = await fetchP;
    const ids = teamIdsFromScoreboardDay(raw);
    teamsByEtYmd.set(etYmd, ids);
    return ids;
  }

  function seedEtDay(etYmd: string, raw: unknown) {
    teamsByEtYmd.set(etYmd, teamIdsFromScoreboardDay(raw));
    boardFetch.set(etYmd, Promise.resolve(raw));
  }

  async function parseScoreboardForEtDay(etYmd: string, raw: unknown): Promise<SlateGame[]> {
    const prev = previousEtYyyymmdd(etYmd);
    const prevTeams = await teamsOnEtDay(prev);
    return parseScoreboard(raw, prevTeams);
  }

  return { parseScoreboardForEtDay, seedEtDay, teamsOnEtDay };
}

export function parseEspnLeagueInjuries(
  raw: unknown,
  slateByTeam: Map<string, string>
): InjuryEntry[] {
  const data = raw as {
    injuries?: {
      id: string;
      displayName: string;
      injuries?: {
        status: string;
        date: string;
        athlete: { id: string; displayName: string };
      }[];
    }[];
  };
  const out: InjuryEntry[] = [];
  for (const team of data.injuries ?? []) {
    const teamId = team.id;
    const teamName = team.displayName;
    const gameId = slateByTeam.get(teamId) ?? "";
    for (const inj of team.injuries ?? []) {
      const status = mapStatus(inj.status);
      if (status === "Available") continue;
      out.push({
        playerId: inj.athlete.id,
        playerName: inj.athlete.displayName,
        teamId,
        teamName,
        gameId,
        status,
        source: "ESPN",
        updatedAt: inj.date ?? new Date().toISOString(),
      });
    }
  }
  return out;
}

function mapStatus(s: string): InjuryStatus {
  const key = s.toLowerCase().split("-")[0].trim();
  if (key.includes("out")) return "Out";
  if (key.includes("available")) return "Available";
  return STATUS_MAP[key] ?? "Questionable";
}

export { NOT_ON_OFFICIAL_REPORT_FLAG } from "../lib/injury-admin-flags.js";
import { NOT_ON_OFFICIAL_REPORT_FLAG } from "../lib/injury-admin-flags.js";

export function mergeOfficialInjuries(
  espn: InjuryEntry[],
  official: {
    name: string;
    status: string;
    updatedAt: string;
    reportTime?: string;
  }[],
  slateByTeam: Map<string, string>,
  playerTeamLookup: Map<string, { teamId: string; teamName: string; playerId?: string }>,
  opts?: { officialParsedOk?: boolean; slate?: import("../lib/types.js").SlateGame[] }
): InjuryEntry[] {
  const officialKeys = new Set<string>();
  const officialRows: InjuryEntry[] = [];
  for (const o of official) {
    const nameKey = normalizePlayerName(o.name);
    officialKeys.add(nameKey);
    const team = playerTeamLookup.get(nameKey);
    const existing = espn.find((e) => injurySlateMergeKey(e) === injurySlateMergeKey({
      teamId: team?.teamId ?? "",
      playerName: o.name,
      playerId: "",
    })) ?? espn.find((e) => normalizePlayerName(e.playerName) === nameKey);
    const status = mapStatus(o.status);
    const teamId = existing?.teamId ?? team?.teamId ?? "";
    const playerId =
      (existing?.playerId && isResolvedPlayerId(existing.playerId) && existing.playerId) ||
      (team?.playerId && isResolvedPlayerId(team.playerId) ? team.playerId : "") ||
      (existing?.playerId && isResolvedPlayerId(existing.playerId) ? existing.playerId : "");
    officialRows.push({
      playerId: playerId || "",
      playerName: o.name,
      teamId,
      teamName: existing?.teamName ?? team?.teamName ?? "",
      gameId: existing?.gameId ?? slateByTeam.get(teamId) ?? "",
      status,
      source: "NBA Official",
      updatedAt: o.updatedAt,
      reportTime: o.reportTime,
    });
  }

  let merged = dedupeInjurySlateRows([...espn, ...officialRows]);

  if (opts?.officialParsedOk) {
    merged = merged.map((row) => {
      if (officialKeys.has(normalizePlayerName(row.playerName))) return row;
      if (row.source !== "ESPN") return row;
      const flags = new Set(row.adminFlags ?? []);
      flags.add(NOT_ON_OFFICIAL_REPORT_FLAG);
      return { ...row, adminFlags: [...flags] };
    });
    if (opts.slate?.length) {
      merged = refineInjuryOfficialFlags(merged, opts.slate, officialKeys);
    }
  }
  return merged;
}

export function parseGameLogsFromEspn(
  raw: unknown,
  headshotUrl: string,
  playerTeamId?: string
): PlayerGameLog[] {
  const data = raw as {
    labels?: string[];
    names?: string[];
    seasonTypes?: {
      categories?: { events?: { eventId: string; stats: string[] }[] }[];
    }[];
    events?: Record<
      string,
      {
        gameDate?: string;
        homeTeamId?: string;
        awayTeamId?: string;
        opponents?: { id: string; homeAway?: string }[];
        opponent?: { id: string; displayName?: string };
        team?: { id: string };
        atVs?: string;
      }
    >;
  };
  const logs: PlayerGameLog[] = [];
  const regular = data.seasonTypes?.find((s) =>
    String((s as { displayName?: string }).displayName ?? "")
      .toLowerCase()
      .includes("regular")
  );
  const ix = gamelogStatIndices(data);
  const events = regular?.categories?.[0]?.events ?? [];
  for (const ev of events) {
    const stats = ev.stats ?? [];
    const mins = parseMinutes(ix ? stats[ix.min] : stats[0]);
    const threes = parseMade(ix ? stats[ix.threes] : stats[3]);
    const fg3a =
      ix && ix.threes >= 0 ? parseAttempted(stats[ix.threes]) : parseAttempted(stats[3]);
    const reb = num(ix ? stats[ix.reb] : stats[7]);
    const ast = num(ix ? stats[ix.ast] : stats[8]);
    const pts = numOrNull(ix ? stats[ix.pts] : stats[13]);
    const fga =
      ix && ix.fg >= 0 ? parseAttempted(stats[ix.fg]) : parseAttempted(stats[1]);
    const fta =
      ix && ix.ft >= 0 ? parseAttempted(stats[ix.ft]) : parseAttempted(stats[5]);
    const turnovers = ix && ix.to >= 0 ? num(stats[ix.to]) : num(stats[12]);
    const meta = data.events?.[ev.eventId];
    let homeId = meta?.homeTeamId;
    let awayId = meta?.awayTeamId;
    for (const op of meta?.opponents ?? []) {
      if (op.homeAway === "home") homeId = homeId ?? op.id;
      if (op.homeAway === "away") awayId = awayId ?? op.id;
    }
    const metaTeamId = meta?.team?.id;
    const gameTeamId = playerTeamId ?? metaTeamId;
    let opponentTeamId: string | undefined = meta?.opponent?.id;
    let isHome: boolean | undefined;
    if (gameTeamId && homeId && awayId) {
      if (gameTeamId === homeId) {
        opponentTeamId = opponentTeamId ?? awayId;
        isHome = true;
      } else if (gameTeamId === awayId) {
        opponentTeamId = opponentTeamId ?? homeId;
        isHome = false;
      }
    } else if (meta?.atVs === "vs" && homeId) {
      isHome = true;
      opponentTeamId = opponentTeamId ?? awayId;
    } else if (meta?.atVs === "@" && awayId) {
      isHome = false;
      opponentTeamId = opponentTeamId ?? homeId;
    }
    logs.push({
      gameId: ev.eventId,
      minutes: mins,
      pts,
      reb,
      ast,
      threes,
      date: meta?.gameDate ?? "",
      teamId: gameTeamId,
      opponent: meta?.opponent?.displayName,
      opponentTeamId,
      isHome,
      fga,
      fg3a,
      fta,
      turnovers,
      source: "espn",
    });
  }
  logs.sort((a, b) => (b.date > a.date ? 1 : -1));
  return logs;
}

function parseMinutes(s: string | undefined): number {
  if (!s) return 0;
  if (s.includes(":")) {
    const [m, sec] = s.split(":").map(Number);
    return m + (sec || 0) / 60;
  }
  return Number(s) || 0;
}

export function parseMade(s: string | undefined): number {
  if (!s || !s.includes("-")) return 0;
  return Number(s.split("-")[0]) || 0;
}

export function parseAttempted(s: string | undefined): number {
  if (!s) return 0;
  if (s.includes("-")) {
    const parts = s.split("-");
    return Number(parts[1]) || Number(parts[0]) || 0;
  }
  return Number(s) || 0;
}

function num(s: string | undefined): number {
  return Number(s) || 0;
}

export function numOrNull(s: string | undefined): number | null {
  if (s == null) return null;
  const t = s.trim();
  if (!t || t === "-" || t === "--") return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

export interface GamogStatIdx {
  min: number;
  fg: number;
  threes: number;
  ft: number;
  reb: number;
  ast: number;
  to: number;
  pts: number;
}

/** Player gamelog API: map header `labels` or `names` to stat column indexes. */
export function gamelogStatIndices(raw: {
  labels?: string[];
  names?: string[];
}): GamogStatIdx | null {
  const keys = raw.names?.length ? raw.names : raw.labels;
  if (!keys?.length) return null;
  const idx = (match: (k: string) => boolean) => keys.findIndex(match);
  const min = idx((k) => k === "minutes" || k === "MIN");
  const fg = idx(
    (k) => k.includes("fieldGoalsMade") || k === "FG" || k === "fieldGoals"
  );
  const threes = idx(
    (k) => k.includes("threePointFieldGoalsMade") || k === "3PT" || k === "3P"
  );
  const ft = idx(
    (k) => k.includes("freeThrowsMade") || k === "FT" || k === "freeThrows"
  );
  const reb = idx((k) => k === "totalRebounds" || k === "REB" || k === "rebounds");
  const ast = idx((k) => k === "assists" || k === "AST");
  const to = idx((k) => k === "turnovers" || k === "TO");
  const pts = idx((k) => k === "points" || k === "PTS");
  if (min < 0 || reb < 0 || ast < 0 || pts < 0) return null;
  return { min, fg, threes, ft, reb, ast, to, pts };
}

interface BoxStatIdx {
  min: number;
  pts: number;
  reb: number;
  ast: number;
  threes: number;
  stl: number;
  blk: number;
  fga: number;
  fta: number;
  to: number;
}

/** ESPN game-summary boxscore uses a different column order than the player gamelog API. */
export function boxStatIndices(keys: string[] | undefined): BoxStatIdx | null {
  if (!keys?.length) return null;
  const idx = (sub: string) => keys.findIndex((k) => k.includes(sub));
  const pts = keys.findIndex((k) => k === "points");
  const reb = keys.findIndex((k) => k === "rebounds");
  const ast = keys.findIndex((k) => k === "assists");
  const threes = keys.findIndex((k) => k.includes("threePointFieldGoalsMade"));
  const stl = keys.findIndex((k) => k === "steals");
  const blk = keys.findIndex((k) => k === "blocks");
  const stlIx = stl >= 0 ? stl : -1;
  const blkIx = blk >= 0 ? blk : -1;
  if (pts < 0 || reb < 0 || ast < 0 || threes < 0) return null;
  return {
    min: 0,
    pts,
    reb,
    ast,
    threes,
    stl: stlIx,
    blk: blkIx,
    fga: idx("fieldGoalsAttempted") >= 0 ? idx("fieldGoalsAttempted") : idx("fieldGoalsMade"),
    fta: idx("freeThrowsAttempted") >= 0 ? idx("freeThrowsAttempted") : idx("freeThrowsMade"),
    to: keys.findIndex((k) => k === "turnovers"),
  };
}

export function q1FromPlaysOrNull(
  pbp: Parameters<typeof parseQ1FromPlays>[0] | undefined,
  athleteId: string,
  ctx: { minutes: number; pts: number | null; fga?: number; fta?: number; source?: PlayerGameLog["source"] }
): { pts: number; reb: number; ast: number } | undefined {
  if (!Q1_PER_QUARTER_GAME_LOGS_TRUSTED) return undefined;
  if (!pbp?.length) return undefined;
  const q1 = parseQ1FromPlays(pbp, athleteId);
  const allZero = q1.pts === 0 && q1.reb === 0 && q1.ast === 0;
  const fga = ctx.fga ?? 0;
  const fta = ctx.fta ?? 0;
  const fullGame = (ctx.pts ?? 0) >= 3 || fga + fta >= 3;
  if (ctx.source === "boxscore" && ctx.minutes >= 15 && allZero && fullGame) {
    return undefined;
  }
  return q1;
}

function lineFromBoxStats(stats: string[], ix: BoxStatIdx): Omit<BoxLine, "playerId" | "q1"> | null {
  if (!stats.length) return null;
  const minutes = parseMinutes(stats[ix.min]);
  if (minutes < 0.01) return null;
  const pts = numOrNull(stats[ix.pts]);
  const reb = num(stats[ix.reb]);
  const ast = num(stats[ix.ast]);
  const threes = parseMade(stats[ix.threes]);
  const stl = ix.stl >= 0 ? num(stats[ix.stl]) : undefined;
  const blk = ix.blk >= 0 ? num(stats[ix.blk]) : undefined;
  const ptsN = pts ?? 0;
  if (ptsN === 0 && reb === 0 && ast === 0 && threes === 0 && minutes < 1) return null;
  return {
    minutes,
    pts,
    reb,
    ast,
    threes,
    ...(stl != null ? { stl } : {}),
    ...(blk != null ? { blk } : {}),
  };
}

export function parseQ1FromPlays(
  plays: { period?: { number?: number }; participants?: { athlete?: { id: string } }[]; text?: string; scoreValue?: number; type?: { text?: string } }[],
  athleteId: string
): { pts: number; reb: number; ast: number } {
  let pts = 0,
    reb = 0,
    ast = 0;
  for (const play of plays) {
    if (play.period?.number !== 1) continue;
    const involved = play.participants?.some((p) => p.athlete?.id === athleteId);
    if (!involved) continue;
    const t = (play.type?.text ?? play.text ?? "").toLowerCase();
    if (t.includes("made") && t.includes("three")) pts += 3;
    else if (t.includes("made") && (t.includes("layup") || t.includes("dunk") || t.includes("shot"))) {
      pts += play.scoreValue && play.scoreValue <= 3 ? play.scoreValue : 2;
    }
    if (t.includes("rebound")) reb += 1;
    if (t.includes("made free throw")) pts += play.scoreValue === 1 ? 1 : play.scoreValue || 1;
    if (t.includes("assist")) ast += 1;
  }
  return { pts, reb, ast };
}

export interface BoxLine {
  playerId: string;
  minutes: number;
  pts: number | null;
  reb: number;
  ast: number;
  threes: number;
  stl?: number;
  blk?: number;
  q1?: { pts: number; reb: number; ast: number };
}

export function parseBoxscore(summary: unknown, plays?: unknown): Map<string, BoxLine> {
  const sum = summary as {
    boxscore?: {
      players?: {
        team?: { id: string };
        statistics?: {
          keys?: string[];
          athletes?: {
            athlete?: { id: string };
            stats?: string[];
            didNotPlay?: boolean;
            starter?: boolean;
          }[];
        }[];
      }[];
    };
  };
  const map = new Map<string, BoxLine>();
  const pbp = (plays ?? (summary as { plays?: unknown }).plays) as
    | { period?: { number?: number }; participants?: { athlete?: { id: string } }[]; text?: string; scoreValue?: number; type?: { text?: string } }[]
    | undefined;

  for (const side of sum.boxscore?.players ?? []) {
    const statBlock = side.statistics?.[0];
    const ix = boxStatIndices(statBlock?.keys);
    if (!ix) continue;
    for (const row of statBlock?.athletes ?? []) {
      const id = row.athlete?.id;
      if (!id || row.didNotPlay) continue;
      const parsed = lineFromBoxStats(row.stats ?? [], ix);
      if (!parsed) continue;
      const line: BoxLine = {
        playerId: id,
        ...parsed,
      };
      if (pbp) {
        const q1 = q1FromPlaysOrNull(pbp, id, {
          minutes: line.minutes,
          pts: line.pts,
          source: "boxscore",
        });
        if (q1) line.q1 = q1;
      }
      map.set(id, line);
    }
  }
  return map;
}

export function parseBoxscorePlayerLogs(
  summary: unknown,
  plays: unknown | undefined,
  game: { gameId: string; date: string; homeTeamId: string; awayTeamId: string }
): { playerId: string; log: PlayerGameLog }[] {
  const sum = summary as {
    boxscore?: {
      players?: {
        team?: { id: string; displayName?: string; abbreviation?: string };
        statistics?: {
          keys?: string[];
          athletes?: {
            athlete?: { id: string };
            stats?: string[];
            didNotPlay?: boolean;
            starter?: boolean;
          }[];
        }[];
      }[];
    };
  };
  const logs: { playerId: string; log: PlayerGameLog }[] = [];
  const pbp = plays as Parameters<typeof parseQ1FromPlays>[0] | undefined;
  const teamNames = new Map<string, string>();
  for (const side of sum.boxscore?.players ?? []) {
    const id = side.team?.id;
    const label = side.team?.displayName ?? side.team?.abbreviation;
    if (id && label) teamNames.set(id, label);
  }

  for (const side of sum.boxscore?.players ?? []) {
    const teamId = side.team?.id;
    if (!teamId) continue;
    const isHome = teamId === game.homeTeamId;
    const opponentTeamId = isHome ? game.awayTeamId : game.homeTeamId;
    const opponent = teamNames.get(opponentTeamId);
    const statBlock = side.statistics?.[0];
    const ix = boxStatIndices(statBlock?.keys);
    if (!ix) continue;
    for (const row of statBlock?.athletes ?? []) {
      const id = row.athlete?.id;
      if (!id || row.didNotPlay) continue;
      const stats = row.stats ?? [];
      const parsed = lineFromBoxStats(stats, ix);
      if (!parsed) continue;
      const fgaVal = ix.fga >= 0 ? parseAttempted(stats[ix.fga]) : undefined;
      const ftaVal = ix.fta >= 0 ? parseAttempted(stats[ix.fta]) : undefined;
      const q1 = q1FromPlaysOrNull(pbp, id, {
        minutes: parsed.minutes,
        pts: parsed.pts,
        fga: fgaVal,
        fta: ftaVal,
        source: "boxscore",
      });
      logs.push({
        playerId: id,
        log: {
          gameId: game.gameId,
          date: game.date,
          minutes: parsed.minutes,
          pts: parsed.pts,
          reb: parsed.reb,
          ast: parsed.ast,
          threes: parsed.threes,
          teamId,
          opponent,
          opponentTeamId,
          isHome,
          fga: fgaVal,
          fta: ftaVal,
          turnovers: ix.to >= 0 ? num(stats[ix.to]) : undefined,
          ...(q1
            ? { q1Pts: q1.pts, q1Reb: q1.reb, q1Ast: q1.ast }
            : {}),
          source: "boxscore",
          started:
            row.starter === true ? true : row.starter === false ? false : undefined,
        },
      });
    }
  }
  return logs;
}

export function extractTeamIdsFromScoreboard(raw: unknown): string[] {
  const games = parseScoreboard(raw, new Set());
  return [...new Set(games.flatMap((g) => [g.homeTeamId, g.awayTeamId]))];
}