import type { PlayerGameLog } from "./types.js";
import { coalescePts } from "./types.js";
import { logsForModelRates } from "./baseline.js";

export type MinutesRampEvidence = {
  minutes: number[];
  dates: string[];
  tripleDoubleDate?: string;
  reasonLine: string;
};

/** R6 returning-player minutes ramp for scout / leg reasons. */
export function minutesRampEvidence(logs: PlayerGameLog[]): MinutesRampEvidence | null {
  const recent = logsForModelRates(logs)
    .slice(0, 3)
    .filter((g) => g.minutes >= 1);
  if (recent.length < 2) return null;
  const chronological = [...recent].reverse();
  const minutes = chronological.map((g) => Math.round(g.minutes));
  const dates = chronological.map((g) => g.date);
  const tripleDouble = chronological.find(
    (g) => coalescePts(g.pts) >= 10 && g.reb >= 10 && g.ast >= 10
  );
  const ramp = minutes.join(" → ");
  let reasonLine = `minutes ${ramp} last ${minutes.length}`;
  if (tripleDouble) {
    reasonLine += `; triple-double on ${tripleDouble.date}`;
  }
  return {
    minutes,
    dates,
    tripleDoubleDate: tripleDouble?.date,
    reasonLine,
  };
}