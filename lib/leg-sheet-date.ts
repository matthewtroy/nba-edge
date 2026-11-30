/** Game-log date (YYYY-MM-DD) → dd/mm in Australia/Sydney. */
export function formatSydneyDdMmFromYmd(ymd: string): string {
  const parts = ymd.trim().split("-").map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return "";
  const [y, m, d] = parts;
  const utcNoon = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  const partsAu = new Intl.DateTimeFormat("en-AU", {
    timeZone: "Australia/Sydney",
    day: "2-digit",
    month: "2-digit",
  }).formatToParts(utcNoon);
  const day = partsAu.find((p) => p.type === "day")?.value ?? "";
  const month = partsAu.find((p) => p.type === "month")?.value ?? "";
  if (!day || !month) return "";
  return `${day}/${month}`;
}