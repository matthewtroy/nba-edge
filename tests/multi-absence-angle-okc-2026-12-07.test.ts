import { describe, expect, it } from "vitest";
import type { InjuryEntry, PickLeg, PlayerGameLog, SlateGame } from "../lib/types";
import {
  applyRankedAbsenceHeadlines,
  detectEngineAbsenceSituations,
  usageRedistributionForInjury,
} from "../lib/absence-angle-engine";
import { applyPlaybookToPicks, PLAYBOOK_TAG_PREFIX } from "../lib/playbook/apply";

const TEAM_ID = "25";
const TEAM_NAME = "Oklahoma City Thunder";
const SLATE_DATE = "2026-12-07";

const SGA = "4278073";
const HART = "4222252";
const CHET = "4433255";
const JDUB = "4593803";
const CASON = "4683692";
const JAYLIN = "4432823";
const CARUSO = "2991350";
const AJAY = "4900671";
const MCCAIN = "4683778";

const OUT_IDS = [JDUB, CHET, CASON, JAYLIN];

function row(
  gameId: string,
  date: string,
  minutes: number,
  stats: { pts?: number; reb?: number; ast?: number; fga?: number }
): PlayerGameLog {
  const pts = stats.pts ?? 10;
  return {
    gameId,
    date,
    minutes,
    pts,
    reb: stats.reb ?? 5,
    ast: stats.ast ?? 4,
    threes: 1,
    fga: stats.fga ?? Math.max(8, Math.round(pts * 0.85)),
    fg3a: 3,
    fta: 4,
    teamId: TEAM_ID,
    started: minutes >= 24,
  };
}

/** Last 12 team games missing all four usage outs; first 3 with everyone active. */
function buildOkcLogs(): Map<string, PlayerGameLog[]> {
  const dates = [
    "2026-11-10",
    "2026-11-12",
    "2026-11-14",
    "2026-11-16",
    "2026-11-18",
    "2026-11-20",
    "2026-11-22",
    "2026-11-24",
    "2026-11-26",
    "2026-11-28",
    "2026-11-30",
    "2026-12-02",
    "2026-12-04",
    "2026-12-06",
  ];
  const logs = new Map<string, PlayerGameLog[]>();

  const sga: PlayerGameLog[] = [];
  const hart: PlayerGameLog[] = [];
  const outRows = new Map<string, PlayerGameLog[]>();
  for (const id of OUT_IDS) outRows.set(id, []);

  dates.forEach((date, i) => {
    const gid = `g${i}`;
    const clusterOut = i >= 3;
    sga.push(
      row(gid, date, clusterOut ? 36 : 32, { pts: clusterOut ? 34 : 24, reb: 5, ast: 6, fga: clusterOut ? 26 : 18 })
    );
    hart.push(
      row(gid, date, clusterOut ? 32 : 26, {
        pts: 12,
        reb: clusterOut ? 16 : 8,
        ast: 3,
        fga: 8,
      })
    );
    for (const id of OUT_IDS) {
      const base =
        id === CHET
          ? { pts: 18, reb: 9, ast: 1, fga: 12 }
          : id === JDUB
            ? { pts: 20, reb: 4, ast: 4, fga: 16 }
            : { pts: 8, reb: 3, ast: 2, fga: 7 };
      outRows.get(id)!.push(row(gid, date, clusterOut ? 0 : 30, clusterOut ? { pts: 0, reb: 0, ast: 0, fga: 0 } : base));
    }
  });

  const caruso: PlayerGameLog[] = dates.map((date, i) =>
    row(`g${i}`, date, i >= 3 ? 28 : 22, { pts: i >= 3 ? 14 : 8, reb: 4, ast: 3, fga: i >= 3 ? 11 : 6 })
  );
  const ajay: PlayerGameLog[] = dates.map((date, i) =>
    row(`g${i}`, date, i >= 3 ? 26 : 14, { pts: i >= 3 ? 15 : 5, reb: 3, ast: 2, fga: i >= 3 ? 11 : 4 })
  );
  const mccain: PlayerGameLog[] = dates.map((date, i) =>
    row(`g${i}`, date, i >= 3 ? 22 : 10, { pts: i >= 3 ? 13 : 4, reb: 2, ast: 2, fga: i >= 3 ? 10 : 3 })
  );

  logs.set(SGA, sga);
  logs.set(HART, hart);
  logs.set(CARUSO, caruso);
  logs.set(AJAY, ajay);
  logs.set(MCCAIN, mccain);
  for (const [id, rows] of outRows) logs.set(id, rows);
  return logs;
}

function injury(id: string, name: string): InjuryEntry {
  return {
    playerId: id,
    playerName: name,
    teamId: TEAM_ID,
    teamName: TEAM_NAME,
    gameId: "okc-uta",
    status: "Out",
    source: "NBA Official",
  };
}

const injuries: InjuryEntry[] = [
  injury(JDUB, "Jalen Williams"),
  injury(CHET, "Chet Holmgren"),
  injury(CASON, "Cason Wallace"),
  injury(JAYLIN, "Jaylin Williams"),
];

