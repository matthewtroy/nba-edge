import { describe, expect, it } from "vitest";
import {
  applyInjuryStatusCarryForward,
  clampUnconfirmedInjuryUpgrade,
} from "../lib/injury-status-carry-forward";
import { AWAITING_OFFICIAL_REPORT_FLAG } from "../lib/injury-admin-flags";
import { injuryAlertsSinceLock } from "../lib/injury-alerts";
import { mergeOfficialInjuries } from "../scripts/espn-parse";
import { refineInjuryOfficialFlags } from "../lib/injury-official-coverage";
import type { InjuryEntry, SlateGame } from "../lib/types";

const magicGame: SlateGame = {
  id: "g-magic",
  startTime: "2026-12-23T23:00:00.000Z",
  startTimeSydney: "10:00 am",
  homeTeam: "Orlando Magic",
  awayTeam: "Boston Celtics",
  homeTeamId: "19",
  awayTeamId: "2",
  consensusTotal: 220,
  consensusSpread: 3,
  homeB2B: false,
  awayB2B: false,
  status: "scheduled",
};

describe("injury status carry-forward", () => {
  it("keeps Out when ESPN drops the row before a new official report", () => {
    const previous: InjuryEntry[] = [
      {
        playerId: "1",
        playerName: "Player A",
        teamId: "10",
        teamName: "T",
        gameId: "g",
        status: "Out",
        source: "ESPN",
        updatedAt: "2026-12-22T10:00:00.000Z",
      },
    ];
    const out = applyInjuryStatusCarryForward(previous, [], "2026-12-23T10:00:00.000Z");
    expect(out).toHaveLength(1);
    expect(out[0]?.status).toBe("Out");
    expect(out[0]?.adminFlags).toContain(AWAITING_OFFICIAL_REPORT_FLAG);
  });

  it("allows explicit NBA Official upgrade", () => {
    const prev: InjuryEntry = {
      playerId: "1",
      playerName: "Player A",
      teamId: "10",
      teamName: "T",
      gameId: "g",
      status: "Out",
      source: "ESPN",
      updatedAt: "2026-12-22T10:00:00.000Z",
    };
    const official: InjuryEntry = {
      ...prev,
      status: "Available",
      source: "NBA Official",
      updatedAt: "2026-12-23T10:00:00.000Z",
    };
    expect(clampUnconfirmedInjuryUpgrade(official, prev).status).toBe("Available");
  });

  it("blocks ESPN-only Questionable upgrade from Out", () => {
    const prev: InjuryEntry = {
      playerId: "1",
      playerName: "Player A",
      teamId: "10",
      teamName: "T",
      gameId: "g",
      status: "Out",
      source: "NBA Official",
      updatedAt: "2026-12-22T10:00:00.000Z",
    };
    const espn: InjuryEntry = {
      ...prev,
      status: "Questionable",
      source: "ESPN",
      updatedAt: "2026-12-23T10:00:00.000Z",
    };
    const clamped = clampUnconfirmedInjuryUpgrade(espn, prev);
    expect(clamped.status).toBe("Out");
    expect(clamped.adminFlags).toContain(AWAITING_OFFICIAL_REPORT_FLAG);
  });

  it("team not submitted on official PDF keeps last Out with awaiting flag", () => {
    const previous: InjuryEntry[] = [
      {
        playerId: "2",
        playerName: "Kevin Porter Jr.",
        teamId: "19",
        teamName: "Orlando Magic",
        gameId: "g-magic",
        status: "Out",
        source: "NBA Official",
        updatedAt: "2026-12-22T10:00:00.000Z",
        reportTime: "2026-12-22T10:00:00.000Z",
      },
    ];
    const espn: InjuryEntry[] = [
      {
        ...previous[0]!,
        status: "Questionable",
        source: "ESPN",
        updatedAt: new Date().toISOString(),
      },
    ];
    const slateByTeam = new Map([
      ["19", "g-magic"],
      ["2", "g-magic"],
    ]);
    const lookup = new Map([
      ["kevin porter jr.", { teamId: "19", teamName: "Orlando Magic", playerId: "2" }],
      ["jayson tatum", { teamId: "2", teamName: "Boston Celtics", playerId: "99" }],
    ]);
    let merged = mergeOfficialInjuries(
      espn,
      [
        {
          name: "Jayson Tatum",
          status: "Out",
          updatedAt: "2026-12-23T10:00:00.000Z",
          reportTime: "2026-12-23T10:00:00.000Z",
        },
      ],
      slateByTeam,
      lookup,
      { officialParsedOk: true, slate: [magicGame] }
    );
    merged = refineInjuryOfficialFlags(
      merged,
      [magicGame],
      new Set(["jayson tatum"])
    );
    const final = applyInjuryStatusCarryForward(
      previous,
      merged,
      "2026-12-23T10:00:00.000Z"
    );
    const kpj = final.find((r) => r.playerId === "2");
    expect(kpj?.status).toBe("Out");
    expect(kpj?.adminFlags).toContain(AWAITING_OFFICIAL_REPORT_FLAG);
  });

  it("does not emit upgrade alerts for awaiting-report rows", () => {
    const locked: InjuryEntry[] = [
      {
        playerId: "1",
        playerName: "Player A",
        teamId: "10",
        teamName: "T",
        gameId: "g",
        status: "Out",
        source: "NBA Official",
        updatedAt: "2026-12-22T10:00:00.000Z",
      },
    ];
    const current: InjuryEntry[] = [
      {
        ...locked[0]!,
        status: "Questionable",
        source: "ESPN",
        adminFlags: [AWAITING_OFFICIAL_REPORT_FLAG],
      },
    ];
    expect(injuryAlertsSinceLock(locked, current)).toEqual([]);
  });
});