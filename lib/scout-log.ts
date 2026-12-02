/** Single scout tick line formats (one per PIPELINE_SCOUT run). */

export function scoutLogPropsProbe(credits: number, posted: boolean): string {
  return `scout: props probe · ${credits} credits · posted ${posted ? "yes" : "no"}`;
}

export function scoutLogFullPull(slot: string, credits: number, pricedLegs: number): string {
  return `scout: full pull ${slot} · ${credits} credits · ${pricedLegs} priced legs`;
}

export function scoutLogSkip(reason: string): string {
  return `scout: skip — ${reason}`;
}