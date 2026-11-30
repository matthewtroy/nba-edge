import fs from "fs";
import path from "path";

/** Slates that have published picks (model can be rebuilt offline). */
export function slateDatesWithPicks(dataRoot: string, dates: string[]): string[] {
  return dates.filter((date) => fs.existsSync(path.join(dataRoot, date, "picks.json")));
}