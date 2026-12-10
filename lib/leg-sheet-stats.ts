import type { Market, PickLeg, PlayerGameLog } from "./types.js";
import {
  lastTenGameLogDates,
  lastTenOpponentAbbrevs,
  lastTenVsLine,
  opponentAbbrevForGameLog,
  statValue,
} from "./leg-history.js";
import { dedupePlayerGameLogsByGameId } from "./game-log-normalize.js";

/** Compact last-10 row stamped on picks for the leg sheet stats table. */
export interface LegSheetBoxScore {
  date: string;
  opp: string;
  minutes?: number;
  pts?: number | null;
  reb?: number;
  ast?: number;
  threes?: number;
  q1Pts?: number | null;
  q1Reb?: number | null;
  q1Ast?: number | null;
  isHome?: boolean;
}

export type LegSheetBoxColumn =
  | "min"
  | "pts"
  | "reb"
  | "ast"
  | "3pm"
  | "q1pts"
  | "q1reb"
  | "q1ast";

export interface LegSheetSplitRow {
  key: "season" | "home" | "away" | "vsOpp" | "without" | "with";
  label: string;
  value: number | null;
  sample?: number;
}

const BOX_COLUMNS: LegSheetBoxColumn[] = [
  "min",
  "pts",
  "reb",
  "ast",
  "3pm",
  "q1pts",
  "q1reb",
  "q1ast",
];

export function legSheetHighlightColumn(market: Market): LegSheetBoxColumn | null {
  if (market === "3pm") return "3pm";
  if (market === "pts" || market === "reb" || market === "ast") return market;
  if (market === "q1pts" || market === "q1reb" || market === "q1ast") return market;
  if (market === "dd" || market === "td") return "pts";
  return null;
}

export function legSheetBoxColumnLabel(col: LegSheetBoxColumn): string {
  if (col === "3pm") return "3PM";
  if (col === "min") return "MIN";
  if (col === "q1pts") return "Q1P";
  if (col === "q1reb") return "Q1R";
  if (col === "q1ast") return "Q1A";
  return col.toUpperCase();
}

function boxCellValue(row: LegSheetBoxScore, col: LegSheetBoxColumn): number | null | undefined {
  switch (col) {
    case "min":
      return row.minutes;
    case "pts":
      return row.pts;
    case "reb":
      return row.reb;
    case "ast":
      return row.ast;
    case "3pm":
      return row.threes;
    case "q1pts":
      return row.q1Pts;
    case "q1reb":
      return row.q1Reb;
    case "q1ast":
      return row.q1Ast;
    default:
      return undefined;
  }
}

export function legSheetVisibleBoxColumns(
  market: Market,
  rows: LegSheetBoxScore[]
): LegSheetBoxColumn[] {
  const highlight = legSheetHighlightColumn(market);
  const prefer =
    market.startsWith("q1")
      ? (["q1pts", "q1reb", "q1ast", "min", "pts", "reb", "ast", "3pm"] as LegSheetBoxColumn[])
      : market === "3pm"
        ? (["3pm", "min", "pts", "reb", "ast"] as LegSheetBoxColumn[])
        : market === "dd" || market === "td"
          ? (["pts", "reb", "ast", "min", "3pm"] as LegSheetBoxColumn[])
          : (["pts", "reb", "ast", "3pm", "min"] as LegSheetBoxColumn[]);

  const visible = prefer.filter((col) =>
    rows.some((r) => {
      const v = boxCellValue(r, col);
      return v != null && Number.isFinite(v);
    })
  );
  if (highlight && !visible.includes(highlight)) {
    const forced = prefer.find((col) => col === highlight);
    if (forced) visible.unshift(forced);
  }
  return [...new Set(visible)];
}

export function compactLastTenBoxScores(logs: PlayerGameLog[]): LegSheetBoxScore[] {
  const sorted = dedupePlayerGameLogsByGameId(logs);
  return sorted.slice(0, 10).map((g) => ({
    date: g.date,
    opp: opponentAbbrevForGameLog(g),
    minutes: g.minutes,
    pts: g.pts,
    reb: g.reb,
    ast: g.ast,
    threes: g.threes,
    q1Pts: g.q1Pts,
    q1Reb: g.q1Reb,
    q1Ast: g.q1Ast,
    isHome: g.isHome,
  }));
}

