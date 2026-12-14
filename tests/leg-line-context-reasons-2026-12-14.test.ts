import { describe, expect, it } from "vitest";
import type { PickLeg, PlayerGameLog } from "../lib/types";
import { applyLegReasonQualityToPick, qualifiesDisplayAbsenceReason } from "../lib/leg-reason-quality";
import { buildLineContextHeadline, isLineContextHeadline } from "../lib/leg-line-context";
import { legRowReasonLines } from "../lib/leg-row-reasons";

function mkLog(pts: number, minutes: number, date: string): PlayerGameLog {
  return {
    date,
    minutes,
    pts,
    reb: 8,
    ast: 3,
    threes: 1,
    gameId: `g-${date}`,
  };
}

const wembyLogs: PlayerGameLog[] = Array.from({ length: 12 }, (_, i) =>
  mkLog(28 + (i % 3), 32, `2026-12-${String(10 - i).padStart(2, "0")}`)
);

describe("leg line-context headlines (2026-12-14)", () => {
  it("builds projection vs line headline with hit rate and minutes", () => {
    const leg: PickLeg = {
      id: "5104157-pts-39.5",
      gameId: "g1",
      team: "San Antonio Spurs",
      opponent: "Los Angeles Lakers",
      playerId: "5104157",
      playerName: "Victor Wembanyama",
      headshotUrl: "",
      market: "pts",
      line: 39.5,
      probability: 0.12,
      fairPrice: 8.3,
      takeAt: 9,
      tags: [],
      reasons: [],
      projectedMinutes: 34,
      seasonAvg: { pts: 31, reb: 11, ast: 3.5, threes: 2 },
      recentTenVsLine: ["miss", "miss", "hit", "miss", "miss", "hit", "miss", "miss", "hit", "miss"],
    };
    const headline = buildLineContextHeadline({ leg, logs: wembyLogs });
    expect(headline).toMatch(/^Projects [\d.]+ pts vs 39\.5 line/);
    expect(headline).toMatch(/39\.5\+ in \d+ of last 10/);
    expect(headline).toMatch(/34 min/);
    expect(isLineContextHeadline(headline)).toBe(true);
  });

  it("Wembanyama 39.5 — line headline, hide +0.6/+2.8, keep matchup, no angle tag", () => {
    const leg: PickLeg = {
      id: "5104157-pts-39.5",
      gameId: "g1",
      team: "San Antonio Spurs",
      opponent: "Los Angeles Lakers",
      playerId: "5104157",
      playerName: "Victor Wembanyama",
      headshotUrl: "",
      market: "pts",
      line: 39.5,
      probability: 0.12,
      fairPrice: 8.3,
      takeAt: 9,
      tags: ["playbook:R3"],
      projectedMinutes: 34,
      seasonAvg: { pts: 31, reb: 11, ast: 3.5, threes: 2 },
      recentTenVsLine: ["miss", "miss", "hit", "miss", "miss", "hit", "miss", "miss", "hit", "miss"],
      reasons: [
        { type: "injury", text: "Butler out → +0.6 pts" },
        { type: "injury", text: "Vassell out → +2.8 pts" },
        {
          type: "matchup",
          text: "Lakers rank #3 in allowing pts to centers (avg. 22.1)",
        },
        { type: "form", text: "Hit this line in 2 of last 8" },
      ],
    };
    applyLegReasonQualityToPick(leg, wembyLogs, [leg]);
    expect(leg.reasons[0]?.text).toMatch(/^Projects /);
    const injuryTexts = leg.reasons
      .map((r) => r.text)
      .filter((t) => /out → \+0\.6|out → \+2\.8/i.test(t));
    expect(injuryTexts).toHaveLength(0);
    expect(leg.reasons.some((r) => /\+0\.6|\+2\.8/.test(r.text))).toBe(false);
    expect(leg.reasons.some((r) => /rank #3 in allowing pts/i.test(r.text))).toBe(true);
    expect(leg.tags.some((t) => /^playbook:R[1-4]$/.test(t))).toBe(false);
    const rows = legRowReasonLines(leg);
    expect(rows[0]?.text).toMatch(/^Projects /);
  });

  it("strong Hart ast Anunoby 5 games +4.5 — shows absence + keeps angle tag", () => {
    const headline =
      "Anunoby out → Hart 7.8 ast in 5 games without him (vs 3.3 avg), 35 min";
    expect(qualifiesDisplayAbsenceReason(headline, { market: "ast" } as PickLeg)).toBe(true);
    const leg: PickLeg = {
      id: "hart-ast-5",
      gameId: "g1",
      team: "New York Knicks",
      opponent: "Boston Celtics",
      playerId: "hart",
      playerName: "Josh Hart",
      headshotUrl: "",
      market: "ast",
      line: 5,
      probability: 0.55,
      fairPrice: 1.8,
      takeAt: 1.95,
      tags: ["playbook:R4"],
      projectedMinutes: 35,
      seasonAvg: { pts: 12, reb: 7, ast: 3.3, threes: 1 },
      recentTenVsLine: ["hit", "hit", "miss", "hit", "hit", "hit", "miss", "hit", "hit", "miss"],
      reasons: [
        { type: "injury", text: headline },
        { type: "tracking", text: "More playmaking: 5.1 potential ast last 5" },
      ],
    };
    const logs = Array.from({ length: 10 }, (_, i) =>
      mkLog(12, 35, `2026-12-${String(10 - i).padStart(2, "0")}`)
    );
    applyLegReasonQualityToPick(leg, logs, [leg]);
    expect(leg.reasons.some((r) => r.text.includes("Anunoby out → Hart"))).toBe(true);
    expect(leg.tags).toContain("playbook:R4");
    expect(leg.reasons[0]?.text).toMatch(/^Projects /);
  });
});