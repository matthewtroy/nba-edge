/** First slate included in the official record (non–Main-Play bets and singles). */
export const RECORD_START_SLATE = "2026-12-06";

export function slateOnOfficialRecord(slateDate: string): boolean {
  return slateDate >= RECORD_START_SLATE;
}