export type MissedAngleEntry = {
  slateDate: string;
  playerId: string;
  playerName: string;
  gameId: string;
  angles: string[];
  note?: string;
  betOutcome?: { market: string; bookie: string; price: number; result: "won" | "lost" };
  forecastWouldFlag?: string[];
};

export type MissedAnglesFile = {
  updatedAt?: string;
  entries: MissedAngleEntry[];
};

export function missedAnglesForDate(
  file: MissedAnglesFile | null | undefined,
  slateDate: string
): MissedAngleEntry[] {
  if (!file?.entries?.length) return [];
  return file.entries.filter((e) => e.slateDate === slateDate);
}