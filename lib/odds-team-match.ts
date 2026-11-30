import type { SlateGame } from "./types.js";
import { NAME_TO_TRICODE } from "./team-abbrev.js";

export type OddsEventRow = {
  id: string;
  home_team: string;
  away_team: string;
  commence_time?: string;
};

const FULL_NAMES = Object.keys(NAME_TO_TRICODE);
const TRICODE_TO_FULL: Record<string, string> = {};
for (const [full, tri] of Object.entries(NAME_TO_TRICODE)) {
  if (!TRICODE_TO_FULL[tri]) TRICODE_TO_FULL[tri] = full;
}

/** Nickname (last token) → full name when unique among the 30 NBA teams. */
const UNIQUE_NICK: Record<string, string> = (() => {
  const counts = new Map<string, string[]>();
  for (const full of FULL_NAMES) {
    const parts = full.split(/\s+/);
    const nick = parts[parts.length - 1]!.toLowerCase();
  const city = parts.length > 1 ? parts.slice(0, -1).join(" ").toLowerCase() : "";
    const keys = [nick];
    if (city.includes("los angeles") && nick === "lakers") keys.push("lakers");
    if (city.includes("los angeles") && nick === "clippers") keys.push("clippers");
    if (full === "Philadelphia 76ers") keys.push("76ers");
    if (full === "Portland Trail Blazers") keys.push("trail blazers", "blazers");
    if (full === "Oklahoma City Thunder") keys.push("thunder");
    if (full === "Golden State Warriors") keys.push("warriors");
    if (full === "New Orleans Pelicans") keys.push("pelicans");
    if (full === "San Antonio Spurs") keys.push("spurs");
    if (full === "Minnesota Timberwolves") keys.push("timberwolves", "wolves");
    for (const k of keys) {
      const list = counts.get(k) ?? [];
      list.push(full);
      counts.set(k, list);
    }
  }
  const out: Record<string, string> = {};
  for (const [k, list] of counts) {
    if (list.length === 1) out[k] = list[0]!;
  }
  return out;
})();

function norm(s: string): string {
  return s.trim().toLowerCase();
}

/** Slate / odds shorthand → canonical full name (all 30 teams). */
const SLATE_SHORT: Record<string, string> = {
  hawks: "Atlanta Hawks",
  celtics: "Boston Celtics",
  nets: "Brooklyn Nets",
  hornets: "Charlotte Hornets",
  bulls: "Chicago Bulls",
  cavaliers: "Cleveland Cavaliers",
  cavs: "Cleveland Cavaliers",
  mavericks: "Dallas Mavericks",
  mavs: "Dallas Mavericks",
  nuggets: "Denver Nuggets",
  pistons: "Detroit Pistons",
  warriors: "Golden State Warriors",
  rockets: "Houston Rockets",
  pacers: "Indiana Pacers",
  clippers: "LA Clippers",
  lakers: "Los Angeles Lakers",
  grizzlies: "Memphis Grizzlies",
  heat: "Miami Heat",
  bucks: "Milwaukee Bucks",
  timberwolves: "Minnesota Timberwolves",
  wolves: "Minnesota Timberwolves",
  pelicans: "New Orleans Pelicans",
  knicks: "New York Knicks",
  thunder: "Oklahoma City Thunder",
  magic: "Orlando Magic",
  "76ers": "Philadelphia 76ers",
  sixers: "Philadelphia 76ers",
  suns: "Phoenix Suns",
  blazers: "Portland Trail Blazers",
  "trail blazers": "Portland Trail Blazers",
  kings: "Sacramento Kings",
  spurs: "San Antonio Spurs",
  raptors: "Toronto Raptors",
  jazz: "Utah Jazz",
  wizards: "Washington Wizards",
};

/** Resolve a slate or Odds API label to canonical full ESPN display name. */
export function resolveCanonicalTeamName(label: string): string | undefined {
  const n = norm(label);
  if (!n) return undefined;
  if (SLATE_SHORT[n]) return SLATE_SHORT[n];
  if (n === "los angeles clippers") return "LA Clippers";
  const exact = FULL_NAMES.find((f) => norm(f) === n);
  if (exact) {
    if (exact === "Los Angeles Clippers") return "LA Clippers";
    return exact;
  }
  const tri = label.trim().toUpperCase();
  if (TRICODE_TO_FULL[tri]) return TRICODE_TO_FULL[tri];
  const viaNick = UNIQUE_NICK[n];
  if (viaNick) return viaNick;
  if (n.includes("trail") && n.includes("blazer")) return "Portland Trail Blazers";
  if (n === "76ers" || n.includes("philadelphia")) return "Philadelphia 76ers";
  if (n === "la clippers") return "LA Clippers";
  if (n === "los angeles lakers") return "Los Angeles Lakers";
  return undefined;
}

export function oddsTeamMatchesSlate(slateTeam: string, oddsTeam: string): boolean {
  const a = resolveCanonicalTeamName(slateTeam);
  const b = resolveCanonicalTeamName(oddsTeam);
  if (a && b) return a === b;
  return norm(slateTeam) === norm(oddsTeam);
}

const TIP_MATCH_MS = 12 * 60 * 60 * 1000;

export function commenceTimeMatchesSlate(
  gameStartTime: string,
  commenceTime?: string
): boolean {
  if (!commenceTime) return true;
  const tip = new Date(gameStartTime).getTime();
  const start = new Date(commenceTime).getTime();
  if (!Number.isFinite(tip) || !Number.isFinite(start)) return true;
  return Math.abs(start - tip) <= TIP_MATCH_MS;
}

export function matchOddsEventIdForGame(
  game: SlateGame,
  events: OddsEventRow[]
): string | undefined {
  const hit = events.find(
    (ev) =>
      oddsTeamMatchesSlate(game.homeTeam, ev.home_team) &&
      oddsTeamMatchesSlate(game.awayTeam, ev.away_team) &&
      commenceTimeMatchesSlate(game.startTime, ev.commence_time)
  );
  return hit?.id;
}