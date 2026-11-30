import { injuryReportUrlCandidates } from "../scripts/fetch/nba-pdf.js";

const ET = "America/New_York";

function etYmdFromParts(d: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: ET,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
}

/** Every NBA injury PDF slot for one US Eastern calendar day (15- or 30-min step). */
export function listEtDayInjurySlots(etYmd: string): { ymd: string; hour: number; minute: number }[] {
  const use15 = etYmd >= "2025-12-22";
  const step = use15 ? 15 : 30;
  const slots: { ymd: string; hour: number; minute: number }[] = [];
  for (let m = 0; m < 24 * 60; m += step) {
    if (!use15 && m % 60 === 30) continue;
    slots.push({ ymd: etYmd, hour: Math.floor(m / 60), minute: m % 60 });
  }
  return slots;
}

export function urlsForInjurySlot(slot: {
  ymd: string;
  hour: number;
  minute: number;
}): string[] {
  return injuryReportUrlCandidates(slot.ymd, slot.hour, slot.minute);
}

export function injuryReportSlotsForEtDates(etYmds: string[]): { ymd: string; hour: number; minute: number }[] {
  const seen = new Set<string>();
  const out: { ymd: string; hour: number; minute: number }[] = [];
  for (const ymd of etYmds) {
    for (const slot of listEtDayInjurySlots(ymd)) {
      const key = `${slot.ymd}|${slot.hour}|${slot.minute}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(slot);
    }
  }
  return out;
}

export function priorEtYmd(etYmd: string): string {
  const [y, m, d] = etYmd.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  dt.setUTCDate(dt.getUTCDate() - 1);
  return etYmdFromParts(dt);
}