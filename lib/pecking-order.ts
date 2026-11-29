import type { InjuryEntry, Market, PickLeg, PlayerGameLog } from "./types.js";
import { findInjuryForPlayer, isOutOrDoubtful } from "./injury-match.js";
import { teammateReturnProbability } from "./role-risk.js";
import { logsForModelRates } from "./baseline.js";
import { playerLastName } from "./player-last-name.js";
import type { LegAngle } from "./leg-angle.js";
import { buildLegAngles } from "./leg-angle.js";

export interface PeckingBuildContext {
  picks: PickLeg[];
  injuries?: InjuryEntry[];
  logsByPlayer?: Map<string, PlayerGameLog[]>;
}

type PeckingStat = "pts" | "reb" | "ast" | "3pm";

function peckingStat(market: Market): PeckingStat | null {
  if (market === "q1pts" || market === "pts") return "pts";
  if (market === "q1reb" || market === "reb") return "reb";
  if (market === "q1ast" || market === "ast") return "ast";
  if (market === "3pm") return "3pm";
  if (market === "dd" || market === "td") return null;
  return null;
}

function ddTdComponents(market: Market): PeckingStat[] {
  if (market === "dd" || market === "td") return ["pts", "reb", "ast"];
  const s = peckingStat(market);
  return s ? [s] : [];
}

function pPlayTonight(
  playerId: string,
  playerName: string,
  team: string,
  injuries: InjuryEntry[] | undefined
): number {
  if (!injuries?.length) return 1;
  const inj = findInjuryForPlayer(injuries, {
    id: playerId,
    name: playerName,
    teamId: "",
  });
  if (!inj) return 1;
  if (isOutOrDoubtful(inj.status)) return 0;
  const p = teammateReturnProbability(inj.status);
  return p ?? 1;
}

function weightedRate(
  logs: PlayerGameLog[],
  rate: (g: PlayerGameLog) => number
): number {
  const played = logsForModelRates(logs);
  if (!played.length) return 0;
  let wSum = 0;
  let n = 0;
  for (const g of played.slice(0, 15)) {
    const w = g.minutes;
    if (w < 1) continue;
    wSum += rate(g) * w;
    n += w;
  }
  return n > 0 ? wSum / n : 0;
}

function shotSharePerMin(logs: PlayerGameLog[]): number {
  return weightedRate(logs, (g) => {
    const fga = g.fga ?? 0;
    const fta = g.fta ?? 0;
    const mins = Math.max(g.minutes, 0.5);
    return (fga + 0.44 * fta) / mins;
  });
}

function rebPer36(logs: PlayerGameLog[]): number {
  return weightedRate(logs, (g) => (g.reb / Math.max(g.minutes, 0.5)) * 36);
}

function astSharePerMin(logs: PlayerGameLog[]): number {
  return weightedRate(logs, (g) => g.ast / Math.max(g.minutes, 0.5));
}

function threePaPerMin(logs: PlayerGameLog[]): number {
  return weightedRate(logs, (g) => (g.fg3a ?? g.threes ?? 0) / Math.max(g.minutes, 0.5));
}

function shareForStat(stat: PeckingStat, logs: PlayerGameLog[]): number {
  switch (stat) {
    case "pts":
      return shotSharePerMin(logs);
    case "reb":
      return rebPer36(logs);
    case "ast":
      return astSharePerMin(logs);
    case "3pm":
      return threePaPerMin(logs);
  }
}

function teammatesOnTeamGame(
  leg: PickLeg,
  ctx: PeckingBuildContext
): { playerId: string; playerName: string; pPlay: number }[] {
  const byId = new Map<string, { playerId: string; playerName: string; pPlay: number }>();
  for (const inj of ctx.injuries ?? []) {
    if (inj.teamName !== leg.team) continue;
    if (inj.gameId && inj.gameId !== leg.gameId) continue;
    const pp = pPlayTonight(inj.playerId, inj.playerName, leg.team, ctx.injuries);
    if (pp < 0.05) continue;
    const tlogs = ctx.logsByPlayer?.get(inj.playerId);
    if (tlogs?.length) {
      const played = logsForModelRates(tlogs);
      const avgMin =
        played.reduce((s, g) => s + g.minutes, 0) / Math.max(1, played.length);
      if (avgMin < 12) continue;
    }
    byId.set(inj.playerId, {
      playerId: inj.playerId,
      playerName: inj.playerName,
      pPlay: pp,
    });
  }
  for (const p of ctx.picks) {
    if (p.gameId !== leg.gameId || p.team !== leg.team) continue;
    const pp = pPlayTonight(p.playerId, p.playerName, p.team, ctx.injuries);
    if (pp < 0.05) continue;
    const cur = byId.get(p.playerId);
    const next = {
      playerId: p.playerId,
      playerName: p.playerName,
      pPlay: Math.max(cur?.pPlay ?? 0, pp),
    };
    byId.set(p.playerId, next);
  }
  if (!byId.has(leg.playerId)) {
    byId.set(leg.playerId, {
      playerId: leg.playerId,
      playerName: leg.playerName,
      pPlay: pPlayTonight(leg.playerId, leg.playerName, leg.team, ctx.injuries),
    });
  }
  return [...byId.values()];
}

