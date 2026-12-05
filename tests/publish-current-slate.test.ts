import { describe, expect, it } from "vitest";
import type { PickLeg, SlateGame } from "../lib/types";
import { slateOfficialPublishWindowOpen } from "../lib/publish-slate-target";
import { shouldPublishOfficialCard } from "../lib/official-card-time";

const sydneyDec6_0010 = new Date("2026-12-05T13:10:00.000Z");

function game(id: string, iso: string): SlateGame {
  return {
    id,
    startTime: iso,
    startTimeSydney: "",
    homeTeam: "Home",
    awayTeam: "Away",
    homeTeamId: "1",
    awayTeamId: "2",
    homeB2B: false,
    awayB2B: false,
    status: "scheduled",
  };
}

const slateDec6: SlateGame[] = [
  game("g6a", "2026-12-06T00:30:00.000Z"),
  game("g6b", "2026-12-06T09:00:00.000Z"),
];

const slateDec7: SlateGame[] = [game("g7", "2026-12-07T01:00:00.000Z")];

const leg: PickLeg = {
  id: "l1",
  gameId: "g6a",
  playerId: "p",
  playerName: "P",
  team: "Home",
  market: "pts",
  line: 20,
  takeAt: 1.7,
  fairPrice: 1.8,
  probability: 0.55,
  bestPrice: 1.85,
  tags: [],
} as PickLeg;

describe("publish current slate only", () => {
  it("00:10 Sydney 6 Dec allows Dec 6 slate, not Dec 7", () => {
    expect(slateOfficialPublishWindowOpen(slateDec6, sydneyDec6_0010)).toBe(true);
    expect(slateOfficialPublishWindowOpen(slateDec7, sydneyDec6_0010)).toBe(false);
  });

  it("shouldPublishOfficialCard blocks Dec 7 at 00:10 Sydney even in evening hour", () => {
    expect(
      shouldPublishOfficialCard(sydneyDec6_0010, [leg], null, "2026-12-07", {
        publishNow: true,
        slate: slateDec7,
      })
    ).toBe(false);
    expect(
      shouldPublishOfficialCard(sydneyDec6_0010, [leg], null, "2026-12-06", {
        publishNow: true,
        slate: slateDec6,
      })
    ).toBe(true);
  });

  it("PIPELINE_PUBLISH_DATE forces that slate pre-tip", () => {
    const prev = process.env.PIPELINE_PUBLISH_DATE;
    process.env.PIPELINE_PUBLISH_DATE = "2026-12-07";
    try {
      expect(slateOfficialPublishWindowOpen(slateDec7, sydneyDec6_0010)).toBe(true);
      expect(slateOfficialPublishWindowOpen(slateDec6, sydneyDec6_0010)).toBe(false);
    } finally {
      if (prev === undefined) delete process.env.PIPELINE_PUBLISH_DATE;
      else process.env.PIPELINE_PUBLISH_DATE = prev;
    }
  });
});