/** Stored legSnapshot / reasonsAtTip copy that must not show in the UI (regex fallback). */
export const PROJECTED_TEAM_SCORE_REASON =
  /projected\s+\d+\s*\([±+\-]?\d+\s+on avg\)/i;

export function isProjectedTeamScoreReason(text: string): boolean {
  return PROJECTED_TEAM_SCORE_REASON.test(text.trim());
}

const INTERNAL_REASON =
  /backtest weight|priced-in check|price vs fair at|bookie disagreement|% vs fair|playbook r\d|^\s*r[1-7]\b|\bestablished\b.*priced|role risk:/i;

/** Negative matchup copy belongs in leg-sheet Risks, not card Why rows. */
const NEGATIVE_CARD_REASON =
  /size vs|tough matchup|blowout risk|minutes risk|role risk:/i;

export function isInternalEngineReason(text: string): boolean {
  return INTERNAL_REASON.test(text.trim());
}

export function isNegativeCardReason(text: string): boolean {
  return NEGATIVE_CARD_REASON.test(text.trim());
}

export function filterRenderableReasonTexts(texts: string[]): string[] {
  return texts.filter(
    (t) =>
      !isProjectedTeamScoreReason(t) &&
      !isInternalEngineReason(t) &&
      !isNegativeCardReason(t)
  );
}