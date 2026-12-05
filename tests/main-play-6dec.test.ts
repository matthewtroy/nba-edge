import { describe, expect, it } from "vitest";
import { detectEngineAbsenceSituations } from "../lib/absence-angle-engine";
import { rankNewsBeneficiaries } from "../lib/absence-angle-engine";
import { applyPlaybookToPicks } from "../lib/playbook/apply";
import { likelyAbsences } from "../lib/likely-absences";
import { finalsFromNbaScoreboard } from "../lib/lineup-refresh";
import { observeLiveFinals, isScoutWindowOpen } from "../lib/scout-window";
import type { InjuryEntry, PickLeg, PlayerGameLog, SlateGame } from "../lib/types";

function game(id: string, date: string, minutes: number, pts: number, teamId: string): PlayerGameLog {
  return {
    gameId: id,
    date,
    minutes,
    pts,
    reb: 5,
    ast: 4,
    threes: 1,
    fga: Math.max(8, Math.round(pts * 0.9)),
    fg3a: 4,
    fta: 4,
    teamId,
    started: true,
  };
}

const DATES = ["2026-11-20", "2026-11-22", "2026-11-24", "2026-11-26", "2026-11-28", "2026-11-30"];
const IDS = ["g1", "g2", "g3", "g4", "g5", "g6"];