function statFromLogs(logs: PlayerGameLog[], market: Market): number | null {
  const vals: number[] = [];
  for (const g of logs) {
    const v = statValue(g, market);
    if (v != null && Number.isFinite(v)) vals.push(v);
  }
  if (!vals.length) return null;
  return vals.reduce((a, b) => a + b, 0) / vals.length;
}

function seasonStatFromLeg(leg: PickLeg, market: Market): number | null {
  const season = leg.seasonAvg;
  if (!season) return null;
  if (market === "3pm") return season.threes;
  if (market === "pts" || market === "q1pts") return season.pts;
  if (market === "reb" || market === "q1reb") return season.reb;
  if (market === "ast" || market === "q1ast") return season.ast;
  if (market === "dd" || market === "td") return season.pts;
  return null;
}

/** Parse absence headline (canonical arrow form + legacy With/out: templates). */
export function absenceWithoutStatFromLeg(leg: PickLeg): {
  value: number;
  sample?: number;
  season?: number;
} | null {
  const market = leg.market;
  if (market === "dd" || market === "td") return null;
  const statWord =
    market === "3pm"
      ? "3pm"
      : market === "q1pts"
        ? "q1 pts"
        : market === "q1reb"
          ? "q1 reb"
          : market === "q1ast"
            ? "q1 ast"
            : market;
  const escaped = statWord.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const arrowPattern = new RegExp(
    `([\\d.]+)\\s+${escaped}\\s+in\\s+(\\d+)\\s+games? without him \\(vs\\s+([\\d.]+)\\s+avg\\)`,
    "i"
  );
  const pattern = new RegExp(
    `averages\\s+([\\d.]+)\\s+${escaped}[^()]*over\\s+(\\d+)\\s+games`,
    "i"
  );
  const legacyPattern = new RegExp(
    `([\\d.]+)\\s+${escaped}[^()]*in\\s+(\\d+)\\s+games without`,
    "i"
  );
  const seasonPattern = /\((?:season|vs)\s+([\d.]+)/i;
  for (const r of leg.reasons ?? []) {
    const text = typeof r === "string" ? r : r.text;
    const arrow = text.match(arrowPattern);
    if (arrow) {
      const value = Number(arrow[1]);
      const sample = Number(arrow[2]);
      const season = Number(arrow[3]);
      if (!Number.isFinite(value)) continue;
      return {
        value,
        sample: Number.isFinite(sample) ? sample : leg.withoutSampleGames,
        season: Number.isFinite(season) ? season : undefined,
      };
    }
    const m = text.match(pattern) ?? text.match(legacyPattern);
    if (!m) continue;
    const value = Number(m[1]);
    const sample = Number(m[2]);
    const seasonM = text.match(seasonPattern);
    if (!Number.isFinite(value)) continue;
    return {
      value,
      sample: Number.isFinite(sample) ? sample : leg.withoutSampleGames,
      season: seasonM?.[1] != null ? Number(seasonM[1]) : undefined,
    };
  }
  if (leg.withoutSampleGames != null && leg.withoutSampleGames >= 1) {
    const season = seasonStatFromLeg(leg, market);
    return season != null ? { value: season, sample: leg.withoutSampleGames, season } : null;
  }
  return null;
}

export function legSheetSplitRows(
  leg: PickLeg,
  logs: PlayerGameLog[],
  defendingTeamId?: string
): LegSheetSplitRow[] {
  const market = leg.market;
  const played = [...logs]
    .filter((g) => g.minutes > 0)
    .sort((a, b) => b.date.localeCompare(a.date));

  const seasonVal = seasonStatFromLeg(leg, market) ?? statFromLogs(played, market);
  const homeGames = played.filter((g) => g.isHome === true);
  const awayGames = played.filter((g) => g.isHome === false);
  const homeVal = statFromLogs(homeGames, market);
  const awayVal = statFromLogs(awayGames, market);
  const vsGames = defendingTeamId
    ? played.filter((g) => g.opponentTeamId === defendingTeamId)
    : played.filter((g) =>
        g.opponent?.toLowerCase().includes((leg.opponent ?? "").split(" ").pop()?.toLowerCase() ?? "___")
      );
  const vsVal = statFromLogs(vsGames, market);

  const withoutParsed = absenceWithoutStatFromLeg(leg);

  const rows: LegSheetSplitRow[] = [
    {
      key: "season",
      label: "Season",
      value: seasonVal,
      sample: played.length || undefined,
    },
    {
      key: "home",
      label: "Home",
      value: homeVal,
      sample: homeGames.length || undefined,
    },
    {
      key: "away",
      label: "Away",
      value: awayVal,
      sample: awayGames.length || undefined,
    },
    {
      key: "vsOpp",
      label: "Vs opp",
      value: vsVal,
      sample: vsGames.length || undefined,
    },
  ];

  if (withoutParsed) {
    rows.push({
      key: "without",
      label: "Without",
      value: withoutParsed.value,
      sample: withoutParsed.sample,
    });
    const withSample = played.length;
    const seasonForWith = seasonStatFromLeg(leg, market);
    if (seasonForWith != null && withoutParsed.sample != null && withSample > withoutParsed.sample) {
      rows.push({
        key: "with",
        label: "With",
        value: seasonForWith,
        sample: withSample - withoutParsed.sample,
      });
    }
  }

  return rows.filter((r) => r.value != null && Number.isFinite(r.value));
}

export function formatLegSheetStat(n: number): string {
  return n % 1 === 0 ? String(n) : n.toFixed(1);
}

export function legSheetStatsView(leg: PickLeg, modelLeg: PickLeg, defendingTeamId?: string) {
  const last10 =
    leg.recentTenVsLine ??
    modelLeg.recentTenVsLine ??
    modelLeg.recentVsLine ??
    leg.recentVsLine ??
    [];
  const boxScores =
    modelLeg.lastTenBoxScores ??
    leg.lastTenBoxScores ??
    synthesizeBoxScoresFromLeg(modelLeg, leg);
  const columns = legSheetVisibleBoxColumns(modelLeg.market, boxScores);
  const highlight = legSheetHighlightColumn(modelLeg.market);
  const splits = legSheetSplitRows(modelLeg, boxScoresToLogs(boxScores), defendingTeamId);
  return {
    market: modelLeg.market,
    line: modelLeg.line,
    last10,
    last10Vals: modelLeg.lastTenStatValues ?? leg.lastTenStatValues,
    last10Opponents:
      modelLeg.lastTenOpponentAbbrevs ??
      leg.lastTenOpponentAbbrevs ??
      boxScores.map((b) => b.opp),
    last10Dates:
      modelLeg.lastTenGameDates ?? leg.lastTenGameDates ?? boxScores.map((b) => b.date),
    boxScores,
    columns,
    highlight,
    splits,
  };
}

function synthesizeBoxScoresFromLeg(modelLeg: PickLeg, leg: PickLeg): LegSheetBoxScore[] {
  const dates = modelLeg.lastTenGameDates ?? leg.lastTenGameDates ?? [];
  const opps = modelLeg.lastTenOpponentAbbrevs ?? leg.lastTenOpponentAbbrevs ?? [];
  const vals = modelLeg.lastTenStatValues ?? leg.lastTenStatValues ?? [];
  const market = modelLeg.market;
  const n = Math.max(dates.length, opps.length, vals.length);
  if (!n) return [];
  const out: LegSheetBoxScore[] = [];
  for (let i = 0; i < Math.min(n, 10); i++) {
    const row: LegSheetBoxScore = {
      date: dates[i] ?? "",
      opp: opps[i] ?? "",
    };
    const v = vals[i];
    if (v != null) {
      if (market === "pts" || market === "dd" || market === "td") row.pts = v;
      else if (market === "reb") row.reb = v;
      else if (market === "ast") row.ast = v;
      else if (market === "3pm") row.threes = v;
      else if (market === "q1pts") row.q1Pts = v;
      else if (market === "q1reb") row.q1Reb = v;
      else if (market === "q1ast") row.q1Ast = v;
    }
    out.push(row);
  }
  return out;
}

function boxScoresToLogs(rows: LegSheetBoxScore[]): PlayerGameLog[] {
  return rows.map((r) => ({
    gameId: r.date,
    date: r.date,
    minutes: r.minutes ?? 0,
    pts: r.pts ?? 0,
    reb: r.reb ?? 0,
    ast: r.ast ?? 0,
    threes: r.threes ?? 0,
    q1Pts: r.q1Pts,
    q1Reb: r.q1Reb,
    q1Ast: r.q1Ast,
    opponent: r.opp,
    isHome: r.isHome,
  }));
}

export function stampLegSheetBoxScores(logs: PlayerGameLog[]): LegSheetBoxScore[] {
  return compactLastTenBoxScores(logs);
}