import type { InjuryEntry, PickLeg, PlayerGameLog } from "../types.js";
import { logsForModelRates } from "../baseline.js";
import { teammateReturnProbability } from "../role-risk.js";

export function establishedAbsenceReasonSuffix(
  leg: PickLeg,
  injuries: InjuryEntry[],
  absentName: string,
  absentLogs: PlayerGameLog[],
  benLogs: PlayerGameLog[]
): string {
  const parts: string[] = ["Established absence"];
  const played = logsForModelRates(benLogs);
  if (played.length >= 6) {
    const recent = played.slice(0, 3);
    const before = played.slice(3, 6);
    const stat =
      leg.market === "reb" ? "reb" : leg.market === "ast" ? "ast" : leg.market === "3pm" ? "threes" : "pts";
    const rate = (rows: PlayerGameLog[]) =>
      rows.reduce((s, g) => s + (g[stat as keyof PlayerGameLog] as number), 0) /
      Math.max(1, rows.reduce((s, g) => s + g.minutes, 0));
    const d = rate(recent) - rate(before);
    if (d > 0.015) parts.push(`${stat} up since ${absentName.split(" ").pop()} out`);
    else if (d < -0.01) parts.push(`check line — ${stat} dipped vs early absence`);
  }
  const open = leg.openPrice ?? leg.bestPrice;
  if (open != null && leg.bestPrice != null && Math.abs(open - leg.bestPrice) >= 0.08) {
    parts.push(
      leg.bestPrice > open ? "price steamed vs open" : "price drifted vs open — priced in?"
    );
  }
  const returning = injuries.filter(
    (i) =>
      i.status === "Questionable" ||
      (i.status === "Probable" && teammateReturnProbability(i.status) != null)
  );
  if (returning.length) {
    const names = returning
      .map((i) => i.playerName.split(" ").pop())
      .filter(Boolean)
      .slice(0, 2);
    if (names.length) parts.push(`watch ${names.join("/")} return — workload may share`);
  }
  if (absentLogs.length && logsForModelRates(absentLogs).length === 0) {
    parts.push("absent all season — line move vs pre-absence matters");
  }
  return parts.join(" · ");
}