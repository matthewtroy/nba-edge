import type { InjuryEntry, PlayerGameLog, SlateGame } from "./types.js";
import { logsForModelRates } from "./baseline.js";
import { findInjuryForPlayer } from "./injury-match.js";
import { normalizePlayerName } from "./player-names.js";

export type PricedPlayerDrop = { name: string; reason: string };

export function latestLogTeamId(logs: PlayerGameLog[]): string | undefined {
  const withTeam = logs.filter((g) => g.teamId);
  withTeam.sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""));
  return withTeam[0]?.teamId;
}

/** Current team is the latest game log when that team is on the slate; else the ESPN roster team. */
export function resolveSlateTeamId(input: {
  rosterTeamId: string;
  logs: PlayerGameLog[];
  slateTeamIds: Set<string>;
}): { teamId: string; from: "roster" | "latest-log" } {
  const latest = latestLogTeamId(input.logs);
  if (latest && input.slateTeamIds.has(latest) && latest !== input.rosterTeamId) {
    return { teamId: latest, from: "latest-log" };
  }
  if (input.slateTeamIds.has(input.rosterTeamId)) {
    return { teamId: input.rosterTeamId, from: "roster" };
  }
  if (latest && input.slateTeamIds.has(latest)) {
    return { teamId: latest, from: "latest-log" };
  }
  return { teamId: input.rosterTeamId, from: "roster" };
}

export function pricedNamesFromOddsKeys(keys: Iterable<string>): Set<string> {
  const names = new Set<string>();
  for (const key of keys) {
    const name = key.split("|")[0]?.trim();
    if (name) names.add(normalizePlayerName(name));
  }
  return names;
}

export function formatPricedCoverageLine(
  priced: number,
  withLegs: number,
  dropped: PricedPlayerDrop[]
): string {
  const list = dropped.map((d) => `${d.name} (${d.reason})`).join(", ");
  return `picks: ${priced} priced players → ${withLegs} with legs; dropped: ${list || "none"}`;
}

/** GitHub Actions warning when more than 10% of priced players have no legs. */
export function pricedDropWarningLine(priced: number, dropped: number): string | null {
  if (priced <= 0 || dropped / priced <= 0.1) return null;
  const pct = Math.round((dropped / priced) * 100);
  return `::warning::picks: ${dropped}/${priced} priced players dropped (${pct}%)`;
}

export function confirmedOut(injuries: InjuryEntry[], player: { id: string; name: string; teamId?: string }): boolean {
  const inj = findInjuryForPlayer(injuries, player);
  return inj?.status === "Out";
}

export interface LogCachePlayer {
  id: string;
  name: string;
  teamId?: string;
  position?: string;
  headshot?: string;
  logs: PlayerGameLog[];
}

export interface SupplementedPlayer {
  id: string;
  name: string;
  teamId: string;
  teamName: string;
  position: string;
  headshotUrl: string;
  gameLogs: PlayerGameLog[];
  seasonAvgMinutes: number;
  gameId: string;
  opponent: string;
  opponentTeamId: string;
}

/**
 * Priced names missing after a roster fetch: build them from game logs on the slate team.
 * Confirmed Out stays dropped.
 */
export function playersFromLogsWhenRosterMisses(input: {
  cachePlayers: LogCachePlayer[];
  alreadyNames: Set<string>;
  pricedNames: Set<string>;
  slate: SlateGame[];
  injuries: InjuryEntry[];
  /** When set, only these teams (failed fetches). Empty means any slate team. */
  onlyTeamIds?: Set<string>;
}): { added: SupplementedPlayer[]; drops: PricedPlayerDrop[] } {
  const slateTeamIds = new Set<string>();
  for (const g of input.slate) {
    slateTeamIds.add(g.homeTeamId);
    slateTeamIds.add(g.awayTeamId);
  }
  const added: SupplementedPlayer[] = [];
  const drops: PricedPlayerDrop[] = [];
  const seen = new Set<string>();

  for (const row of input.cachePlayers) {
    const norm = normalizePlayerName(row.name);
    if (!input.pricedNames.has(norm)) continue;
    if (input.alreadyNames.has(norm) || seen.has(norm)) continue;
    seen.add(norm);
    const resolved = resolveSlateTeamId({
      rosterTeamId: row.teamId ?? "",
      logs: row.logs,
      slateTeamIds,
    });
    if (input.onlyTeamIds && !input.onlyTeamIds.has(resolved.teamId) && !input.onlyTeamIds.has(row.teamId ?? "")) {
      continue;
    }
    const game = input.slate.find(
      (g) => g.homeTeamId === resolved.teamId || g.awayTeamId === resolved.teamId
    );
    if (!game) {
      drops.push({ name: row.name, reason: "not on slate" });
      continue;
    }
    if (confirmedOut(input.injuries, { id: row.id, name: row.name, teamId: resolved.teamId })) {
      drops.push({ name: row.name, reason: "confirmed Out" });
      continue;
    }
    const rateLogs = logsForModelRates(row.logs);
    if (rateLogs.length < 3) {
      drops.push({ name: row.name, reason: "no projection" });
      continue;
    }
    const avgMin = rateLogs.reduce((s, g) => s + g.minutes, 0) / rateLogs.length;
    const home = game.homeTeamId === resolved.teamId;
    added.push({
      id: row.id,
      name: row.name,
      teamId: resolved.teamId,
      teamName: home ? game.homeTeam : game.awayTeam,
      position: row.position ?? "G",
      headshotUrl: row.headshot ?? "",
      gameLogs: row.logs,
      seasonAvgMinutes: avgMin,
      gameId: game.id,
      opponent: home ? game.awayTeam : game.homeTeam,
      opponentTeamId: home ? game.awayTeamId : game.homeTeamId,
    });
  }
  return { added, drops };
}

export function summarizePricedCoverage(input: {
  oddsKeys: Iterable<string>;
  consideredNames: { name: string }[];
  picks: { playerName: string }[];
  skips: PricedPlayerDrop[];
}): { priced: number; withLegs: number; dropped: PricedPlayerDrop[]; line: string; warning: string | null } {
  const pricedSet = pricedNamesFromOddsKeys(input.oddsKeys);
  const considered = new Map<string, string>();
  for (const p of input.consideredNames) considered.set(normalizePlayerName(p.name), p.name);
  const skipBy = new Map<string, PricedPlayerDrop>();
  for (const s of input.skips) skipBy.set(normalizePlayerName(s.name), s);
  const withLegNames = new Set(input.picks.map((p) => normalizePlayerName(p.playerName)));
  const dropped: PricedPlayerDrop[] = [];
  let priced = 0;
  let withLegs = 0;
  for (const norm of pricedSet) {
    const display = considered.get(norm) ?? skipBy.get(norm)?.name;
    if (!display && !skipBy.has(norm)) continue;
    priced += 1;
    if (withLegNames.has(norm)) {
      withLegs += 1;
      continue;
    }
    dropped.push(skipBy.get(norm) ?? { name: display ?? norm, reason: "no legs" });
  }
  return {
    priced,
    withLegs,
    dropped,
    line: formatPricedCoverageLine(priced, withLegs, dropped),
    warning: pricedDropWarningLine(priced, dropped.length),
  };
}
