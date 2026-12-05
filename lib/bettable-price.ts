import { bookieShortDisplayName } from "./bookie-display.js";

/** Sydney clock time as shown on a price, e.g. 5:03pm. */
export function formatPullTime(iso: string | undefined): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const formatted = new Intl.DateTimeFormat("en-AU", {
    timeZone: "Australia/Sydney",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(date);
  return formatted.replace(/\s+/g, "").toLowerCase();
}

/** "Sportsbet $7.50 · 5:03pm" */
export function formatBettablePrice(bookie: string, price: number, pulledAt?: string): string {
  const time = formatPullTime(pulledAt);
  const base = `${bookieShortDisplayName(bookie)} $${price.toFixed(2)}`;
  return time ? `${base} · ${time}` : base;
}
