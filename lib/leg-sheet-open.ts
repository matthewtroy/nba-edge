import type { PickLeg } from "./types.js";

/** Context when opening the leg sheet (e.g. multi card bookie). */
export type LegSheetOpenContext = {
  quoteBookie?: string;
  catalog?: PickLeg[];
};

export type LegTapHandler = (leg: PickLeg, ctx?: LegSheetOpenContext) => void;