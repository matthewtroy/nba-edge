import fs from "fs";
import path from "path";
import type { InjuryEntry, PickLeg, PlayerGameLog, SlateGame } from "./types.js";
import { isOutOrDoubtful } from "./injury-match.js";

export const PROJECTED_STARTER_TAG = "Projected starter";
export const CONFIRMED_STARTER_TAG = "Confirmed starter";
/** Confirmed NBA.com lineups apply from 30 minutes before tip. */
export const CONFIRMED_LINEUP_WINDOW_MS = 30 * 60 * 1000;

export type StarterSource = "boxscore" | "minutes-proxy" | "unknown";

export const NOT_STARTING_TAG = "Not starting";

export type TeamStarterProjection = {
  teamId: string;
  playerIds: string[];
  source: StarterSource;
  /** Set when the stored depth chart names a different five. The boxscore five is kept. */
  depthChartNote?: string;
};

type RosterPlayer = { id: string; logs: PlayerGameLog[] };

/** Latest date any teammate logged minutes this season (completed game proxy). */
export function teamLatestPlayedGameDate(players: RosterPlayer[]): string {
  let best = "";
  for (const p of players) {
    for (const g of p.logs) {
      if (g.minutes < 1) continue;
      const d = (g.date ?? "").slice(0, 10);
      if (d > best) best = d;
    }
  }
  return best;
}

function averageMinutes(logs: PlayerGameLog[]): number {
  const played = logs.filter((g) => g.minutes >= 1);
  if (!played.length) return 0;
  return played.reduce((s, g) => s + g.minutes, 0) / played.length;
}

function isOutTonight(playerId: string, injuries: InjuryEntry[]): boolean {
  return injuries.some((i) => i.playerId === playerId && isOutOrDoubtful(i.status));
}

/** Latest game that actually carries ESPN boxscore starter flags. */
export function latestBoxscoreStarters(players: RosterPlayer[]): {
  gameId: string;
  date: string;
  starterIds: string[];
} | null {
  const byGame = new Map<string, { date: string; starterIds: string[] }>();
  for (const p of players) {
    for (const g of p.logs) {
      if (g.started !== true) continue;
      const row = byGame.get(g.gameId) ?? { date: g.date, starterIds: [] };
      if (g.date > row.date) row.date = g.date;
      if (!row.starterIds.includes(p.id)) row.starterIds.push(p.id);
      byGame.set(g.gameId, row);
    }
  }
  let best: { gameId: string; date: string; starterIds: string[] } | null = null;
  for (const [gameId, row] of byGame) {
    if (row.starterIds.length < 4) continue;
    if (!best || row.date > best.date) best = { gameId, date: row.date, starterIds: row.starterIds };
  }
  return best;
}

/**
 * Who started when `outId` did not play, and is not already in tonight's five.
 * Falls back to the highest-minutes teammate.
 */
export function replacementForAbsentStarter(
  outId: string,
  players: RosterPlayer[],
  already: Set<string>,
  injuries: InjuryEntry[]
): { id: string; how: "prior-absence" | "highest-minutes" } | null {
  const outLogs = players.find((p) => p.id === outId)?.logs ?? [];
  const playedGames = new Set(outLogs.filter((g) => g.minutes >= 1).map((g) => g.gameId));
  const startsInAbsences = new Map<string, number>();
  for (const p of players) {
    if (p.id === outId || already.has(p.id) || isOutTonight(p.id, injuries)) continue;
    for (const g of p.logs) {
      if (g.started !== true) continue;
      if (playedGames.has(g.gameId)) continue;
      startsInAbsences.set(p.id, (startsInAbsences.get(p.id) ?? 0) + 1);
    }
  }
  let bestId: string | null = null;
  let bestN = 0;
  for (const [id, n] of startsInAbsences) {
    if (n > bestN) {
      bestId = id;
      bestN = n;
    }
  }
  if (bestId) return { id: bestId, how: "prior-absence" };
  let minutesId: string | null = null;
  let minutes = -1;
  for (const p of players) {
    if (already.has(p.id) || isOutTonight(p.id, injuries)) continue;
    const avg = averageMinutes(p.logs);
    if (avg > minutes) {
      minutes = avg;
      minutesId = p.id;
    }
  }
  return minutesId ? { id: minutesId, how: "highest-minutes" } : null;
}

