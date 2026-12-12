/**
 * Dieng-shaped multi-out parity: Injuries tab + picks absence reasons + R tags.
 * Kuzma / Turner / Jakucionis out → Dieng pts/ast reasons must match.
 */
import { describe, expect, it } from "vitest";
import type { InjuryEntry, PickLeg, PlayerGameLog } from "../lib/types";
import {
  applySharedBeneficiaryReasonsToPicks,
  buildSharedBeneficiariesForTeam,
  buildSplitBeneficiaryRowsForInjury,
  findBeneficiaryReasonMismatches,
  WITH_BASELINE_MIN_GAMES,
  WITH_BASELINE_MIN_MINUTES,
  meaningfulWithGames,
} from "../lib/injury-split-beneficiaries";
import { runPrePublishAudit } from "../lib/pre-publish-audit";

const TEAM = "15";
const DIENG = "dieng";
const KUZMA = "kuzma";
const TURNER = "turner";
const JAK = "jak";

const DATES = [
  "2026-12-11",
  "2026-12-09",
  "2026-12-07",
  "2026-12-05",
  "2026-12-03",
  "2026-12-01",
  "2026-11-29",
  "2026-11-27",
  "2026-11-25",
  "2026-11-23",
  "2026-11-21",
  "2026-11-19",
];

function game(
  id: string,
  date: string,
  minutes: number,
  stats: { pts?: number; reb?: number; ast?: number; threes?: number; fga?: number; started?: boolean }
): PlayerGameLog {
  return {
    gameId: id,
    date,
    minutes,
    pts: stats.pts ?? 0,
    reb: stats.reb ?? 0,
    ast: stats.ast ?? 0,
    threes: stats.threes ?? 0,
    fga: stats.fga ?? 8,
    fta: 2,
    teamId: TEAM,
    started: stats.started ?? minutes >= 20,
  };
}

/**
 * Last 7 team games: at least one of Kuzma/Turner/Jakucionis out (any-out).
 * First 5: all three active with Dieng ≥10 min (with-baseline).
 * Dieng lifts pts/ast when any rotation mate sits.
 */
function diengShapedLogs(): Map<string, PlayerGameLog[]> {
  const kuzma: PlayerGameLog[] = [];
  const turner: PlayerGameLog[] = [];
  const jak: PlayerGameLog[] = [];
  const dieng: PlayerGameLog[] = [];
  DATES.forEach((date, i) => {
    const gid = `mil-${i}`;
    const anyOut = i < 7;
    // Rotate which absentee is out so no single has exclusive ownership of the sample,
    // but any-out still yields 7 without games.
    const kuzmaOut = anyOut && i % 3 === 0;
    const turnerOut = anyOut && i % 3 === 1;
    const jakOut = anyOut && i % 3 === 2;
    // Ensure every "any out" game has at least one out; keep two out often.
    const kOut = kuzmaOut || (anyOut && i < 3);
    const tOut = turnerOut || (anyOut && i >= 2 && i < 5);
    const jOut = jakOut || (anyOut && i >= 4);
    kuzma.push(
      game(gid, date, kOut ? 0 : 28, {
        pts: kOut ? 0 : 16,
        reb: 5,
        ast: 3,
        fga: kOut ? 0 : 14,
        started: !kOut,
      })
    );
    turner.push(
      game(gid, date, tOut ? 0 : 26, {
        pts: tOut ? 0 : 14,
        reb: 7,
        ast: 1,
        fga: tOut ? 0 : 11,
        started: !tOut,
      })
    );
    jak.push(
      game(gid, date, jOut ? 0 : 18, {
        pts: jOut ? 0 : 8,
        reb: 3,
        ast: 3,
        fga: jOut ? 0 : 7,
        started: !jOut,
      })
    );
    dieng.push(
      game(gid, date, anyOut ? 24 : 14, {
        pts: anyOut ? 12 : 5,
        reb: anyOut ? 4 : 2,
        ast: anyOut ? 5 : 1,
        threes: anyOut ? 2 : 0,
        fga: anyOut ? 10 : 5,
        started: anyOut,
      })
    );
  });
  return new Map([
    [KUZMA, kuzma],
    [TURNER, turner],
    [JAK, jak],
    [DIENG, dieng],
  ]);
}

