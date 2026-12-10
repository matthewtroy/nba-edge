import type { GameLogCacheFile } from "./game-log-cache.js";
import { stampLegacyLogSources } from "./game-log-cache.js";
import type { InjuryEntry, PickLeg, PlayerGameLog, SlateGame } from "./types.js";

/** Earliest scheduled tip on slate date (UTC ISO). */
export function firstTipOnSlate(slate: SlateGame[], slateDate: string): string {
  const onDay = slate
    .map((g) => g.startTime)
    .filter((t) => t?.slice(0, 10) === slateDate)
    .sort();
  return onDay[0] ?? `${slateDate}T23:59:59.000Z`;
}

export function filterLogsPointInTime(
  logs: PlayerGameLog[],
  slateDate: string,
  slateGameIds?: Set<string>
): PlayerGameLog[] {
  return logs.filter((g) => {
    if (slateGameIds?.has(g.gameId)) return false;
    const d = g.date?.slice(0, 10) ?? "";
    return d < slateDate;
  });
}

export type PitValidation = { ok: boolean; violations: string[] };

export function assertPointInTimeInputs(input: {
  slateDate: string;
  slate: SlateGame[];
  logsByPlayer: Map<string, PlayerGameLog[]>;
  injuries: InjuryEntry[];
  picks: PickLeg[];
}): PitValidation {
  const violations: string[] = [];
  const tip = firstTipOnSlate(input.slate, input.slateDate);

  for (const [pid, logs] of input.logsByPlayer) {
    for (const g of logs) {
      const d = g.date?.slice(0, 10) ?? "";
      if (d >= input.slateDate) {
        violations.push(`log ${pid} date ${d} ≥ slate ${input.slateDate}`);
        break;
      }
    }
  }

  for (const inj of input.injuries) {
    const u = inj.updatedAt?.slice(0, 10) ?? "";
    if (u > input.slateDate) {
      violations.push(`injury ${inj.playerName} updatedAt ${u} > slate ${input.slateDate}`);
    }
  }

  const pickOddsAfter = input.picks.find((p) => {
    const o = p.oddsPulledAt ?? "";
    return o.slice(0, 10) > input.slateDate;
  });
  if (pickOddsAfter) {
    violations.push(`pick oddsPulledAt after slate: ${pickOddsAfter.id} ${pickOddsAfter.oddsPulledAt}`);
  }

  void tip;
  return { ok: violations.length === 0, violations };
}

export function buildPitLogsMap(
  cacheLogs: Map<string, PlayerGameLog[]>,
  slateDate: string,
  slateGameIds?: Set<string>
): Map<string, PlayerGameLog[]> {
  const out = new Map<string, PlayerGameLog[]>();
  for (const [id, logs] of cacheLogs) {
    out.set(id, filterLogsPointInTime(logs, slateDate, slateGameIds));
  }
  return out;
}

/** Rebuild cache rows with logs visible only before slate tip (and never on-slate game ids). */
export function pitScopedGameLogCache(
  cache: GameLogCacheFile,
  slateDate: string,
  slateGameIds?: Set<string>
): GameLogCacheFile {
  const out: GameLogCacheFile = {};
  for (const [id, row] of Object.entries(cache)) {
    if (!row) continue;
    out[id] = {
      ...row,
      logs: filterLogsPointInTime(
        stampLegacyLogSources(row.logs ?? []),
        slateDate,
        slateGameIds
      ),
    };
  }
  return out;
}

/**
 * PIT logs for playbook + rotation audits: full game-log-cache slice, with live
 * roster rows overlaid when the pipeline fetched fresher logs for priced players.
 * Priced legs alone omit Out/Doubtful absentees — guardrails need their logs too.
 */
export function playbookLogsByPlayer(input: {
  cache: GameLogCacheFile;
  slateDate: string;
  slateGameIds: Set<string>;
  liveByPlayer?: Iterable<readonly [string, PlayerGameLog[]]>;
}): Map<string, PlayerGameLog[]> {
  const fromCache = buildPitLogsMap(
    new Map(
      Object.entries(input.cache).map(([id, row]) => [id, stampLegacyLogSources(row?.logs ?? [])])
    ),
    input.slateDate,
    input.slateGameIds
  );
  if (!input.liveByPlayer) return fromCache;
  for (const [id, logs] of input.liveByPlayer) {
    const pit = filterLogsPointInTime(logs, input.slateDate, input.slateGameIds);
    if (pit.length) fromCache.set(id, pit);
  }
  return fromCache;
}