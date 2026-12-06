/**
 * Single absence-headline template for pipeline + UI.
 * "Mykhailiuk out → Peterson 22.8 pts in 5 games without him (vs 14.9 avg), 36 min"
 */

export function formatAbsenceHeadlineParts(input: {
  absentLast: string;
  beneficiaryLast: string;
  avg: number;
  label: string;
  mins: number;
  season: number;
  games: number;
}): string {
  const games =
    input.games === 1 ? "1 game" : `${input.games} games`;
  return `${input.absentLast} out → ${input.beneficiaryLast} ${input.avg.toFixed(1)} ${input.label} in ${games} without him (vs ${input.season.toFixed(1)} avg), ${input.mins.toFixed(0)} min`;
}

/** Rewrite legacy absence headlines onto the single template (published JSON + display). */
export function canonicalizeAbsenceHeadline(text: string): string {
  const t = text.trim();
  const withAvg = t.match(
    /^With (.+?) out,\s+(.+?) averages ([\d.]+) (pts|reb|ast|3pm) and (\d+) min over (\d+ games?) \(season ([\d.]+)\)/i
  );
  if (withAvg) {
    return `${withAvg[1]} out → ${withAvg[2]} ${withAvg[3]} ${withAvg[4]} in ${withAvg[6]} without him (vs ${withAvg[7]} avg), ${withAvg[5]} min`;
  }
  const colon = t.match(
    /^(.+?) out:\s+(.+?) ([\d.]+) (pts|reb|ast|3pm),\s+(\d+) min in (\d+ games?) without him \(season ([\d.]+)\)/i
  );
  if (colon) {
    return `${colon[1]} out → ${colon[2]} ${colon[3]} ${colon[4]} in ${colon[6]} without him (vs ${colon[7]} avg), ${colon[5]} min`;
  }
  return t;
}
