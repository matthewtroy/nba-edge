import type { InjuryEntry, PickLeg } from "./types.js";
import type { ContingentPlay } from "./contingent-if-sits.js";
import {
  formatContingentBeneficiaryLift,
  formatContingentPlayLine,
} from "./contingent-if-sits.js";
import { notifyStatusRank } from "./notify-triggers.js";

const SYDNEY = "Australia/Sydney";

export function formatInjuryReportSydneyLabel(iso: string | undefined, now: Date): string {
  const src = iso && Number.isFinite(Date.parse(iso)) ? iso : now.toISOString();
  const d = new Date(src);
  const hm = new Intl.DateTimeFormat("en-AU", {
    timeZone: SYDNEY,
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  })
    .format(d)
    .toLowerCase()
    .replace(/\s/g, "");
  return `${hm} report`;
}

export type FastInjuryChange = {
  injury: InjuryEntry;
  previousStatus?: string;
};

export function injuryChangeIsAlertWorthy(prev: string | undefined, next: string): boolean {
  if (notifyStatusRank(next) < 2) return false;
  if (!prev || prev === "Available") return true;
  return notifyStatusRank(next) > notifyStatusRank(prev);
}

/** Cleared from official report (e.g. Q → Available) — upgrade, not a downgrade push. */
export function injuryChangeIsUpgrade(prev: string | undefined, next: string): boolean {
  if (next !== "Available" && next !== "Probable") return false;
  if (!prev || prev === "Available") return false;
  return notifyStatusRank(prev) >= 2;
}

export function officialCardLegHit(
  cardLegs: PickLeg[],
  injury: InjuryEntry,
  current: InjuryEntry[]
): boolean {
  const cur = current.find((i) => i.playerId === injury.playerId);
  if (!cur) return false;
  if (cardLegs.some((l) => l.playerId === injury.playerId)) return true;
  const last = injury.playerName.split(" ").pop()!.toLowerCase();
  return cardLegs.some((leg) =>
    (leg.reasons ?? []).some((r) => (r.text ?? "").toLowerCase().includes(last))
  );
}

export function formatFastInjuryAlertBody(input: {
  change: FastInjuryChange;
  now: Date;
  contingent: ContingentPlay[];
  cardAffected: boolean;
}): string {
  const { change, now, contingent, cardAffected } = input;
  const name = change.injury.playerName.split(" ").pop() ?? change.injury.playerName;
  const reportLabel = formatInjuryReportSydneyLabel(
    change.injury.reportTime ?? change.injury.updatedAt,
    now
  );
  const lifts = formatContingentBeneficiaryLift(change.injury);
  const ben =
    lifts.length > 0
      ? ` Beneficiaries: ${lifts.join(", ")}`
      : "";
  const priceAt = new Intl.DateTimeFormat("en-AU", {
    timeZone: SYDNEY,
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  })
    .format(now)
    .toLowerCase()
    .replace(/\s/g, "");
  const contingentBit =
    contingent.length > 0
      ? ` Contingent plays: ${contingent
          .map((p) => formatContingentPlayLine(p, priceAt))
          .join("; ")}`
      : "";
  const cardBit = cardAffected ? " Card affected." : "";
  return `${name} → ${change.injury.status.toUpperCase()} (${reportLabel}).${ben}${contingentBit}${cardBit}`;
}