function outs(): InjuryEntry[] {
  return [
    {
      playerId: KUZMA,
      playerName: "Kyle Kuzma",
      teamId: TEAM,
      teamName: "Milwaukee Bucks",
      gameId: "mil-mem",
      status: "Out",
      source: "NBA Official",
      updatedAt: "2026-12-13T00:00:00Z",
    },
    {
      playerId: TURNER,
      playerName: "Myles Turner",
      teamId: TEAM,
      teamName: "Milwaukee Bucks",
      gameId: "mil-mem",
      status: "Out",
      source: "NBA Official",
      updatedAt: "2026-12-13T00:00:00Z",
    },
    {
      playerId: JAK,
      playerName: "Kasparas Jakucionis",
      teamId: TEAM,
      teamName: "Milwaukee Bucks",
      gameId: "mil-mem",
      status: "Out",
      source: "NBA Official",
      updatedAt: "2026-12-13T00:00:00Z",
    },
  ];
}

function pricedLeg(market: PickLeg["market"], line: number): PickLeg {
  return {
    id: `${DIENG}-${market}-${line}`,
    playerId: DIENG,
    playerName: "Ousmane Dieng",
    gameId: "mil-mem",
    team: "Milwaukee Bucks",
    opponent: "Memphis Grizzlies",
    market,
    line,
    probability: 0.55,
    fairPrice: 1.8,
    takeAt: 1.9,
    headshotUrl: "",
    starter: false,
    starterEligible: false,
    projectedMinutes: 24,
    tags: [],
    reasons: [{ type: "avg", text: "Last 10: form only" }],
    reasonLine: "Last 10: form only",
    bookiePrices: { Sportsbet: 1.95 },
    bestBookie: "Sportsbet",
    bestPrice: 1.95,
  };
}