function minutesProxyFive(players: RosterPlayer[], injuries: InjuryEntry[]): string[] {
  return [...players]
    .filter((p) => !isOutTonight(p.id, injuries) && averageMinutes(p.logs) > 0)
    .sort((a, b) => averageMinutes(b.logs) - averageMinutes(a.logs))
    .slice(0, 5)
    .map((p) => p.id);
}

function knownStartGames(logs: PlayerGameLog[]): PlayerGameLog[] {
  return logs
    .filter((g) => g.minutes >= 1 && (g.started === true || g.started === false))
    .sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""));
}

/** Last three played games that actually carry a starter flag, all starts. */
export function startedLastThreePlayed(logs: PlayerGameLog[]): boolean {
  const known = knownStartGames(logs);
  return known.length >= 3 && known.slice(0, 3).every((g) => g.started === true);
}

export function teamGameStarterSets(
  players: RosterPlayer[]
): Map<string, Set<string>> {
  const flagged = flaggedTeamGames(players);
  const out = new Map<string, Set<string>>();
  for (const [gameId, row] of flagged) out.set(gameId, new Set(row.starterIds));
  return out;
}

function flaggedTeamGames(players: RosterPlayer[]): Map<string, { date: string; starterIds: Set<string> }> {
  const byGame = new Map<string, { date: string; starterIds: Set<string> }>();
  for (const p of players) {
    for (const g of p.logs) {
      if (g.started !== true) continue;
      const row = byGame.get(g.gameId) ?? { date: g.date ?? "", starterIds: new Set<string>() };
      if ((g.date ?? "") > row.date) row.date = g.date ?? "";
      row.starterIds.add(p.id);
      byGame.set(g.gameId, row);
    }
  }
  for (const [id, row] of byGame) {
    if (row.starterIds.size < 4) byGame.delete(id);
  }
  return byGame;
}

/**
 * Most recent game this player played in which the team's starters were flagged.
 * A team boxscore the player sat out does not decide his status.
 */
export function personalLatestFlaggedStart(
  player: RosterPlayer,
  flagged: Map<string, { date: string; starterIds: Set<string> }>
): PlayerGameLog | null {
  const played = [...player.logs]
    .filter((g) => g.minutes >= 1)
    .sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""));
  for (const g of played) {
    const row = flagged.get(g.gameId);
    if (!row) continue;
    if (g.started === true || g.started === false) return g;
  }
  return null;
}

/**
 * Projected five: each player's most recent flagged game, plus anyone who
 * started his last three played games. Out/Doubtful are removed. A one-game
 * fill-in loses the spot to the regular who sat that night. Minutes proxy
 * only when no boxscore flags exist.
 */
export function projectTeamStarters(input: {
  teamId: string;
  players: RosterPlayer[];
  injuries: InjuryEntry[];
  depthChartStarterIds?: string[] | null;
}): TeamStarterProjection {
  const flagged = flaggedTeamGames(input.players);
  const box = latestBoxscoreStarters(input.players);
  const latestPlayed = teamLatestPlayedGameDate(input.players);
  const boxDay = box?.date?.slice(0, 10) ?? "";
  const latestDay = latestPlayed?.slice(0, 10) ?? "";
  // absence-rotation-4dec: only treat boxscore stale when latest team game has an explicit bench row.
  const latestDayHasExplicitBench =
    latestDay &&
    input.players.some((p) =>
      p.logs.some(
        (g) =>
          g.minutes >= 1 &&
          (g.date ?? "").slice(0, 10) === latestDay &&
          g.started === false
      )
    );
  if (box && latestDay && boxDay && boxDay < latestDay && latestDayHasExplicitBench) {
    return { teamId: input.teamId, playerIds: [], source: "unknown" };
  }
  if (!box) {
    return {
      teamId: input.teamId,
      playerIds: minutesProxyFive(input.players, input.injuries),
      source: "minutes-proxy",
    };
  }
  type Cand = { id: string; last3: boolean; recentStarts: number; minutes: number };
  const cands: Cand[] = [];
  for (const p of input.players) {
    if (isOutTonight(p.id, input.injuries)) continue;
    const known = knownStartGames(p.logs);
    const last3 = startedLastThreePlayed(p.logs);
    const latest = personalLatestFlaggedStart(p, flagged);
    if (!last3 && latest?.started !== true) continue;
    cands.push({
      id: p.id,
      last3,
      recentStarts: known.slice(0, 5).filter((g) => g.started === true).length,
      minutes: averageMinutes(p.logs),
    });
  }
  cands.sort(
    (a, b) =>
      Number(b.last3) - Number(a.last3) ||
      b.recentStarts - a.recentStarts ||
      b.minutes - a.minutes
  );
  const ids = new Set(cands.slice(0, 5).map((c) => c.id));
  if (ids.size < 5) {
    for (const starterId of box.starterIds) {
      if (ids.size >= 5) break;
      if (isOutTonight(starterId, input.injuries)) continue;
      ids.add(starterId);
    }
  }
  for (const starterId of [...ids]) {
    if (!isOutTonight(starterId, input.injuries)) continue;
    ids.delete(starterId);
  }
  while (ids.size < 5) {
    const next = replacementForAbsentStarter("__gap__", input.players, ids, input.injuries);
    if (!next) break;
    ids.add(next.id);
  }
  const playerIds = [...ids];
  let depthChartNote: string | undefined;
  const depth = input.depthChartStarterIds?.filter(Boolean) ?? [];
  if (depth.length) {
    const projected = new Set(playerIds);
    const depthSet = new Set(depth);
    const same = projected.size === depthSet.size && [...projected].every((id) => depthSet.has(id));
    if (!same) {
      depthChartNote = `depth chart disagrees for team ${input.teamId}: keeping boxscore [${playerIds.join(", ")}] over depth [${depth.join(", ")}]`;
      console.log(`starters: ${depthChartNote}`);
    }
  }
  return { teamId: input.teamId, playerIds, source: "boxscore", depthChartNote };
}

