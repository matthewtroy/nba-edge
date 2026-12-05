/**
 * @vitest-environment jsdom
 */
import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { InjuryEntry, PlayerGameLog } from "../lib/types";
import {
  plainCountingLiftLine,
  usageRedistributionForInjury,
} from "../lib/absence-angle-engine";
import {
  compactBeneficiaryOneLiner,
  compactLiftSegments,
  InjuryBeneficiaryPanel,
} from "../src/components/InjuryBeneficiaryPanel";

function game(
  id: string,
  date: string,
  minutes: number,
  stats: { pts?: number; reb?: number; ast?: number; fga?: number; fta?: number; started?: boolean }
): PlayerGameLog {
  return {
    gameId: id,
    date,
    minutes,
    pts: stats.pts ?? 0,
    reb: stats.reb ?? 0,
    ast: stats.ast ?? 0,
    threes: 0,
    fga: stats.fga ?? 0,
    fta: stats.fta ?? 0,
    started: stats.started ?? minutes >= 20,
    teamId: "8",
  };
}

const DATES = [
  "2026-12-04",
  "2026-12-03",
  "2026-12-02",
  "2026-12-01",
  "2026-11-29",
  "2026-11-27",
  "2026-11-25",
  "2026-11-23",
];

function season(
  profile: { minutes: number; pts: number; reb: number; ast: number; fga: number },
  opts?: { missedRecent?: number; boostRecent?: number }
): PlayerGameLog[] {
  const missedRecent = opts?.missedRecent ?? 0;
  const boostRecent = opts?.boostRecent ?? 0;
  return DATES.map((date, index) => {
    const out = index < missedRecent;
    const boosted = !out && index < boostRecent;
    const minutes = out ? 0 : boosted ? profile.minutes + 8 : profile.minutes;
    return game(`g${index}`, date, minutes, {
      pts: out ? 0 : boosted ? profile.pts + 8 : profile.pts,
      reb: out ? 0 : profile.reb,
      ast: out ? 0 : boosted ? profile.ast + 2 : profile.ast,
      fga: out ? 0 : boosted ? profile.fga + 4 : profile.fga,
      started: !out && minutes >= 20,
    });
  });
}

function injury(id: string, name: string, status: InjuryEntry["status"] = "Out"): InjuryEntry {
  return {
    playerId: id,
    playerName: name,
    teamId: "8",
    teamName: "Detroit Pistons",
    gameId: "g",
    status,
    source: "test",
    updatedAt: "2026-12-05T00:00:00Z",
  };
}

const STAR = { minutes: 34, pts: 26, reb: 5, ast: 9, fga: 22 };
const GUARD = { minutes: 30, pts: 16, reb: 3, ast: 5, fga: 11 };
const WING = { minutes: 24, pts: 12, reb: 4, ast: 2, fga: 8 };
const BIG = { minutes: 28, pts: 10, reb: 9, ast: 1, fga: 6 };

function roster(missedRecent = 0, guardBoost = false) {
  return new Map<string, PlayerGameLog[]>([
    ["star", season(STAR, { missedRecent })],
    ["guard", season(GUARD, { boostRecent: guardBoost ? missedRecent : 0 })],
    ["wing", season(WING)],
    ["big", season(BIG)],
  ]);
}

const positions = new Map([
  ["star", "PG"],
  ["guard", "SG"],
  ["wing", "SF"],
  ["big", "C"],
]);

const names = new Map([
  ["star", "Cade Cunningham"],
  ["guard", "Jaden Ivey"],
  ["wing", "Ausar Thompson"],
  ["big", "Jalen Duren"],
]);

function run(
  status: InjuryEntry["status"] = "Out",
  missedRecent = 0,
  extraInjuries: InjuryEntry[] = [],
  guardBoost = false
) {
  const star = injury("star", "Cade Cunningham", status);
  return usageRedistributionForInjury(star, {
    injuries: [star, ...extraInjuries],
    logsByPlayer: roster(missedRecent, guardBoost),
    teamPlayerIds: ["star", "guard", "wing", "big"],
    nameByPlayer: names,
    positionByPlayer: positions,
  });
}

