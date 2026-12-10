import { describe, expect, it } from "vitest";
import { compareStrongestBuildBookie } from "../lib/build-bookie-selection";
import { mainPlayBuildBookieRank } from "../lib/main-play-build-rank";
import type { PickLeg } from "../lib/types";
import { PLAYBOOK_TAG_PREFIX } from "../lib/playbook/apply";

function angleLeg(market: PickLeg["market"]): PickLeg {
  return {
    id: `${market}-angle`,
    gameId: "g1",
    team: "A",
    opponent: "B",
    playerId: "p1",
    playerName: "Angle",
    headshotUrl: "",
    market,
    line: 10,
    probability: 0.5,
    fairPrice: 2,
    takeAt: 2.1,
    tags: [`${PLAYBOOK_TAG_PREFIX}R2`],
    reasons: [
      {
        type: "injury",
        text: "Star out → Angle 12.0 reb in 5 games without him (vs 8.0 avg)",
      },
    ],
    withoutSampleGames: 5,
    starter: true,
    starterEligible: true,
    projectedMinutes: 30,
  };
}

describe("mainPlayBuildBookieRank", () => {
  it("prefers more angle legs then rebound angles then combined price", () => {
    const three = [angleLeg("ast"), angleLeg("ast"), angleLeg("reb")];
    const two = [angleLeg("ast"), angleLeg("ast")];
    expect(mainPlayBuildBookieRank(three, 10, "Sportsbet")).toBeGreaterThan(
      mainPlayBuildBookieRank(two, 25, "Betr")
    );
    const rebHeavy = [angleLeg("reb"), angleLeg("ast"), angleLeg("ast")];
    const noReb = [angleLeg("ast"), angleLeg("ast"), angleLeg("pts")];
    expect(mainPlayBuildBookieRank(rebHeavy, 12, "Sportsbet")).toBeGreaterThan(
      mainPlayBuildBookieRank(noReb, 20, "Sportsbet")
    );
    expect(mainPlayBuildBookieRank(three, 15, "Sportsbet")).toBeGreaterThan(
      mainPlayBuildBookieRank(three, 12, "Sportsbet")
    );
    expect(mainPlayBuildBookieRank(three, 20, "Sportsbet")).toBeGreaterThan(
      mainPlayBuildBookieRank(three, 18, "Ladbrokes")
    );
  });

  it("compareStrongestBuildBookie keeps higher rank candidate", () => {
    const better = { bookie: "Sportsbet", legs: [], rank: 3_001_000, buildTotal: 12 };
    const worse = { bookie: "Betr", legs: [], rank: 3_000_000, buildTotal: 24 };
    expect(compareStrongestBuildBookie(worse, better)).toBeGreaterThan(0);
    expect(compareStrongestBuildBookie(better, worse)).toBeLessThan(0);
  });
});