/** First-listed athlete at each ESPN depth-chart position is that position's starter. */
export function parseEspnDepthChartStarters(body: unknown): string[] {
  const ids: string[] = [];
  const seen = new Set<string>();
  const push = (id: unknown) => {
    if (typeof id !== "string" && typeof id !== "number") return;
    const key = String(id);
    if (!key || seen.has(key)) return;
    seen.add(key);
    ids.push(key);
  };
  const walk = (node: unknown) => {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) {
      for (const item of node) walk(item);
      return;
    }
    const rec = node as Record<string, unknown>;
    const athletes = rec.athletes;
    if (Array.isArray(athletes) && athletes.length) {
      const first = athletes[0] as Record<string, unknown> | undefined;
      const athlete = (first?.athlete ?? first) as Record<string, unknown> | undefined;
      push(athlete?.id ?? first?.id);
      return;
    }
    for (const value of Object.values(rec)) walk(value);
  };
  walk(body);
  return ids.slice(0, 5);
}

export function loadStoredDepthChartStarters(rootDir: string, teamId: string): string[] | null {
  const combined = path.join(rootDir, "public", "data", "depth-charts.json");
  if (fs.existsSync(combined)) {
    try {
      const raw = JSON.parse(fs.readFileSync(combined, "utf8")) as Record<string, unknown>;
      const row = raw[teamId];
      if (Array.isArray(row)) return row.map((id) => String(id));
      if (row && typeof row === "object") return parseEspnDepthChartStarters(row);
    } catch {
      /* ignore a bad stored chart */
    }
  }
  const perTeam = path.join(rootDir, "public", "data", "depth-charts", `${teamId}.json`);
  if (!fs.existsSync(perTeam)) return null;
  try {
    return parseEspnDepthChartStarters(JSON.parse(fs.readFileSync(perTeam, "utf8")));
  } catch {
    return null;
  }
}

export function confirmedLineupDue(startTimeIso: string, now: Date): boolean {
  const tip = Date.parse(startTimeIso);
  if (!Number.isFinite(tip)) return false;
  const delta = tip - now.getTime();
  return delta <= CONFIRMED_LINEUP_WINDOW_MS && delta > -2 * 60 * 60 * 1000;
}