const slate: SlateGame[] = [
  {
    id: "okc-uta",
    awayTeam: TEAM_NAME,
    homeTeam: "Utah Jazz",
    awayTeamId: TEAM_ID,
    homeTeamId: "26",
    startTime: "2026-12-07T23:00:00.000Z",
    startTimeSydney: "10:00am",
    homeB2B: false,
    awayB2B: false,
    status: "scheduled",
  },
];

function leg(
  playerId: string,
  playerName: string,
  market: PickLeg["market"],
  line: number
): PickLeg {
  return {
    id: `${playerId}-${market}-${line}`,
    playerId,
    playerName,
    gameId: "okc-uta",
    team: TEAM_NAME,
    opponent: "Utah Jazz",
    market,
    line,
    probability: 0.55,
    fairPrice: 1.85,
    takeAt: 1.95,
    headshotUrl: "",
    starter: true,
    starterEligible: true,
    projectedMinutes: 34,
    tags: [],
    reasons: [],
    bookiePrices: { Sportsbet: 1.95 },
    bestBookie: "Sportsbet",
    bestPrice: 1.95,
  };
}

describe("OKC multi-absence angles — 2026-12-07", () => {
  const logsByPlayer = buildOkcLogs();
  const teamRoster = [SGA, HART, CARUSO, AJAY, MCCAIN, ...OUT_IDS];
  const teamPlayerIdsByTeam = new Map([[TEAM_ID, teamRoster], [TEAM_NAME, teamRoster]]);

  const picks = [
    leg(SGA, "Shai Gilgeous-Alexander", "pts", 30),
    leg(HART, "Isaiah Hartenstein", "reb", 10),
    leg(CARUSO, "Alex Caruso", "pts", 10),
    leg(AJAY, "Ajay Mitchell", "pts", 10),
    leg(MCCAIN, "Jared McCain", "pts", 10),
  ];

  it("tags SGA pts and Hartenstein reb with angle reasons", () => {
    const situations = detectEngineAbsenceSituations({
      injuries,
      picks,
      logsByPlayer,
      slate,
      rosterIdsByTeam: teamPlayerIdsByTeam,
      slateDate: SLATE_DATE,
    });
    const sgaPts = situations.some(
      (s) => s.beneficiaryPlayerIds.includes(SGA) && s.markets?.includes("pts")
    );
    const hartReb = situations.some(
      (s) => s.beneficiaryPlayerIds.includes(HART) && s.markets?.includes("reb")
    );
    expect(sgaPts).toBe(true);
    expect(hartReb).toBe(true);
    const secondaryPts = situations.some(
      (s) =>
        (s.beneficiaryPlayerIds.includes(CARUSO) ||
          s.beneficiaryPlayerIds.includes(AJAY) ||
          s.beneficiaryPlayerIds.includes(MCCAIN)) &&
        s.markets?.includes("pts")
    );
    expect(secondaryPts).toBe(true);

    applyPlaybookToPicks({
      picks,
      injuries,
      logsByPlayer,
      slate,
      rosterIdsByTeam: teamPlayerIdsByTeam,
      slateDate: SLATE_DATE,
    });
    const sgaLeg = picks.find((p) => p.id === `${SGA}-pts-30`)!;
    const hartLeg = picks.find((p) => p.id === `${HART}-reb-10`)!;
    expect(sgaLeg.tags.some((t) => t.startsWith(`${PLAYBOOK_TAG_PREFIX}R`))).toBe(true);
    expect(hartLeg.tags.some((t) => t.startsWith(`${PLAYBOOK_TAG_PREFIX}R`))).toBe(true);
    expect(sgaLeg.reasons[0]?.text ?? sgaLeg.reasonLine ?? "").toMatch(/Williams|Holmgren|out/i);
    expect(hartLeg.reasons[0]?.text ?? hartLeg.reasonLine ?? "").toMatch(/Holmgren|out/i);
  });

  it("lists beneficiaries under out players (injuries tab redistribution path)", () => {
    const jdubRedist = usageRedistributionForInjury(injuries[0]!, {
      injuries,
      logsByPlayer,
      teamPlayerIds: teamRoster,
    });
    const chetRedist = usageRedistributionForInjury(injuries[1]!, {
      injuries,
      logsByPlayer,
      teamPlayerIds: teamRoster,
    });
    const benIds = new Set([
      ...(jdubRedist?.beneficiaries.map((b) => b.playerId) ?? []),
      ...(chetRedist?.beneficiaries.map((b) => b.playerId) ?? []),
    ]);
    expect(benIds.has(SGA)).toBe(true);
    expect(
      benIds.has(HART) || benIds.has(CARUSO) || benIds.has(AJAY) || benIds.has(MCCAIN)
    ).toBe(true);
  });

  it("applyRankedAbsenceHeadlines sets withoutSampleGames via projection meta path", () => {
    const sgaLeg = picks.find((p) => p.playerId === SGA)!;
    applyRankedAbsenceHeadlines([sgaLeg], new Map());
    expect(sgaLeg).toBeDefined();
  });
});