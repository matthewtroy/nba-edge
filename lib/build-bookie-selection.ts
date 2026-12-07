/** Compare Main Play (or other) builds at each AU bookie using its own rungs. */

export type BuildBookieCandidate = {
  bookie: string;
  legs: unknown[];
  rank: number;
  buildTotal: number;
};

/** Higher rank wins; on tie prefer stronger build total at that bookie. */
export function compareStrongestBuildBookie(
  a: BuildBookieCandidate,
  b: BuildBookieCandidate
): number {
  if (b.rank !== a.rank) return b.rank - a.rank;
  if (Math.abs(b.buildTotal - a.buildTotal) > 1e-9) return b.buildTotal - a.buildTotal;
  return a.bookie.localeCompare(b.bookie);
}

export function pickStrongestBuildBookie(
  candidates: BuildBookieCandidate[]
): BuildBookieCandidate | null {
  if (!candidates.length) return null;
  return [...candidates].sort(compareStrongestBuildBookie)[0] ?? null;
}