/** NBA.com live boxscore: `starter === "1"` (or true) is the confirmed five. */
export function parseNbaLiveBoxscoreStarters(
  body: unknown
): { nbaTeamId: string; playerIds: string[]; names: string[] }[] {
  const game = (body as { game?: Record<string, unknown> } | null)?.game;
  if (!game) return [];
  const sides = [game.homeTeam, game.awayTeam].filter((s) => s && typeof s === "object") as Record<
    string,
    unknown
  >[];
  const out: { nbaTeamId: string; playerIds: string[]; names: string[] }[] = [];
  for (const side of sides) {
    const nbaTeamId = String(side.teamId ?? "");
    const players = Array.isArray(side.players) ? side.players : [];
    const playerIds: string[] = [];
    const names: string[] = [];
    for (const p of players) {
      if (!p || typeof p !== "object") continue;
      const row = p as Record<string, unknown>;
      const starter = row.starter === "1" || row.starter === 1 || row.starter === true;
      if (!starter) continue;
      const id = row.personId ?? row.playerId ?? row.id;
      const name =
        (typeof row.name === "string" && row.name) ||
        (typeof row.familyName === "string" && typeof row.firstName === "string"
          ? `${row.firstName} ${row.familyName}`
          : "");
      if (id == null && !name) continue;
      if (id != null) playerIds.push(String(id));
      if (name) names.push(name);
    }
    if (nbaTeamId && (playerIds.length || names.length)) out.push({ nbaTeamId, playerIds, names });
  }
  return out;
}

export function loadStoredConfirmedLineups(
  rootDir: string,
  slateDate: string | undefined
): Map<string, string[]> {
  const map = new Map<string, string[]>();
  if (!slateDate) return map;
  const file = path.join(rootDir, "public", "data", slateDate, "confirmed-lineups.json");
  if (!fs.existsSync(file)) return map;
  try {
    const raw = JSON.parse(fs.readFileSync(file, "utf8")) as Record<string, unknown>;
    for (const [teamId, ids] of Object.entries(raw)) {
      if (!Array.isArray(ids)) continue;
      map.set(teamId, ids.map((id) => String(id)));
    }
  } catch {
    /* ignore */
  }
  return map;
}

/**
 * Card-leg players missing from a confirmed five. Returns admin warning lines.
 * A card leg is a projected/confirmed starter or a playbook-tagged leg.
 */
export function confirmedLineupMisses(
  legs: PickLeg[],
  confirmedByTeam: Map<string, Set<string>>,
  teamIdByPlayer: Map<string, string>
): string[] {
  const alerts: string[] = [];
  const seen = new Set<string>();
  for (const leg of legs) {
    const teamId = teamIdByPlayer.get(leg.playerId);
    if (!teamId) continue;
    const confirmed = confirmedByTeam.get(teamId);
    if (!confirmed || !confirmed.size) continue;
    if (confirmed.has(leg.playerId)) continue;
    const cardLeg =
      leg.starter === true ||
      leg.tags.includes(PROJECTED_STARTER_TAG) ||
      leg.tags.includes(CONFIRMED_STARTER_TAG) ||
      leg.tags.some((t) => t.startsWith("playbook:"));
    if (!cardLeg) continue;
    if (seen.has(leg.playerId)) continue;
    seen.add(leg.playerId);
    const line = `confirmed lineup: ${leg.playerName} is not in the ${leg.team} starting five`;
    alerts.push(line);
    const notes = leg.adminNotes ?? [];
    if (!notes.includes(line)) leg.adminNotes = [...notes, line];
  }
  return alerts;
}

export function stampStarterTag(
  leg: PickLeg,
  label: typeof PROJECTED_STARTER_TAG | typeof CONFIRMED_STARTER_TAG | typeof NOT_STARTING_TAG | null
): void {
  leg.tags = leg.tags.filter(
    (t) =>
      t !== PROJECTED_STARTER_TAG && t !== CONFIRMED_STARTER_TAG && t !== NOT_STARTING_TAG
  );
  if (label) leg.tags.push(label);
}

/** Confirmed NBA.com five: bench players on published starter legs get Not starting. */
export function applyConfirmedBenchLegTags(
  legs: PickLeg[],
  confirmedByTeam: Map<string, Set<string>>,
  teamIdByPlayer: Map<string, string>
): void {
  for (const leg of legs) {
    const teamId = teamIdByPlayer.get(leg.playerId);
    if (!teamId) continue;
    const confirmed = confirmedByTeam.get(teamId);
    if (!confirmed?.size) continue;
    if (confirmed.has(leg.playerId)) continue;
    const starterLeg =
      leg.starter === true ||
      leg.tags.includes(PROJECTED_STARTER_TAG) ||
      leg.tags.includes(CONFIRMED_STARTER_TAG);
    if (!starterLeg) continue;
    stampStarterTag(leg, NOT_STARTING_TAG);
  }
}
