export const OFFICIAL_CARD_TYPES = [
  "mainPlay",
  "doubleUp",
  "booster",
  "boostSgm",
  "crossGameSgm",
  "longshot",
  "q1Multi",
] as const;

export type OfficialCardType = (typeof OFFICIAL_CARD_TYPES)[number];