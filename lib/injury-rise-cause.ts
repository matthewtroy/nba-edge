import type { InjuryEntry, PlayerGameLog } from "./types.js";
import { logsForModelRates } from "./baseline.js";
import { playerLastName } from "./player-last-name.js";
import { isOutOrDoubtful } from "./injury-match.js";
import { sharePlayedLast5, teammateReturnProbability } from "./role-risk.js";
import { isReturningWithHistory } from "./returning-teammate.js";

export type RiseCauseKind = "teammate_out" | "return_ramp" | "role" | "unexplained";

export interface RiseCause {
  kind: RiseCauseKind;
  line: string;
  /** 0–1 weight for projection emphasis */
  weight: number;
}

function absentsOnTeam(teamId: string, injuries: InjuryEntry[]): InjuryEntry[] {
  return injuries.filter((i) => i.teamId === teamId && isOutOrDoubtful(i.status));
}

export function beneficiaryMinutesCause(input: {
  beneficiaryId: string;
  beneficiaryName: string;
  teamId: string;
  injuries: InjuryEntry[];
  logs: PlayerGameLog[];
}): RiseCause | undefined {
  const sorted = logsForModelRates(input.logs);
  if (sorted.length < 5) return undefined;
  const l5 = sorted.slice(0, 5).reduce((s, g) => s + g.minutes, 0) / 5;
  const season = sorted.reduce((s, g) => s + g.minutes, 0) / sorted.length;
  if (l5 < season + 3) return undefined;

  const outs = absentsOnTeam(input.teamId, input.injuries).filter(
    (i) => i.playerId !== input.beneficiaryId
  );
  const activeOuts = outs.filter(
    (i) =>
      isOutOrDoubtful(i.status) &&
      i.status !== "Probable" &&
      i.status !== "Available"
  );
  if (activeOuts.length) {
    const names = activeOuts
      .slice(0, 4)
      .map((i) => {
        const since = i.firstObservedAt?.slice(0, 10) ?? "recent";
        return `${playerLastName(i.playerName)} out since ${since}`;
      })
      .join(", ");
    return {
      kind: "teammate_out",
      line: `Playing more: ${Math.round(l5)} min last 5 (${Math.round(season)} season) — ${names}`,
      weight: 1,
    };
  }

  const inj = input.injuries.find((i) => i.playerId === input.beneficiaryId);
  const returner = inj
    ? isReturningWithHistory(
        {
          id: input.beneficiaryId,
          name: input.beneficiaryName,
          teamId: input.teamId,
          teamName: inj.teamName,
          position: "G",
          headshotUrl: "",
          seasonAvgMinutes: season,
          gameLogs: input.logs,
        },
        input.injuries
      ).active
    : false;
  if (returner) {
    return {
      kind: "return_ramp",
      line: `Playing more: ${Math.round(l5)} min last 5 (${Math.round(season)} season) — return ramp`,
      weight: 0.9,
    };
  }

  const share = sharePlayedLast5(sorted);
  if (share >= 0.8 && season >= 20) {
    return {
      kind: "role",
      line: `Playing more: ${Math.round(l5)} min last 5 (${Math.round(season)} season) — role/minutes trend`,
      weight: 0.85,
    };
  }

  return {
    kind: "unexplained",
    line: `Playing more: ${Math.round(l5)} min last 5 (${Math.round(season)} season) — unexplained rise`,
    weight: 0.6,
  };
}

/** When the absent player is Probable/Available again, beneficiaries lose the minutes boost. */
export function causeEndsRiskLine(input: {
  injured: InjuryEntry;
  beneficiaryName: string;
  beneficiaryLogs: PlayerGameLog[];
  injuries: InjuryEntry[];
}): string | undefined {
  const row =
    input.injuries.find((i) => i.playerId === input.injured.playerId) ?? input.injured;
  if (isOutOrDoubtful(row.status)) return undefined;
  if (row.status !== "Probable" && row.status !== "Available") return undefined;
  const sorted = logsForModelRates(input.beneficiaryLogs);
  const season =
    sorted.reduce((s, g) => s + g.minutes, 0) / Math.max(1, sorted.length);
  const last = playerLastName(row.playerName);
  const benLast = playerLastName(input.beneficiaryName);
  return `${last} returns → ${benLast} back to ~${Math.round(season)} min`;
}

export function teammateOutNamesForBeneficiary(
  injured: InjuryEntry,
  beneficiaryId: string,
  injuries: InjuryEntry[]
): string[] {
  return absentsOnTeam(injured.teamId, injuries)
    .filter((i) => i.playerId !== beneficiaryId && i.playerId !== injured.playerId)
    .map((i) => playerLastName(i.playerName));
}