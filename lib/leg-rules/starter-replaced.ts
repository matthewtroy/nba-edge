import type { InjuryEntry, PickLeg, PlayerGameLog } from "../types.js";
import { coalescePts } from "../types.js";
import { isOutOrDoubtful } from "../injury-match.js";
import { projectedMinutes, logsForModelRates } from "../baseline.js";
import { qualifiesStarter } from "../starter-eligibility.js";
import {
  absorbsAbsentMinutes,
  positionGroup,
  positionOverlapWeight,
} from "../minutes-position.js";
import type { GameLogCacheFile } from "../game-log-cache.js";

export const STARTER_REPLACED_TAG = "Starter replaced";

function playerPosition(
  playerId: string,
  cache?: GameLogCacheFile,
  picks?: PickLeg[]
): string {
  const row = cache?.[playerId];
  if (row?.position) return row.position;
  const leg = picks?.find((p) => p.playerId === playerId);
  return (leg as { playerPosition?: string } | undefined)?.playerPosition ?? "G";
}

function bestStarterLikeGameLine(
  logs: PlayerGameLog[],
  market: "reb" | "pts",
  minMinutes = 28
): string | null {
  const played = logsForModelRates(logs);
  let best: PlayerGameLog | null = null;
  for (const g of played) {
    if (g.minutes < minMinutes) continue;
    const stat = market === "reb" ? g.reb : coalescePts(g.pts);
    if (!best || stat > (market === "reb" ? best.reb : coalescePts(best.pts))) best = g;
  }
  if (!best) return null;
  const iso = best.date.slice(0, 10);
  const [, mm, dd] = iso.split("-");
  const months = [
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "May",
    "Jun",
    "Jul",
    "Aug",
    "Sep",
    "Oct",
    "Nov",
    "Dec",
  ];
  const mon = months[Math.max(0, Number(mm) - 1)] ?? mm;
  const stat = market === "reb" ? best.reb : best.pts;
  return `${Number(dd)} ${mon} ${Math.round(best.minutes)}min ${stat}${market === "reb" ? "reb" : "pts"}`;
}

function starterAbsent(inj: InjuryEntry, logsByPlayer: Map<string, PlayerGameLog[]>): boolean {
  const logs = logsByPlayer.get(inj.playerId) ?? [];
  const mins = projectedMinutes(logsForModelRates(logs));
  if (isOutOrDoubtful(inj.status)) return qualifiesStarter(logs, mins) || mins >= 22;
  if (inj.status === "Questionable") return qualifiesStarter(logs, mins);
  return false;
}