describe("usage redistribution beneficiaries", () => {
  it("gives a same-role guard the star's shots when there are no missed games", () => {
    const result = run();
    expect(result).not.toBeNull();
    expect(result!.starter).toBe(true);
    expect(result!.usageShare).toBeGreaterThanOrEqual(0.25);
    expect(result!.missedGames).toBe(0);
    expect(result!.warning).toBeNull();
    expect(result!.beneficiaries.length).toBeGreaterThanOrEqual(1);
    expect(result!.beneficiaries[0]!.playerId).toBe("guard");
    expect(result!.beneficiaries[0]!.minutesLift).toBeGreaterThan(0);
    expect(result!.beneficiaries[0]!.line).toMatch(/Ivey/);
    expect(result!.beneficiaries[0]!.line).toMatch(/minutes|points/);
    expect(result!.beneficiaries[0]!.line).toMatch(/No games without Cunningham yet/);
    expect(result!.beneficiaries[0]!.line).not.toMatch(/\b(NEW|ESTABLISHED|usage)\b/);
    const big = result!.beneficiaries.find((row) => row.playerId === "big");
    if (big) expect(big.minutesLift).toBeLessThan(result!.beneficiaries[0]!.minutesLift);
  });

  it("blends the role split toward the games already missed", () => {
    const fresh = run("Out", 0);
    const two = run("Out", 2, [], true);
    const three = run("Out", 3, [], true);
    const freshMin = fresh!.beneficiaries[0]!.minutesLift;
    const twoRow = two!.beneficiaries.find((row) => row.playerId === "guard")!;
    const threeRow = three!.beneficiaries.find((row) => row.playerId === "guard")!;
    expect(two!.missedGames).toBe(2);
    expect(twoRow.sampleWeight).toBeGreaterThan(0);
    expect(twoRow.sampleWeight).toBeLessThan(1);
    expect(twoRow.line).toMatch(/2 games without Cunningham so far/);
    expect(twoRow.line).toMatch(/roles overlap/);
    expect(three!.missedGames).toBe(3);
    expect(threeRow.sampleWeight).toBe(1);
    expect(threeRow.line).toMatch(/without Cunningham/);
    expect(threeRow.line).not.toMatch(/roles overlap/);
    expect(twoRow.minutesLift).not.toBe(freshMin);
    expect(threeRow.minutesLift).not.toBe(twoRow.minutesLift);
  });

  it("warns when a 25% usage starter is out and nobody in the rotation can take the work", () => {
    const star = injury("star", "Cade Cunningham");
    const logs = new Map<string, PlayerGameLog[]>([
      ["star", season(STAR)],
      ["end", season({ minutes: 4, pts: 2, reb: 1, ast: 0, fga: 2 })],
    ]);
    const result = usageRedistributionForInjury(star, {
      injuries: [star],
      logsByPlayer: logs,
      teamPlayerIds: ["star", "end"],
      nameByPlayer: new Map([
        ["star", "Cade Cunningham"],
        ["end", "End Bench"],
      ]),
      positionByPlayer: new Map([
        ["star", "PG"],
        ["end", "SG"],
      ]),
    });
    expect(result!.beneficiaries).toEqual([]);
    expect(result!.emptyLine).toMatch(/No teammate is taking a clear share/);
    expect(result!.warning).toMatch(/^::warning::No beneficiary for Cade Cunningham/);
  });

  it("does not warn when another high-usage teammate is also out", () => {
    const star = injury("star", "Cade Cunningham");
    const other = injury("guard", "Jaden Ivey");
    const logs = roster(0);
    logs.set("guard", season({ ...GUARD, fga: 20, pts: 24 }));
    const result = usageRedistributionForInjury(star, {
      injuries: [star, other],
      logsByPlayer: logs,
      teamPlayerIds: ["star", "guard", "wing", "big"],
      nameByPlayer: names,
      positionByPlayer: positions,
    });
    expect(result!.otherHighUsageOut).toBe(true);
    expect(result!.warning).toBeNull();
  });

  it("asks the question when the star is only questionable", () => {
    const result = run("Questionable");
    expect(result!.beneficiaries[0]!.line.startsWith("If Cunningham sits,")).toBe(true);
  });

  it("hides a lift that does not change the bet", () => {
    expect(
      plainCountingLiftLine({
        beneficiaryName: "End Bench",
        absentName: "Cade Cunningham",
        minutes: 0.4,
        pts: 0.2,
        reb: 0.1,
        ast: 0.1,
        games: 4,
      })
    ).toBe("");
  });

  it("renders compact green lines with bullets and no freshness tags", () => {
    const star = injury("star", "Cade Cunningham");
    const html = renderToStaticMarkup(
      createElement(InjuryBeneficiaryPanel, {
        injury: star,
        injuries: [star],
        picks: [],
        logsByPlayer: roster(0),
        teamPlayerIdsByTeam: new Map([["8", ["star", "guard", "wing", "big"]]]),
        namesByPlayer: names,
        positionByPlayer: positions,
      })
    );
    expect(html).toContain("Ivey:");
    expect(html).toContain("min");
    expect(html).toContain("•");
    expect(html).toContain("text-price-green leading-snug");
    expect(html).not.toContain("text-price-green/65");
    expect(html).not.toMatch(/NEW|ESTABLISHED|MISSED|PLAYED|::warning::/);
    expect(html).not.toContain("End Bench");
    expect(html).not.toContain("Rotation player");
  });

  it("uses brighter green for Questionable and hides rotation placeholder when lines exist", () => {
    const logs = roster(0);
    const highMinStar = season({ ...STAR, minutes: 34 });
    logs.set("star", highMinStar);
    const star = injury("star", "Cade Cunningham", "Questionable");
    const html = renderToStaticMarkup(
      createElement(InjuryBeneficiaryPanel, {
        injury: star,
        injuries: [star],
        picks: [],
        logsByPlayer: logs,
        teamPlayerIdsByTeam: new Map([["8", ["star", "guard", "wing", "big"]]]),
        namesByPlayer: names,
        positionByPlayer: positions,
      })
    );
    expect(html).toContain("Ivey:");
    expect(html).toContain('class="text-[11px] text-price-green leading-snug');
    expect(html).not.toContain("If Cunningham sits");
    expect(html).not.toContain("beneficiary-rotation-placeholder");
    expect(html).not.toContain("Rotation player");
  });

  it("caps stat segments at three with no ellipsis", () => {
    const segments = compactLiftSegments({
      minutes: 5,
      pts: 8,
      reb: 2,
      ast: 3,
      usage: 4,
    });
    expect(segments).toHaveLength(3);
    expect(segments.join(", ")).not.toContain("…");
    const line = compactBeneficiaryOneLiner("Test Player", {
      minutes: 5,
      pts: 8,
      reb: 2,
      ast: 3,
      usage: 4,
    }, "(2 games)");
    expect(line).toBe("Player: +5 min, +8 pts, +2 reb (2 games)");
    expect(line).not.toContain("…");
  });

  it("renders the plain warning when nobody qualifies", () => {
    const star = injury("star", "Cade Cunningham");
    const logs = new Map<string, PlayerGameLog[]>([
      ["star", season(STAR)],
      ["end", season({ minutes: 4, pts: 2, reb: 1, ast: 0, fga: 2 })],
    ]);
    const html = renderToStaticMarkup(
      createElement(InjuryBeneficiaryPanel, {
        injury: star,
        injuries: [star],
        picks: [],
        logsByPlayer: logs,
        teamPlayerIdsByTeam: new Map([["8", ["star", "end"]]]),
        namesByPlayer: new Map([
          ["star", "Cade Cunningham"],
          ["end", "End Bench"],
        ]),
        positionByPlayer: new Map([
          ["star", "PG"],
          ["end", "SG"],
        ]),
      })
    );
    expect(html).toContain("No teammate is taking a clear share");
    expect(html).not.toContain("::warning::");
    expect(html).not.toContain("End Bench");
  });
});