describe("6 Dec main play angles", () => {
  it("tags Camara pts 15+ with Lillard's R angle", () => {
    const lillard = IDS.slice(0, 3).map((id, i) => game(id, DATES[i]!, 34, 24, "22"));
    const camara = IDS.map((id, i) => game(id, DATES[i]!, 32, i < 3 ? 12 : 22, "22"));
    const logs = new Map<string, PlayerGameLog[]>([
      ["lillard", lillard],
      ["camara", camara],
    ]);
    const leg: PickLeg = {
      id: "camara-pts-15",
      playerId: "camara",
      playerName: "Toumani Camara",
      gameId: "401909460",
      team: "Portland Trail Blazers",
      opponent: "Memphis Grizzlies",
      market: "pts",
      line: 15,
      probability: 0.58,
      fairPrice: 1.7,
      takeAt: 1.8,
      headshotUrl: "",
      starter: true,
      starterEligible: true,
      projectedMinutes: 32,
      tags: ["Projected starter"],
      reasons: [{ type: "min", text: "Playing more: 32 min last 5 (28 season)" }],
      bookiePrices: { Sportsbet: 1.85 },
      bestBookie: "Sportsbet",
      bestPrice: 1.85,
    };
    const injury: InjuryEntry = {
      playerId: "lillard",
      playerName: "Damian Lillard",
      teamId: "22",
      teamName: "Portland Trail Blazers",
      gameId: "401909460",
      status: "Out",
      source: "NBA Official",
    };
    const slate: SlateGame[] = [
      {
        id: "401909460",
        awayTeam: "Memphis Grizzlies",
        homeTeam: "Portland Trail Blazers",
        homeTeamId: "22",
        awayTeamId: "29",
        startTime: "2026-12-06T02:00:00Z",
        startTimeSydney: "1:00pm",
        homeB2B: false,
        awayB2B: false,
        status: "scheduled",
      },
    ];
    const found = detectEngineAbsenceSituations({
      injuries: [injury],
      picks: [leg],
      logsByPlayer: logs,
      slate,
    });
    expect(
      found.some(
        (row) =>
          row.beneficiaryPlayerIds.includes("camara") &&
          row.causePlayerIds.includes("lillard") &&
          row.markets?.includes("pts")
      )
    ).toBe(true);
    applyPlaybookToPicks({
      picks: [leg],
      injuries: [injury],
      logsByPlayer: logs,
      slate,
    });
    expect(leg.tags.some((tag) => /^playbook:R[1-4]$/.test(tag))).toBe(true);
    expect(leg.reasons[0]?.text ?? "").toMatch(/Lillard/);
  });

  it("lists priced beneficiaries when Holiday is questionable", () => {
    const holiday = IDS.slice(0, 3).map((id, i) => game(id, DATES[i]!, 34, 18, "2"));
    const white = IDS.map((id, i) => game(id, DATES[i]!, 30, i < 3 ? 10 : 20, "2"));
    const brown = IDS.map((id, i) => game(id, DATES[i]!, 32, i < 3 ? 16 : 26, "2"));
    const logs = new Map<string, PlayerGameLog[]>([
      ["holiday", holiday],
      ["white", white],
      ["brown", brown],
    ]);
    const slate: SlateGame[] = [
      {
        id: "bos",
        awayTeam: "Boston Celtics",
        homeTeam: "Detroit Pistons",
        homeTeamId: "8",
        awayTeamId: "2",
        startTime: "2026-12-06T00:00:00Z",
        startTimeSydney: "11:00am",
        homeB2B: false,
        awayB2B: false,
        status: "scheduled",
      },
    ];
    const picks: PickLeg[] = [
      {
        id: "white-pts",
        playerId: "white",
        playerName: "Derrick White",
        gameId: "bos",
        team: "Boston Celtics",
        opponent: "Detroit Pistons",
        market: "pts",
        line: 15,
        probability: 0.55,
        fairPrice: 1.82,
        takeAt: 1.9,
        headshotUrl: "",
        tags: [],
        reasons: [],
        bookiePrices: { Sportsbet: 1.95 },
        bestBookie: "Sportsbet",
        bestPrice: 1.95,
      },
      {
        id: "brown-pts",
        playerId: "brown",
        playerName: "Jaylen Brown",
        gameId: "bos",
        team: "Boston Celtics",
        opponent: "Detroit Pistons",
        market: "pts",
        line: 20,
        probability: 0.52,
        fairPrice: 1.7,
        takeAt: 1.8,
        headshotUrl: "",
        tags: [],
        reasons: [],
        bookiePrices: { Sportsbet: 1.88 },
        bestBookie: "Sportsbet",
        bestPrice: 1.88,
      },
    ];
    const teammates = [
      { playerId: "white", playerName: "Derrick White", logs: white, projectedMinutes: 30, projectedStarter: true },
      { playerId: "brown", playerName: "Jaylen Brown", logs: brown, projectedMinutes: 32, projectedStarter: true },
      { playerId: "holiday", playerName: "Jrue Holiday", logs: holiday, projectedMinutes: 32, projectedStarter: true },
    ];
    const rows = likelyAbsences({
      slate,
      injuries: [
        {
          playerId: "holiday",
          playerName: "Jrue Holiday",
          teamId: "2",
          teamName: "Boston Celtics",
          gameId: "bos",
          status: "Questionable",
          source: "NBA Official",
        },
      ],
      players: [
        {
          playerId: "holiday",
          playerName: "Jrue Holiday",
          teamId: "2",
          teamName: "Boston Celtics",
          logs: holiday,
          star: true,
        },
      ],
      picks,
      beneficiariesFor: () =>
        rankNewsBeneficiaries({
          absentId: "holiday",
          absentName: "Jrue Holiday",
          teammates,
          logsByPlayer: logs,
          statMatchedOnly: true,
        }),
    });
    const holidayRow = rows.find((row) => row.playerName === "Jrue Holiday");
    expect(holidayRow?.beneficiaries.length).toBeGreaterThanOrEqual(2);
    expect(holidayRow?.beneficiaries.length).toBeLessThanOrEqual(3);
    for (const ben of holidayRow?.beneficiaries ?? []) {
      expect(ben.price).toBeGreaterThan(1);
      expect(ben.fair).toBeGreaterThan(1);
      expect(ben.evidence).toMatch(/Holiday/);
    }
  });

  it("opens after an NBA.com final, not while the stored status is live", () => {
    const prior: SlateGame[] = [
      {
        id: "dal",
        awayTeam: "San Antonio Spurs",
        homeTeam: "Dallas Mavericks",
        homeTeamId: "6",
        awayTeamId: "24",
        startTime: "2026-12-05T02:30:00.000Z",
        startTimeSydney: "1:30pm",
        homeB2B: false,
        awayB2B: false,
        status: "scheduled",
      },
    ];
    const fallback = new Date("2026-12-05T05:33:00.000Z");
    expect(isScoutWindowOpen(fallback, prior)).toBe(false);
    const finals = finalsFromNbaScoreboard({
      scoreboard: {
        games: [
          {
            gameId: "dal",
            gameStatus: 3,
            gameStatusText: "Final",
            homeTeam: { teamId: 1610612742 },
            awayTeam: { teamId: 1610612759 },
          },
        ],
      },
    });
    const seen = new Date("2026-12-05T04:45:00.000Z");
    const stamped = observeLiveFinals(prior, finals, seen);
    expect(isScoutWindowOpen(seen, stamped)).toBe(true);
  });
});
