/** Stored legSnapshot / reasonsAtTip copy that must not show in the UI (regex fallback). */
export const PROJECTED_TEAM_SCORE_REASON =
  /projected\s+\d+\s*\([±+\-]?\d+\s+on avg\)/i;

export function isProjectedTeamScoreReason(text: string): boolean {
  return PROJECTED_TEAM_SCORE_REASON.test(text.trim());
}

export function filterRenderableReasonTexts(texts: string[]): string[] {
  return texts.filter((t) => !isProjectedTeamScoreReason(t));
}