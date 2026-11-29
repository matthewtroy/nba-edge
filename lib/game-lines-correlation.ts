import { impliedTeamTotals } from "./game-lines-consensus.js";
import type { SlateGame } from "./types.js";

export interface ImpliedVsActualRow {
  gameId: string;
  slateDate: string;
  team: string;
  impliedPts: number;
  actualPts: number;
  error: number;
}

export interface ImpliedVsActualReport {
  rows: ImpliedVsActualRow[];
  correlation: number | null;
  n: number;
}

function pearson(xs: number[], ys: number[]): number | null {
  const n = Math.min(xs.length, ys.length);
  if (n < 3) return null;
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let num = 0;
  let dx = 0;
  let dy = 0;
  for (let i = 0; i < n; i++) {
    const x = xs[i]! - mx;
    const y = ys[i]! - my;
    num += x * y;
    dx += x * x;
    dy += y * y;
  }
  const den = Math.sqrt(dx * dy);
  if (den < 1e-9) return null;
  return num / den;
}

export function buildImpliedVsActualReport(
  slate: SlateGame[],
  slateDate: string,
  teamScores: Map<string, { home: number; away: number }>
): ImpliedVsActualReport {
  const rows: ImpliedVsActualRow[] = [];
  for (const g of slate) {
    const total = g.consensusTotal ?? g.total;
    const spread = g.consensusSpread ?? g.spread;
    if (total == null || spread == null) continue;
    const scores = teamScores.get(g.id);
    if (!scores) continue;
    const imp = impliedTeamTotals(total, spread);
    rows.push({
      gameId: g.id,
      slateDate,
      team: g.homeTeam,
      impliedPts: imp.home,
      actualPts: scores.home,
      error: scores.home - imp.home,
    });
    rows.push({
      gameId: g.id,
      slateDate,
      team: g.awayTeam,
      impliedPts: imp.away,
      actualPts: scores.away,
      error: scores.away - imp.away,
    });
  }
  const implied = rows.map((r) => r.impliedPts);
  const actual = rows.map((r) => r.actualPts);
  return {
    rows,
    correlation: pearson(implied, actual),
    n: rows.length,
  };
}