/**
 * Blocks accidental official-card republish on injury-only pipeline ticks.
 */
export function blockInjuryDrivenRepublish(input: {
  republishCard: boolean;
  publishNow: boolean;
  scheduled950: boolean;
  settleOnly: boolean;
  scoutMode: boolean;
  forceRepublish: boolean;
}): boolean {
  if (!input.republishCard) return false;
  if (input.forceRepublish) return false;
  if (input.publishNow || input.scheduled950) return false;
  if (input.settleOnly || input.scoutMode) return false;
  return true;
}