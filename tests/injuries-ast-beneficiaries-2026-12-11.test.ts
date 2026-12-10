/**
 * @vitest-environment jsdom
 */
import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { InjuryEntry, PlayerGameLog } from "../lib/types";
import {
  buildSplitBeneficiaryRowsForInjury,
  SPLIT_BENEFICIARY_MIN_SAMPLE,
} from "../lib/injury-split-beneficiaries";
import { InjuryBeneficiaryPanel } from "../src/components/InjuryBeneficiaryPanel";

const TEAM = "18";
const DATES = [
  "2026-12-10",
  "2026-12-08",
  "2026-12-06",
  "2026-12-04",
  "2026-12-02",
  "2026-11-30",
  "2026-11-28",
  "2026-11-26",
  "2026-11-24",
  "2026-11-22",
];

function game(
  id: string,
  date: string,
  minutes: number,
  stats: { pts?: number; reb?: number; ast?: number; threes?: number; started?: boolean }
): PlayerGameLog {
  return {
    gameId: id,
    date,
    minutes,
    pts: stats.pts ?? 0,
    reb: stats.reb ?? 0,
    ast: stats.ast ?? 0,
    threes: stats.threes ?? 0,
    fga: 8,
    teamId: TEAM,
    started: stats.started ?? minutes >= 20,
  };
}

/** Anunoby out on last 5 team games; Hart assist lift matches Main Play headline. */
function anunobyHartLogs(): Map<string, PlayerGameLog[]> {
  const anunoby: PlayerGameLog[] = [];
  const hart: PlayerGameLog[] = [];
  DATES.forEach((date, i) => {
    const gid = `4019${1000 + i}`;
    const anunobyOut = i < 5;
    anunoby.push(
      game(gid, date, anunobyOut ? 0 : 34, { pts: anunobyOut ? 0 : 16, reb: 5, ast: 2, started: !anunobyOut })
    );
    hart.push(
      game(gid, date, 35, {
        pts: 14,
        reb: 8,
        ast: anunobyOut ? 8 : 3,
        threes: 1,
        started: true,
      })
    );
  });
  return new Map([
    ["anunoby", anunoby],
    ["hart", hart],
  ]);
}

function anunobyInjury(): InjuryEntry {
  return {
    playerId: "anunoby",
    playerName: "OG Anunoby",
    teamId: TEAM,
    teamName: "New York Knicks",
    gameId: "40191000",
    status: "Out",
    source: "test",
    updatedAt: "2026-12-10T00:00:00Z",
  };
}

describe("injuries ast/3pm split beneficiaries 2026-12-11", () => {
  it("Anunoby/Hart fixture: Hart shows assist lift with 5-game sample", () => {
    const injury = anunobyInjury();
    const logsByPlayer = anunobyHartLogs();
    const rows = buildSplitBeneficiaryRowsForInjury(injury, {
      injuries: [injury],
      picks: [{ id: "hart-ast-7", playerId: "hart", playerName: "Josh Hart", market: "ast", line: 7 } as never],
      logsByPlayer,
      teamPlayerIds: ["anunoby", "hart"],
      nameByPlayer: new Map([
        ["anunoby", "OG Anunoby"],
        ["hart", "Josh Hart"],
      ]),
    });
    const hart = rows.find((r) => r.playerId === "hart");
    expect(hart).toBeDefined();
    expect(hart!.sampleGames).toBeGreaterThanOrEqual(SPLIT_BENEFICIARY_MIN_SAMPLE);
    expect(hart!.line).toMatch(/Hart:.*ast/i);
    expect(hart!.line).toContain("(5 games)");
    expect(hart!.headlineLine).toMatch(/Anunoby out → Hart 8\.0 ast in 5 games without him \(vs 3\.0 avg\)/);
  });

  it("InjuryBeneficiaryPanel renders Hart ast beneficiary under Anunoby Out", () => {
    const injury = anunobyInjury();
    const logsByPlayer = anunobyHartLogs();
    const html = renderToStaticMarkup(
      createElement(InjuryBeneficiaryPanel, {
        injury,
        injuries: [injury],
        picks: [],
        logsByPlayer,
        teamPlayerIdsByTeam: new Map([[TEAM, ["anunoby", "hart"]]]),
        namesByPlayer: new Map([
          ["anunoby", "OG Anunoby"],
          ["hart", "Josh Hart"],
        ]),
      })
    );
    expect(html).toContain("Hart:");
    expect(html).toMatch(/ast/i);
    expect(html).toContain("(5 games)");
    expect(html).toContain('data-testid="beneficiary-line"');
  });
});