import { describe, expect, it } from "vitest";
import type { InjuryEntry, PickLeg, PlayerGameLog, SlateGame } from "../lib/types";
import {
  evaluateAngleRotationGap,
  gamesMissingAngleTags,
  rotationOutDiagnosticLines,
} from "../lib/angle-coverage-alert";
import { PLAYBOOK_TAG_PREFIX } from "../lib/playbook/apply";

function slateGame(id: string, away: string, home: string): SlateGame {
  return {
    id,
    startTime: "2026-12-11T00:00:00.000Z",
    startTimeSydney: "11:00 am",
    homeTeam: home,
    awayTeam: away,
    homeTeamId: `h-${id}`,
    awayTeamId: `a-${id}`,
    homeB2B: false,
    awayB2B: false,
    status: "scheduled",
  };
}

function injury(
  id: string,
  name: string,
  teamName: string,
  teamId: string,
  gameId: string
): InjuryEntry {
  return {
    playerId: id,
    playerName: name,
    teamId,
    teamName,
    gameId,
    status: "Out",
    source: "NBA Official",
    updatedAt: "2026-12-10T10:00:00.000Z",
  };
}

function seasonLogs(teamId: string, mpg: number, usage: { fga: number; fta?: number }): PlayerGameLog[] {
  return Array.from({ length: 12 }, (_, i) => ({
    gameId: `g${teamId}-${i}`,
    date: `2026-11-${String(20 - (i % 20)).padStart(2, "0")}`,
    teamId,
    minutes: mpg,
    pts: usage.fga,
    reb: 4,
    ast: 4,
    threes: 1,
    fga: usage.fga,
    fta: usage.fta ?? 2,
    source: "boxscore" as const,
  }));
}

function mateLogs(teamId: string, strength: number): PlayerGameLog[] {
  return seasonLogs(teamId, 28, { fga: strength, fta: 4 });
}

function r14Leg(gameId: string, team: string, playerId: string): PickLeg {
  return {
    id: `${playerId}-pts-10`,
    gameId,
    team,
    opponent: "Opp",
    playerId,
    playerName: "Tagged Beneficiary",
    headshotUrl: "",
    market: "pts",
    line: 10,
    probability: 0.6,
    fairPrice: 1.5,
    takeAt: 1.6,
    tags: [`${PLAYBOOK_TAG_PREFIX}R2`],
    reasons: [],
  };
}

function bundleForRotationGames(rotationGameCount: number, taggedGameCount: number) {
  const slate: SlateGame[] = [];
  const injuries: InjuryEntry[] = [];
  const logsByPlayer = new Map<string, PlayerGameLog[]>();
  const picks: PickLeg[] = [];

  for (let i = 0; i < rotationGameCount; i++) {
    const g = slateGame(`g${i}`, `Away ${i}`, `Home ${i}`);
    slate.push(g);
    const teamId = g.homeTeamId;
    const absentId = `out-${i}`;
    const mateId = `mate-${i}`;
    injuries.push(
      injury(absentId, `Star Out ${i}`, g.homeTeam, teamId, g.id)
    );
    logsByPlayer.set(absentId, seasonLogs(teamId, 32, { fga: 18, fta: 6 }));
    logsByPlayer.set(mateId, mateLogs(teamId, 10 + i));
    logsByPlayer.set(`bench-${i}`, mateLogs(teamId, 3));
    if (i < taggedGameCount) {
      picks.push(r14Leg(g.id, g.homeTeam, mateId));
    }
  }

  return { slate, injuries, logsByPlayer, picks, tipDate: "2026-12-11" };
}

describe("angle_rotation_gap severity", () => {
  it("errors when slate-wide zero R1–R4 tags with rotation outs", () => {
    const b = bundleForRotationGames(5, 0);
    const ev = evaluateAngleRotationGap({ ...b });
    expect(ev?.severity).toBe("error");
    expect(ev?.slateAbsenceAngleLegs).toBe(0);
    expect(prePublishBlocks(ev)).toBe(true);
  });

  it("errors when >50% rotation-out games lack R1–R4 (12/13)", () => {
    const b = bundleForRotationGames(13, 1);
    const ev = evaluateAngleRotationGap({ ...b });
    expect(ev?.severity).toBe("error");
    expect(ev?.missingGames).toHaveLength(12);
    expect(ev?.rotationOutGameCount).toBe(13);
  });

  it("warns for minority gap (2/13) with per-game lines", () => {
    const b = bundleForRotationGames(13, 11);
    const ev = evaluateAngleRotationGap({ ...b });
    expect(ev?.severity).toBe("warn");
    expect(ev?.missingGames).toHaveLength(2);
    expect(ev?.perGameLines.length).toBe(2);
    expect(ev?.perGameLines[0]).toMatch(/r14_gap/);
    expect(prePublishBlocks(ev)).toBe(false);
  });

  it("rotationOutDiagnosticLines include out, roster, beneficiary, and gate", () => {
    const b = bundleForRotationGames(2, 1);
    const lines = rotationOutDiagnosticLines({ ...b });
    expect(lines).toHaveLength(2);
    expect(lines[0]).toMatch(/^rotation-out /);
    expect(lines.some((l) => l.includes("roster=yes"))).toBe(true);
    expect(lines.some((l) => /tag=(playbook:R\d|r14_gap)/.test(l))).toBe(true);
  });

  it("gamesMissingAngleTags uses rotation-out filter not thin outs", () => {
    const g = slateGame("gx", "A", "B");
    const injuries: InjuryEntry[] = [
      injury("fringe", "Fringe", g.awayTeam, g.awayTeamId, g.id),
    ];
    const logsByPlayer = new Map<string, PlayerGameLog[]>([
      ["fringe", seasonLogs(g.awayTeamId, 8, { fga: 2 })],
      ["mate-a", mateLogs(g.awayTeamId, 20)],
      ["mate-b", mateLogs(g.awayTeamId, 16)],
      ["mate-c", mateLogs(g.awayTeamId, 14)],
    ]);
    expect(
      gamesMissingAngleTags({
        slate: [g],
        picks: [],
        injuries,
        logsByPlayer,
      })
    ).toHaveLength(0);
  });
});

function prePublishBlocks(ev: ReturnType<typeof evaluateAngleRotationGap>): boolean {
  return ev?.severity === "error";
}