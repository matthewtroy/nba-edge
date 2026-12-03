import type { PickLeg } from "../types.js";
import type { PlaybookPlayId, PlaybookSituation } from "./types.js";

/** Official card: prefer R2/R7, then R3/R4, then R1/R6. */
export function playbookPlayPriority(play: PlaybookPlayId): number {
  switch (play) {
    case "R2":
    case "R7":
      return 50;
    case "R3":
    case "R4":
      return 40;
    case "R6":
      return 20;
    case "R1":
      return 10;
    default:
      return 0;
  }
}

function marketMatchesPlay(market: PickLeg["market"], play: PlaybookPlayId): boolean {
  switch (play) {
    case "R3":
      return market === "pts" || market === "3pm";
    case "R2":
      return market === "reb";
    case "R4":
      return market === "ast";
    case "R6":
      return (
        market === "dd" ||
        market === "td" ||
        market === "pts" ||
        market === "reb" ||
        market === "ast"
      );
    case "R1":
      return (
        market === "pts" ||
        market === "reb" ||
        market === "ast" ||
        market === "3pm"
      );
    case "R7":
      return market === "reb" || market === "pts";
    default:
      return false;
  }
}

export function matchingPlaysForPick(
  pick: PickLeg,
  situations: PlaybookSituation[]
): PlaybookPlayId[] {
  const out: PlaybookPlayId[] = [];
  for (const s of situations) {
    if (s.gameId && pick.gameId !== s.gameId) continue;
    if (pick.team !== s.team) continue;
    if (!s.beneficiaryPlayerIds.includes(pick.playerId)) continue;
    if (s.markets && !s.markets.includes(pick.market)) continue;
    if (!marketMatchesPlay(pick.market, s.play)) continue;
    if (
      s.play === "R7" &&
      !situations.some(
        (x) => x.play !== "R7" && x.beneficiaryPlayerIds.includes(pick.playerId)
      )
    ) {
      continue;
    }
    out.push(s.play);
  }
  return out;
}

export function bestPlayForPick(
  pick: PickLeg,
  situations: PlaybookSituation[]
): { play: PlaybookPlayId; situation?: PlaybookSituation } | null {
  const plays = matchingPlaysForPick(pick, situations);
  if (!plays.length) return null;
  const ranked = [...new Set(plays)].sort((a, b) => playbookPlayPriority(b) - playbookPlayPriority(a));
  const play = ranked[0]!;
  const situation = situations.find(
    (s) =>
      s.play === play &&
      s.beneficiaryPlayerIds.includes(pick.playerId) &&
      (!s.gameId || s.gameId === pick.gameId) &&
      s.team === pick.team &&
      (!s.markets || s.markets.includes(pick.market))
  );
  return { play, situation };
}