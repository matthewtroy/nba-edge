/** Odds API historical `date` param: ISO 8601 UTC without fractional seconds. */
export function formatHistoricalOddsDateParam(input: Date | string): string {
  const d = typeof input === "string" ? new Date(input) : input;
  if (Number.isNaN(d.getTime())) {
    throw new Error(`invalid historical date: ${String(input)}`);
  }
  return d.toISOString().replace(/\.\d{3}Z$/, "Z");
}