export function applyStarterReplacedRules(input: {
  picks: PickLeg[];
  injuries: InjuryEntry[];
  logsByPlayer: Map<string, PlayerGameLog[]>;
  cache?: GameLogCacheFile;
}): void {
  const absents = input.injuries.filter((i) => starterAbsent(i, input.logsByPlayer));

  for (const inj of absents) {
    const injLogs = input.logsByPlayer.get(inj.playerId) ?? [];
    const injMins = projectedMinutes(logsForModelRates(injLogs));
    const injPos = playerPosition(inj.playerId, input.cache, input.picks);
    const teamName =
      inj.teamName?.trim() ||
      input.picks.find((p) => p.playerId === inj.playerId)?.team ||
      "";

    type BackupRow = {
      id: string;
      name: string;
      mins: number;
      pos: string;
      logs: PlayerGameLog[];
    };
    let backup: BackupRow | null = null;

    const effectRank = [...(inj.teammateEffects ?? [])].sort(
      (a, b) => Math.abs(b.delta) - Math.abs(a.delta)
    );
    for (const eff of effectRank) {
      if (eff.playerId === inj.playerId) continue;
      const leg = input.picks.find(
        (p) => p.playerId === eff.playerId && p.team === teamName
      );
      if (!leg) continue;
      const logs = input.logsByPlayer.get(leg.playerId) ?? [];
      if (!logs.length) continue;
      const effMins = projectedMinutes(logsForModelRates(logs));
      if (qualifiesStarter(logs, effMins)) continue;
      if (effMins >= injMins - 1) continue;
      backup = {
        id: leg.playerId,
        name: leg.playerName,
        mins: effMins,
        pos: playerPosition(leg.playerId, input.cache, input.picks),
        logs,
      };
      break;
    }

    const pool: BackupRow[] = [];
    for (const leg of input.picks) {
      if (leg.team !== teamName || leg.playerId === inj.playerId) continue;
      const logs = input.logsByPlayer.get(leg.playerId) ?? [];
      const mins = projectedMinutes(logsForModelRates(logs));
      if (mins < 10) continue;
      const pos = playerPosition(leg.playerId, input.cache, input.picks);
      const wingForGuardStarter =
        positionGroup(injPos) === "guard" && positionGroup(pos) === "wing";
      if (!absorbsAbsentMinutes(pos, injPos) && !wingForGuardStarter) continue;
      if (
        qualifiesStarter(logs, mins) &&
        mins + 3 >= injMins &&
        positionGroup(pos) === positionGroup(injPos)
      ) {
        continue;
      }
      const injBucket = positionGroup(injPos);
      const candBucket = positionGroup(pos);
      if (injBucket === "big" && candBucket !== "big") continue;
      pool.push({ id: leg.playerId, name: leg.playerName, mins, pos, logs });
    }

    if (!backup) {
      if (positionGroup(injPos) === "guard") {
        const wings = pool
          .filter((p) => positionGroup(p.pos) === "wing" && p.mins >= 20)
          .sort((a, b) => a.mins - b.mins);
        backup = wings[0] ?? null;
      } else {
        pool.sort(
          (a, b) =>
            positionOverlapWeight(b.pos, injPos) * 100 +
            b.mins -
            (positionOverlapWeight(a.pos, injPos) * 100 + a.mins)
        );
        backup = pool[0] ?? null;
      }
    }
    if (!backup) continue;

    const cite =
      bestStarterLikeGameLine(backup.logs, "reb") ?? bestStarterLikeGameLine(backup.logs, "pts");
    const injLast = inj.playerName.split(" ").pop() ?? inj.playerName;
    const backLast = backup.name.split(" ").pop() ?? backup.name;
    const reason = cite
      ? `${injLast} out — ${backLast} steps into the starting role (~${Math.round(injMins)} min), e.g. ${cite}`
      : `${injLast} out — ${backLast} steps into the starting role (~${Math.round(injMins)} min)`;

    const scale =
      injMins > 0 && backup.mins > 0
        ? Math.min(1.35, 0.88 + injMins / Math.max(backup.mins, 12) / 5)
        : 1.1;

    for (const leg of input.picks) {
      if (leg.playerId !== backup.id) continue;
      if (leg.market === "reb" || leg.market === "pts" || leg.market === "ast") {
        const base = leg.modelProbability ?? leg.probability;
        const scaled = Math.max(0.03, Math.min(0.95, base * scale));
        leg.modelProbability = scaled;
        leg.probability = Math.max(0.03, Math.min(0.95, leg.probability * Math.min(scale, 1.12)));
        if (leg.preBlendModelProbability != null) leg.preBlendModelProbability = scaled;
      }
      const tagWorthy =
        (leg.market === "reb" && leg.line >= 10) ||
        (leg.market === "pts" &&
          leg.line >= (positionGroup(backup.pos) === "wing" ? 10 : 15)) ||
        (positionGroup(backup.pos) === "guard" && leg.market === "pts" && leg.line >= 10);
      if (!tagWorthy) continue;
      if (!leg.tags.includes(STARTER_REPLACED_TAG)) leg.tags.push(STARTER_REPLACED_TAG);
      const hasReason = leg.reasons?.some((r) => /steps into the starting role/i.test(r.text));
      if (!hasReason) {
        leg.reasons = [{ type: "angle", text: reason }, ...(leg.reasons ?? [])];
      }
      if (!leg.reasonLine?.includes("steps into")) {
        leg.reasonLine = leg.reasonLine ? `${reason} · ${leg.reasonLine}` : reason;
      }
    }
  }
}