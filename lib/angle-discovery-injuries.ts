import type { InjuryEntry, PickLeg, SlateGame } from "./types.js";
import { BACKTEST_REPO_ROOT } from "./backtest-data-read.js";
import { pitInjurySnapshotForSlate } from "./backtest-pit-injuries.js";
import { readHistoryInjuries } from "./history-odds-map.js";
import { isOutOrDoubtful } from "./injury-match.js";
import { normalizePlayerName } from "./player-names.js";

const pitCacheByDate = new Map<string, InjuryEntry[]>();

/** Resolve team label the same way playbook detect does (`lib/playbook/detect.ts` L67–74). */
export function injuryTeamName(
  inj: InjuryEntry,
  picks: PickLeg[],
  slate: SlateGame[]
): string {
  if (inj.teamName?.trim()) return inj.teamName.trim();
  if (inj.teamId) {
    for (const g of slate) {
      if (g.homeTeamId === inj.teamId) return g.homeTeam;
      if (g.awayTeamId === inj.teamId) return g.awayTeam;
    }
  }
  const byId = picks.find((p) => p.playerId === inj.playerId);
  if (byId?.team) return byId.team;
  const name = inj.playerName.toLowerCase();
  const byName = picks.find((p) =>
    name.includes(p.playerName.split(" ").pop()?.toLowerCase() ?? "")
  );
  return byName?.team ?? "";
}

function mergeInjuryRows(hist: InjuryEntry[], pit: InjuryEntry[]): InjuryEntry[] {
  if (!hist.length) return pit;
  if (!pit.length) return hist;
  const pitById = new Map(pit.map((i) => [i.playerId, i]));
  const pitByName = new Map(
    pit.map((i) => [normalizePlayerName(i.playerName), i] as const)
  );
  const out: InjuryEntry[] = [];
  for (const h of hist) {
    const pitRow =
      pitById.get(h.playerId) ??
      pitByName.get(normalizePlayerName(h.playerName)) ??
      pitByName.get(normalizePlayerName(h.playerName.split(/\s+/).slice(-2).join(" ")));
    out.push({
      ...h,
      playerId: pitRow?.playerId || h.playerId,
      teamName: h.teamName?.trim() || pitRow?.teamName || h.teamName,
      teamId: h.teamId || pitRow?.teamId || h.teamId,
      gameId: h.gameId || pitRow?.gameId || h.gameId,
    });
  }
  const seen = new Set(out.map((h) => normalizePlayerName(h.playerName)));
  for (const p of pit) {
    const key = normalizePlayerName(p.playerName);
    if (seen.has(key)) continue;
    out.push(p);
  }
  return out;
}

/**
 * PIT injuries for discovery pool: history snapshot + git PIT merge (team names often
 * missing in `history/<date>/injuries.json` — see holdout 0-leg bug).
 */
export function injuriesForAngleDiscovery(input: {
  dataRoot: string;
  date: string;
  picks: PickLeg[];
  slate: SlateGame[];
}): InjuryEntry[] | null {
  const hist = readHistoryInjuries<InjuryEntry[]>(input.dataRoot, input.date) ?? [];
  let pitRows = pitCacheByDate.get(input.date);
  if (!pitRows) {
    const pit = pitInjurySnapshotForSlate(BACKTEST_REPO_ROOT, input.date);
    pitRows = pit.ok ? pit.injuries : [];
    pitCacheByDate.set(input.date, pitRows);
  }
  const merged = mergeInjuryRows(hist, pitRows);
  if (!merged.length) return null;
  return merged.map((inj) => ({
    ...inj,
    teamName: injuryTeamName(inj, input.picks, input.slate) || inj.teamName,
  }));
}

export function injuryOnTeam(
  injuries: InjuryEntry[],
  team: string,
  picks: PickLeg[],
  slate: SlateGame[]
): boolean {
  return injuries.some(
    (i) =>
      isOutOrDoubtful(i.status) &&
      injuryTeamName(i, picks, slate) === team
  );
}

export function injuryOnOpponent(
  injuries: InjuryEntry[],
  opponent: string,
  picks: PickLeg[],
  slate: SlateGame[]
): boolean {
  return injuryOnTeam(injuries, opponent, picks, slate);
}

export function absenceMetaForLeg(input: {
  leg: PickLeg;
  injuries: InjuryEntry[];
  picks: PickLeg[];
  slate: SlateGame[];
  logsByPlayer: Map<string, import("./types.js").PlayerGameLog[]>;
  slateDate: string;
}): { starterAbsent: boolean; absencePhase: "new" | "established" | "none" } {
  const teamInj = input.injuries.filter(
    (i) =>
      isOutOrDoubtful(i.status) &&
      injuryTeamName(i, input.picks, input.slate) === input.leg.team
  );
  if (!teamInj.length) return { starterAbsent: false, absencePhase: "none" };
  let starterAbsent = false;
  let phase: "new" | "established" | "none" = "established";
  for (const inj of teamInj) {
    const logs = input.logsByPlayer.get(inj.playerId) ?? [];
    const recent = logs.filter((g) => g.date < input.slateDate).slice(0, 8);
    const avg =
      recent.reduce((s, g) => s + Math.max(g.minutes, 0), 0) /
      Math.max(recent.length, 1);
    if (avg >= 26) starterAbsent = true;
    const missed = logs.filter((g) => g.date < input.slateDate && g.minutes < 2).length;
    if (missed <= 2) phase = "new";
  }
  return { starterAbsent, absencePhase: phase };
}