export interface PeckingVerdict {
  blocked: boolean;
  rank?: number;
  label?: string;
  aheadNames?: string[];
}

function peckingBlockedOneStat(
  leg: PickLeg,
  stat: PeckingStat,
  ctx: PeckingBuildContext,
  angles: LegAngle[]
): PeckingVerdict {
  const relieved = angles.some(
    (a) => (a.kind === "ABSENCE" || a.kind === "ROLE") && statMatchesAngle(stat, a, leg.market)
  );
  if (relieved) return { blocked: false };

  const mates = teammatesOnTeamGame(leg, ctx);
  const scored: { id: string; name: string; score: number; pPlay: number }[] = [];
  for (const m of mates) {
    const logs = ctx.logsByPlayer?.get(m.playerId) ?? [];
    const base = shareForStat(stat, logs);
    scored.push({
      id: m.playerId,
      name: m.playerName,
      score: base * m.pPlay,
      pPlay: m.pPlay,
    });
  }
  scored.sort((a, b) => b.score - a.score);
  const idx = scored.findIndex((s) => s.id === leg.playerId);
  if (idx < 0) return { blocked: false };
  const rank = idx + 1;
  if (rank < 3) return { blocked: false, rank };

  const ahead = scored.slice(0, 2).filter((s) => s.pPlay >= 0.5);
  if (ahead.length < 2) return { blocked: false, rank };

  const statLabel =
    stat === "pts"
      ? "scorer"
      : stat === "reb"
        ? "rebounder"
        : stat === "ast"
          ? "creator"
          : "shooter";
  const names = ahead.map((s) => playerLastName(s.name)).join(", ");
  return {
    blocked: true,
    rank,
    aheadNames: ahead.map((s) => s.name),
    label: `Pecking order: ${ordinal(rank)} ${statLabel} (${names} playing)`,
  };
}

function ordinal(n: number): string {
  if (n === 3) return "3rd";
  if (n === 4) return "4th";
  return `${n}th`;
}

function statMatchesAngle(stat: PeckingStat, angle: LegAngle, market: Market): boolean {
  const t = angle.text.toLowerCase();
  if (stat === "pts" || market === "q1pts") return /\bpts\b|shots|fga|scor/i.test(t);
  if (stat === "reb" || market === "q1reb") return /\breb\b|rebound|big/i.test(t);
  if (stat === "ast" || market === "q1ast") return /\bast\b|assist|creator/i.test(t);
  if (stat === "3pm") return /3pm|three|3s|3pa/i.test(t);
  return true;
}

export function peckingVerdictForLeg(
  leg: PickLeg,
  ctx: PeckingBuildContext,
  angleInput?: Parameters<typeof buildLegAngles>[0]
): PeckingVerdict {
  const angles = buildLegAngles(angleInput ?? { leg });
  const stats = ddTdComponents(leg.market);
  if (!stats.length) return { blocked: false };
  let worst: PeckingVerdict = { blocked: false };
  for (const stat of stats) {
    const v = peckingBlockedOneStat(leg, stat, ctx, angles);
    if (v.blocked) return v;
    if (v.rank != null && (worst.rank == null || v.rank > worst.rank)) worst = v;
  }
  return worst;
}

export function attachPeckingAdminNote(leg: PickLeg, verdict: PeckingVerdict): void {
  if (!verdict.blocked || !verdict.label) return;
  const note = verdict.label;
  leg.adminNotes = [...(leg.adminNotes ?? []), note];
}