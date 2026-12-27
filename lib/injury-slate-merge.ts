import type { InjuryEntry, SlateGame } from "./types.js";
import { normalizePlayerName } from "./player-names.js";
import { buildRosterIndex, type RosterIndex } from "./injury-match.js";
import { injuryEntryRecencyMs, newerInjuryEntry } from "./injury-report-time.js";
import { clampUnconfirmedInjuryUpgrade } from "./injury-status-clamp.js";
export function injurySlateMergeKey(
  entry: Pick<InjuryEntry, "teamId" | "playerName" | "playerId">
): string {
  const team = entry.teamId ?? "";
  const name = normalizePlayerName(entry.playerName);
  return `${team}|${name}`;
}

export function isResolvedPlayerId(playerId: string | undefined): boolean {
  return Boolean(playerId && /^\d+$/.test(playerId));
}

export function resolveInjuryPlayerIdFromIndex(
  entry: InjuryEntry,
  roster: RosterIndex
): string | undefined {
  if (isResolvedPlayerId(entry.playerId)) return entry.playerId;
  const norm = normalizePlayerName(entry.playerName);
  if (entry.teamId) {
    const scoped = roster.idByTeamName.get(`${entry.teamId}|${norm}`);
    if (scoped) return scoped;
  }
  return roster.idByName.get(norm);
}

function minIso(a?: string, b?: string): string | undefined {
  const candidates: string[] = [];
  for (const iso of [a, b]) {
    if (typeof iso === "string" && Number.isFinite(Date.parse(iso))) candidates.push(iso);
  }
  if (!candidates.length) return undefined;
  candidates.sort((x, y) => Date.parse(x) - Date.parse(y));
  return candidates[0];
}

function sourcePriority(source: string): number {
  return source === "NBA Official" ? 2 : 1;
}

function pickMergedRow(a: InjuryEntry, b: InjuryEntry): InjuryEntry {
  const pick =
    sourcePriority(a.source) !== sourcePriority(b.source)
      ? sourcePriority(a.source) > sourcePriority(b.source)
        ? a
        : b
      : newerInjuryEntry(a, b);
  const other = pick === a ? b : a;
  const playerId =
    (isResolvedPlayerId(pick.playerId) && pick.playerId) ||
    (isResolvedPlayerId(other.playerId) ? other.playerId : pick.playerId);
  const statusChangedAt =
    pick.status === other.status
      ? minIso(pick.statusChangedAt, other.statusChangedAt) ?? pick.statusChangedAt
      : pick.statusChangedAt ?? other.statusChangedAt;
  const firstObservedAt = minIso(pick.firstObservedAt, other.firstObservedAt);
  const adminFlags = [
    ...new Set([...(pick.adminFlags ?? []), ...(other.adminFlags ?? [])]),
  ];
  const merged = {
    ...pick,
    playerId,
    statusChangedAt,
    firstObservedAt,
    ...(adminFlags.length ? { adminFlags } : {}),
  };
  return clampUnconfirmedInjuryUpgrade(merged, other);
}

export function dedupeInjurySlateRows(
  rows: InjuryEntry[],
  roster?: RosterIndex | null
): InjuryEntry[] {
  const index = roster ?? buildRosterIndex([]);
  const map = new Map<string, InjuryEntry>();
  for (const row of rows) {
    const resolvedId = resolveInjuryPlayerIdFromIndex(row, index);
    const normalized: InjuryEntry = {
      ...row,
      ...(resolvedId ? { playerId: resolvedId } : {}),
    };
    const key = injurySlateMergeKey(normalized);
    const prev = map.get(key);
    map.set(key, prev ? pickMergedRow(normalized, prev) : normalized);
  }
  return [...map.values()];
}

/**
 * Keep a row when its team id or team name is on the slate.
 * ESPN ids are strings ("2" is Boston). An NBA id still matches by team name.
 */
export function attachInjuriesToSlate(
  injuries: InjuryEntry[],
  slate: SlateGame[]
): InjuryEntry[] {
  const byId = new Map<string, { id: string; name: string; gameId: string }>();
  const byName = new Map<string, { id: string; name: string; gameId: string }>();
  for (const game of slate) {
    for (const [id, name] of [
      [game.homeTeamId, game.homeTeam],
      [game.awayTeamId, game.awayTeam],
    ] as const) {
      const slot = { id: String(id), name, gameId: game.id };
      byId.set(String(id), slot);
      byName.set(name.trim().toLowerCase(), slot);
    }
  }
  const out: InjuryEntry[] = [];
  for (const row of injuries) {
    const slot =
      byId.get(String(row.teamId ?? "")) ??
      byName.get((row.teamName ?? "").trim().toLowerCase());
    if (!slot) continue;
    out.push({
      ...row,
      teamId: slot.id,
      teamName: slot.name || row.teamName,
      gameId: slot.gameId,
    });
  }
  return out;
}

/** Idempotent merge for sweeps: same output on repeated application. */
export function sweepMergeInjuryRows(
  previous: InjuryEntry[],
  incoming: InjuryEntry[],
  roster?: RosterIndex | null
): InjuryEntry[] {
  return dedupeInjurySlateRows([...previous, ...incoming], roster);
}