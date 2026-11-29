import type { SlateGame } from "./types.js";

function median(values: number[]): number | null {
  const nums = values.filter((v) => Number.isFinite(v));
  if (!nums.length) return null;
  nums.sort((a, b) => a - b);
  const mid = Math.floor(nums.length / 2);
  return nums.length % 2 ? nums[mid]! : (nums[mid - 1]! + nums[mid]!) / 2;
}

type Outcome = { name: string; price: number; point?: number };
type Bookmaker = {
  title: string;
  markets?: { key: string; outcomes?: Outcome[] }[];
};

/** Median home spread (home point) and total from an Odds API event payload (AU bookies). */
export function consensusGameLinesFromEvent(
  payload: unknown,
  homeTeam: string
): { spread: number | null; total: number | null } {
  const e = payload as { home_team?: string; bookmakers?: Bookmaker[] };
  const home = homeTeam || e.home_team || "";
  const spreads: number[] = [];
  const totals: number[] = [];
  for (const bm of e.bookmakers ?? []) {
    if (bm.title.toLowerCase().includes("bet365")) continue;
    for (const m of bm.markets ?? []) {
      if (m.key === "spreads") {
        for (const out of m.outcomes ?? []) {
          if (out.point == null || !Number.isFinite(out.point)) continue;
          if (home && out.name === home) spreads.push(out.point);
        }
      }
      if (m.key === "totals") {
        for (const out of m.outcomes ?? []) {
          if (/over/i.test(out.name) && out.point != null && Number.isFinite(out.point)) {
            totals.push(out.point);
          }
        }
      }
    }
  }
  return { spread: median(spreads), total: median(totals) };
}

export function impliedTeamTotals(
  total: number,
  homeSpread: number
): { home: number; away: number } {
  return {
    home: total / 2 - homeSpread / 2,
    away: total / 2 + homeSpread / 2,
  };
}

export function mergeConsensusLinesOntoSlate(
  slate: SlateGame[],
  gameId: string,
  spread: number | null,
  total: number | null,
  at: string
): SlateGame[] {
  return slate.map((g) => {
    if (g.id !== gameId) return g;
    const next = { ...g };
    if (spread != null) {
      next.consensusSpread = spread;
      next.spread = spread;
    }
    if (total != null) {
      next.consensusTotal = total;
      next.total = total;
    }
    next.consensusLinesAt = at;
    return next;
  });
}

export function spreadBlowoutRisk(spread: number | undefined): boolean {
  if (spread == null || !Number.isFinite(spread)) return false;
  return Math.abs(spread) >= 10;
}