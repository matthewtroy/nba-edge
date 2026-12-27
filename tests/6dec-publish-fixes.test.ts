import { describe, expect, it } from "vitest";
import { attachInjuriesToSlate } from "../lib/injury-slate-merge";
import { standaloneInjuryBlocks } from "../lib/injuries-standalone";
import { applyInjuryStatusLegTags } from "../lib/injury-leg-tags";
import { buildRosterIndex } from "../lib/injury-match";
import {
  picksFolderUntilNextPublish,
  shouldShowSlateBuildingScreen,
} from "../lib/slate-building-mode";
import { viewerUsesOfficialCard } from "../lib/slate-viewer-official";
import { isSgmMainLine } from "../lib/main-play-eligibility";
import { gameSgmBlocks } from "../lib/games-sgm";
import { publishReadsCacheOnly } from "../lib/publish-odds-source";
import type { DataIndexFile } from "../lib/data-index";
import type { InjuryEntry, PickLeg, SlateGame } from "../lib/types";

const slate: SlateGame[] = [
  {
    id: "bos",
    startTime: "2026-12-06T00:30:00.000Z",
    startTimeSydney: "11:30 am",
    homeTeam: "Detroit Pistons",
    awayTeam: "Boston Celtics",
    homeTeamId: "8",
    awayTeamId: "2",
    homeB2B: false,
    awayB2B: false,
    status: "scheduled",
  },
  {
    id: "phi",
    startTime: "2026-12-05T00:00:00.000Z",
    startTimeSydney: "11:00 am",
    homeTeam: "Atlanta Hawks",
    awayTeam: "Philadelphia 76ers",
    homeTeamId: "1",
    awayTeamId: "20",
    homeB2B: false,
    awayB2B: false,
    status: "scheduled",
  },
  {
    id: "orl",
    startTime: "2026-12-05T02:00:00.000Z",
    startTimeSydney: "1:00 pm",
    homeTeam: "Orlando Magic",
    awayTeam: "Chicago Bulls",
    homeTeamId: "19",
    awayTeamId: "4",
    homeB2B: false,
    awayB2B: false,
    status: "scheduled",
  },
];

function injury(partial: Partial<InjuryEntry> & Pick<InjuryEntry, "playerId" | "playerName" | "teamName">): InjuryEntry {
  return {
    teamId: "",
    gameId: "",
    status: "Questionable",
    source: "NBA Official",
    updatedAt: "2026-12-05T06:15:00.000Z",
    ...partial,
  };
}

const leg = (id: string, name: string): PickLeg =>
  ({
    id,
    gameId: "bos",
    playerId: id,
    playerName: name,
    market: "pts",
    line: 20,
    takeAt: 1.7,
    fairPrice: 1.8,
    probability: 0.55,
    starterEligible: true,
    tags: ["Playbook: R1"],
    headshotUrl: "",
    team: "Boston Celtics",
    opponent: "Detroit Pistons",
    reasons: [{ type: "form", text: "7/10 at this line" }],
    bookiePrices: { Sportsbet: 1.85 },
    bestBookie: "Sportsbet",
    bestPrice: 1.85,
  }) as PickLeg;

