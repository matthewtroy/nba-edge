import type { InjuryEntry, PickLeg, PlayerGameLog } from "./types.js";
import { logsForModelRates } from "./baseline.js";
import { consecutiveMissedFromPlayerLog } from "./playbook/new-absence.js";
import { isOutOrDoubtful } from "./injury-match.js";

export type WeakReasonVerdict = {
  weak: boolean;
  reason?: string;
};

function volumeUnchanged(logs: PlayerGameLog[], market: string): boolean {
  const played = logsForModelRates(logs).slice(0, 8);
  if (played.length < 4) return false;
  const mid = Math.floor(played.length / 2);
  const recent = played.slice(0, mid);
  const prior = played.slice(mid);
  const stat = market === "3pm" ? "threes" : market === "pts" ? "pts" : market;
  const avg = (arr: PlayerGameLog[]) =>
    arr.reduce((s, g) => s + (g[stat as keyof PlayerGameLog] as number) / Math.max(g.minutes, 1), 0) /
    arr.length;
  const a = avg(recent);
  const b = avg(prior);
  return Math.abs(a - b) < 0.02;
}

/** Drop reasons when absence is old and beneficiary volume already flat (e.g. Wilson → Hield). */
export function weakAbsenceReasonForLeg(
  leg: PickLeg,
  injuries: InjuryEntry[],
  logsByPlayer: Map<string, PlayerGameLog[]>
): WeakReasonVerdict {
  const headline = leg.reasonLine ?? "";
  const benLogs = logsByPlayer.get(leg.playerId) ?? [];
  for (const inj of injuries) {
    if (!isOutOrDoubtful(inj.status)) continue;
    if (!headline.includes(inj.playerName)) continue;
    const absentLogs = logsByPlayer.get(inj.playerId) ?? [];
    const missed = consecutiveMissedFromPlayerLog(absentLogs);
    if (missed < 5 && volumeUnchanged(benLogs, leg.market)) {
      return {
        weak: true,
        reason: `${inj.playerName.split(" ").pop()} out since ${missed}+ games; ${leg.playerName.split(" ").pop()} volume unchanged`,
      };
    }
    if (missed >= 8 && volumeUnchanged(benLogs, leg.market)) {
      return {
        weak: true,
        reason: `Long ${inj.playerName.split(" ").pop()} absence; usage already priced`,
      };
    }
  }
  return { weak: false };
}