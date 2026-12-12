/**
 * Single absence-headline template for pipeline + UI.
 * "Mykhailiuk out → Peterson 22.8 pts in 5 games without him (vs 14.9 avg), 36 min"
 * Combined: "Kuzma/Turner/Jakucionis out → Dieng 8.4 pts in 7 games without them (vs 3.8 avg), 20 min"
 */

export function formatAbsenceHeadlineParts(input: {
  absentLast: string;
  beneficiaryLast: string;
  avg: number;
  label: string;
  mins: number;
  season: number;
  games: number;
  /** Plural pronoun when several absentees share the sample. */
  pluralAbsent?: boolean;
}): string {
  const games =
    input.games === 1 ? "1 game" : `${input.games} games`;
  const pronoun = input.pluralAbsent ? "them" : "him";
  return `${input.absentLast} out → ${input.beneficiaryLast} ${input.avg.toFixed(1)} ${input.label} in ${games} without ${pronoun} (vs ${input.season.toFixed(1)} avg), ${input.mins.toFixed(0)} min`;
}

/** Role-change label when with-baseline is too thin for a % lift claim. */
export function formatAbsenceRoleChangeHeadline(input: {
  absentLast: string;
  beneficiaryLast: string;
}): string {
  return `${input.absentLast} out → ${input.beneficiaryLast} role change`;
}

/** Rewrite legacy absence headlines onto the single template (published JSON + display). */
export function canonicalizeAbsenceHeadline(text: string): string {
  const t = text.trim();
  if (/\brole change\b/i.test(t) && /\bout\s*→/i.test(t)) return t;
  const withAvg = t.match(
    /^With (.+?) out,\s+(.+?) averages ([\d.]+) (pts|reb|ast|3pm) and (\d+) min over (\d+ games?) \(season ([\d.]+)\)/i
  );
  if (withAvg) {
    return `${withAvg[1]} out → ${withAvg[2]} ${withAvg[3]} ${withAvg[4]} in ${withAvg[6]} without him (vs ${withAvg[7]} avg), ${withAvg[5]} min`;
  }
  const colon = t.match(
    /^(.+?) out:\s+(.+?) ([\d.]+) (pts|reb|ast|3pm),\s+(\d+) min in (\d+ games?) without (?:him|them) \(season ([\d.]+)\)/i
  );
  if (colon) {
    const pronoun = /without them/i.test(t) ? "them" : "him";
    return `${colon[1]} out → ${colon[2]} ${colon[3]} ${colon[4]} in ${colon[6]} without ${pronoun} (vs ${colon[7]} avg), ${colon[5]} min`;
  }
  return t;
}

/** Match quoted without-sample lift in canonical headlines (him or them). */
export const ABSENCE_HEADLINE_LIFT_RE =
  /(\d+\.\d+)\s+(pts|reb|ast|3pm)\s+in\s+(\d+)\s+games?\s+without (?:him|them)\s+\(vs\s+(\d+\.\d+)\s+avg\)/i;