describe("6 Dec publish fixes", () => {
  it("keeps a Boston row, plus Embiid and Vucevic, through merge and the injury list", () => {
    const rows = [
      injury({
        playerId: "4065648",
        playerName: "Jayson Tatum",
        teamName: "Boston Celtics",
        teamId: "1610612738",
      }),
      injury({
        playerId: "3059318",
        playerName: "Joel Embiid",
        teamName: "Philadelphia 76ers",
        teamId: "1610612755",
      }),
      injury({
        playerId: "6478",
        playerName: "Nikola Vucevic",
        teamName: "Orlando Magic",
        teamId: "1610612753",
      }),
    ];
    const kept = attachInjuriesToSlate(rows, slate);
    expect(kept.map((r) => r.playerName).sort()).toEqual([
      "Jayson Tatum",
      "Joel Embiid",
      "Nikola Vucevic",
    ]);
    const bos = kept.find((r) => r.playerName === "Jayson Tatum");
    expect(bos?.teamId).toBe("2");
    expect(bos?.gameId).toBe("bos");

    const blocks = standaloneInjuryBlocks({
      today: { slate, injuries: rows },
      now: new Date("2026-12-05T20:00:00.000Z"),
    });
    const names = blocks.flatMap((b) => b.injuries.map((r) => r.playerName));
    expect(names).toEqual(expect.arrayContaining(["Jayson Tatum", "Joel Embiid", "Nikola Vucevic"]));
    expect(blocks.some((b) => b.teamName === "Boston Celtics")).toBe(true);

    const picks = [
      leg("4065648", "Jayson Tatum"),
      leg("3059318", "Joel Embiid"),
      leg("6478", "Nikola Vucevic"),
    ];
    const roster = buildRosterIndex([
      {
        teamId: "2",
        athletes: [{ id: "4065648", name: "Jayson Tatum" }],
      },
      {
        teamId: "20",
        athletes: [{ id: "3059318", name: "Joel Embiid" }],
      },
      {
        teamId: "19",
        athletes: [{ id: "6478", name: "Nikola Vucevic" }],
      },
    ]);
    applyInjuryStatusLegTags(picks, kept, roster);
    for (const pick of picks) {
      expect(pick.questionable).toBe(true);
      expect(pick.tags).toContain("Check news");
    }
  });

  it("shows the published card on the Picks tab through game day until the next official publish", () => {
    const now = new Date("2026-12-06T02:00:00.000Z");
    const index: DataIndexFile = {
      updatedAt: now.toISOString(),
      todayDate: "2026-12-06",
      tomorrowDate: null,
      defaultDate: "2026-12-07",
      nextPublishAt: "2026-12-06T08:00:00.000Z",
      dates: [
        {
          date: "2026-12-06",
          status: "locked_at_tip",
          statusLabel: "Locked at tip",
          gameCount: 2,
          legCount: 40,
          multiCount: 2,
          lastUpdated: now.toISOString(),
          firstTipIso: "2026-12-06T00:30:00.000Z",
        },
      ],
    };
    expect(picksFolderUntilNextPublish(index, now)).toBe("2026-12-06");
    const officialCard = {
      lockedAt: "2026-12-05T08:00:00.000Z",
      publishedAt: "2026-12-05T08:00:00.000Z",
      slateDate: "2026-12-06",
      bookie: "Ladbrokes",
      multis: [
        {
          type: "mainPlay" as const,
          label: "Main Play",
          legs: ["a"],
          combinedProbability: 0.2,
          combinedFairPrice: 5,
          combinedTakeAt: 6,
          summary: "1 leg",
        },
      ],
      notBuilt: [],
      whatChanged: [],
      injuries: [],
      legSnapshots: { a: {} as never },
    };
    expect(
      shouldShowSlateBuildingScreen({
        index,
        slateDate: "2026-12-06",
        todayDate: "2026-12-06",
        slateEmpty: false,
        officialCard,
        officialInUse: true,
      })
    ).toBe(false);
    expect(
      viewerUsesOfficialCard({
        index,
        officialCard,
        slateDate: "2026-12-06",
      })
    ).toBe(true);
    expect(officialCard.multis.length).toBeGreaterThan(0);
  });

  it("qualifiesCrossBoostLeg (002e1ca): dd/td are main lines, not cross-boost sidebar legs", () => {
    expect(isSgmMainLine("dd", 1)).toBe(true);
    expect(isSgmMainLine("td", 1)).toBe(true);
    const game = slate[0]!;
    const picks = [
      leg("4065648", "Jayson Tatum"),
      {
        ...leg("dd", "Jayson Tatum"),
        id: "dd",
        playerId: "4065648",
        market: "dd" as const,
        line: 1,
        fairPrice: 1.9,
        probability: 0.5,
      },
      {
        ...leg("other", "Jaylen Brown"),
        id: "other",
        playerId: "3917376",
        playerName: "Jaylen Brown",
        market: "ast" as const,
        line: 5,
        fairPrice: 1.7,
      },
    ];
    const blocks = gameSgmBlocks([game], picks, [], new Map(picks.map((p) => [p.id, p])));
    expect(blocks[0]?.sgmLegs.some((l) => l.market === "dd")).toBe(false);
    expect(blocks[0]?.sgmLegs.some((l) => l.market === "pts")).toBe(true);
  });

  it("publish_now pulls odds; scheduled 7pm / missed-guard stay cache-only", () => {
    expect(
      publishReadsCacheOnly({ publishNow: true, scheduled950: false, missedPublishSafety: false })
    ).toBe(false);
    expect(
      publishReadsCacheOnly({ publishNow: true, forceOdds: true })
    ).toBe(false);
    expect(publishReadsCacheOnly({ scheduled950: true })).toBe(true);
    expect(publishReadsCacheOnly({ missedPublishSafety: true })).toBe(true);
    expect(publishReadsCacheOnly({})).toBe(false);
  });
});