describe("beneficiary picks parity — Dieng 2026-12-13", () => {
  const logsByPlayer = diengShapedLogs();
  const injuries = outs();
  const roster = [DIENG, KUZMA, TURNER, JAK];
  const names = new Map([
    [DIENG, "Ousmane Dieng"],
    [KUZMA, "Kyle Kuzma"],
    [TURNER, "Myles Turner"],
    [JAK, "Kasparas Jakucionis"],
  ]);

  it("with-baseline excludes sub-10 min rows", () => {
    const raw = [
      game("a", "2026-12-01", 8, { pts: 2 }),
      game("b", "2026-12-02", 12, { pts: 6 }),
      game("c", "2026-12-03", 22, { pts: 10 }),
    ];
    const meaningful = meaningfulWithGames(raw);
    expect(meaningful.every((g) => g.minutes >= WITH_BASELINE_MIN_MINUTES)).toBe(true);
    expect(meaningful).toHaveLength(2);
    expect(WITH_BASELINE_MIN_GAMES).toBe(3);
  });

  it("shared SoT: combined Kuzma/Turner/Jakucionis → Dieng with pts/ast lift", () => {
    const shared = buildSharedBeneficiariesForTeam({
      injuries,
      teamId: TEAM,
      logsByPlayer,
      teamPlayerIds: roster,
      nameByPlayer: names,
    });
    const dieng = shared.find((r) => r.beneficiaryId === DIENG);
    expect(dieng).toBeDefined();
    expect(dieng!.absentIds).toEqual(expect.arrayContaining([KUZMA, TURNER, JAK]));
    expect(dieng!.absentLabel).toMatch(/Kuzma\/Turner\/Jakucionis|Kuzma\/Jakucionis\/Turner/);
    expect(dieng!.headlineLine).toMatch(/out → Dieng/);
    expect(dieng!.headlineLine).toMatch(/pts|ast/);
    expect(dieng!.headlineLine).toMatch(/without them/);
    expect(dieng!.roleChange).toBe(false);
    expect(dieng!.sampleGames).toBeGreaterThanOrEqual(3);
    expect(dieng!.markets.some((m) => m === "pts" || m === "ast")).toBe(true);
  });

  it("Injuries tab lines name Dieng under each rotation out with matching headline", () => {
    for (const inj of injuries) {
      const rows = buildSplitBeneficiaryRowsForInjury(inj, {
        injuries,
        picks: [],
        logsByPlayer,
        teamPlayerIds: roster,
        nameByPlayer: names,
      });
      const dieng = rows.find((r) => r.playerId === DIENG);
      expect(dieng, `Dieng under ${inj.playerName}`).toBeDefined();
      expect(dieng!.line).toMatch(/Dieng:/);
      expect(dieng!.headlineLine).toMatch(/Kuzma|Turner|Jakucionis/);
      expect(dieng!.headlineLine).toMatch(/out → Dieng/);
    }
  });

  it("priced pts/ast legs get injury reasons + angle tags matching tab", () => {
    const picks = [pricedLeg("pts", 10), pricedLeg("ast", 3), pricedLeg("reb", 4)];
    applySharedBeneficiaryReasonsToPicks({
      picks,
      injuries,
      logsByPlayer,
      teamPlayerIdsByTeam: new Map([[TEAM, roster]]),
      nameByPlayer: names,
    });
    const pts = picks.find((p) => p.market === "pts")!;
    const ast = picks.find((p) => p.market === "ast")!;
    expect(pts.reasonLine ?? "").toMatch(/out → Dieng/);
    expect(ast.reasonLine ?? "").toMatch(/out → Dieng/);
    expect(pts.reasons.some((r) => /out →/i.test(typeof r === "string" ? r : r.text))).toBe(
      true
    );
    expect(ast.reasons.some((r) => /out →/i.test(typeof r === "string" ? r : r.text))).toBe(
      true
    );
    expect(pts.tags.some((t) => t === "playbook:R3")).toBe(true);
    expect(ast.tags.some((t) => t === "playbook:R4")).toBe(true);

    const mismatches = findBeneficiaryReasonMismatches({
      picks,
      injuries,
      logsByPlayer,
      teamPlayerIdsByTeam: new Map([[TEAM, roster]]),
      nameByPlayer: names,
    });
    expect(mismatches.filter((m) => m.beneficiaryId === DIENG)).toHaveLength(0);
  });

  it("pre-publish audit warns on beneficiary_reason_mismatch", () => {
    const picks = [pricedLeg("pts", 10), pricedLeg("ast", 3)];
    // No shared reasons applied → mismatch warn
    const report = runPrePublishAudit({
      now: new Date("2026-12-13T08:00:00Z"),
      slateDate: "2026-12-13",
      slate: [
        {
          id: "mil-mem",
          awayTeam: "Milwaukee Bucks",
          homeTeam: "Memphis Grizzlies",
          awayTeamId: TEAM,
          homeTeamId: "29",
          startTime: "2026-12-13T01:00:00Z",
          startTimeSydney: "12:00pm",
          homeB2B: false,
          awayB2B: false,
          status: "scheduled",
        },
      ],
      picks,
      multis: [],
      notBuilt: [],
      injuries,
      meta: { lastUpdated: "2026-12-13T00:00:00Z", sources: {} } as never,
      logsByPlayer,
    });
    const check = report.checks.find((c) => c.id === "beneficiary_reason_mismatch");
    expect(check).toBeDefined();
    expect(check!.severity).toBe("warn");
    expect(check!.detail).toMatch(/Dieng/i);
  });
});
