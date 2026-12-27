import type { PlayerGameLog } from "./types.js";
import { coalescePts } from "./types.js";
import { shrinkWithSample } from "./teammate-log-absence.js";
import { historicalAbsorptionWeights } from "./minutes-forecast.js";

export type StatLine = {
  minutes: number;
  fga: number;
  pts: number;
  reb: number;
  ast: number;
};

export function avgFga(games: PlayerGameLog[]): number {
  if (!games.length) return 0;
  return (
    games.reduce((s, g) => s + (g.fga ?? coalescePts(g.pts) * 0.45), 0) / games.length
  );
}

export function avgStatLine(games: PlayerGameLog[]): StatLine {
  if (!games.length) {
    return { minutes: 0, fga: 0, pts: 0, reb: 0, ast: 0 };
  }
  const n = games.length;
  return {
    minutes: games.reduce((s, g) => s + g.minutes, 0) / n,
    fga: avgFga(games),
    pts: games.reduce((s, g) => s + coalescePts(g.pts), 0) / n,
    reb: games.reduce((s, g) => s + g.reb, 0) / n,
    ast: games.reduce((s, g) => s + g.ast, 0) / n,
  };
}

/** Returner more likely tonight → beneficiary usually scores lower when returner plays. */
export function returnerMoreLikelyTonight(evWeight: number): boolean {
  return evWeight > 0.02;
}

/**
 * Do not price or show a fade/boost when the with/without log contradicts that direction.
 * When returner is more likely, a positive stat adjustment requires with > without (already priced up).
 */
export function contradictedStatAdjustment(
  evWeight: number,
  stat: keyof StatLine,
  withLine: StatLine,
  withoutLine: StatLine,
  rawDiff: number
): boolean {
  if (Math.abs(rawDiff) < 0.05) return false;
  const withoutHigher = withoutLine[stat] > withLine[stat] + 0.15;
  const withHigher = withLine[stat] > withoutLine[stat] + 0.15;
  if (returnerMoreLikelyTonight(evWeight)) {
    if (rawDiff < 0 && withHigher) return true;
    if (rawDiff > 0 && withoutHigher) return true;
  } else if (evWeight < -0.02) {
    if (rawDiff < 0 && withHigher) return true;
    if (rawDiff > 0 && withoutHigher) return true;
  }
  return false;
}

export function pairSampleMeta(
  withCount: number,
  withoutCount: number,
  gamesMissed: number
): { shrink: number; thinNote: string | null; gamesMissedLabel: string | null } {
  const shrink = shrinkWithSample(withCount, withoutCount);
  const thin =
    withCount < 3 || withoutCount < 3 || (withCount + withoutCount) < 5;
  const thinNote = thin ? "Thin sample with/without teammate" : null;
  let gamesMissedLabel: string | null = null;
  if (gamesMissed >= 3) {
    gamesMissedLabel =
      gamesMissed === 1 ? "1 game teammate missed" : `${gamesMissed} games teammate missed`;
  }
  return { shrink, thinNote, gamesMissedLabel };
}

export function absorptionWeightsForReturner(
  returnerId: string,
  teammates: { playerId: string; logs: PlayerGameLog[] }[],
  logsByPlayer: Map<string, PlayerGameLog[]>
): Map<string, number> {
  const minuteWeights = historicalAbsorptionWeights(returnerId, teammates, logsByPlayer);
  const composite = new Map<string, number>();
  const returnerLogs = logsByPlayer.get(returnerId) ?? [];
  const withGames = new Set(
    returnerLogs.filter((g) => g.minutes >= 1).map((g) => g.gameId)
  );

  for (const tm of teammates) {
    if (tm.playerId === returnerId) continue;
    const withRows = tm.logs.filter((g) => withGames.has(g.gameId) && g.minutes >= 1);
    const withoutRows = tm.logs.filter((g) => !withGames.has(g.gameId) && g.minutes >= 1);
    if (!withoutRows.length) continue;
    const w = avgStatLine(withRows);
    const wo = avgStatLine(withoutRows);
    const lift =
      Math.max(0, wo.minutes - w.minutes) +
      Math.max(0, wo.pts - w.pts) * 0.35 +
      Math.max(0, wo.reb - w.reb) * 0.25 +
      Math.max(0, wo.ast - w.ast) * 0.25 +
      Math.max(0, wo.fga - w.fga) * 0.2;
    if (lift > 0.15) composite.set(tm.playerId, lift);
  }

  if (!composite.size) return minuteWeights;

  const sum = [...composite.values()].reduce((s, v) => s + v, 0);
  if (sum < 1e-6) return minuteWeights;
  const out = new Map<string, number>();
  for (const [id, w] of composite) out.set(id, w / sum);
  return out;
}

/** Skip stacking absence beneficiary boost when recent run already reflects returner out. */
export function absenceBoostOverlapsReturnFade(input: {
  absentPlayerId: string | undefined;
  returnEffects: { returningId: string; shareWithout: number; gamesMissed?: number }[];
}): boolean {
  const id = input.absentPlayerId;
  if (!id) return false;
  return input.returnEffects.some(
    (e) =>
      e.returningId === id &&
      e.shareWithout >= 0.5 &&
      (e.gamesMissed ?? 0) >= 5
  );
}