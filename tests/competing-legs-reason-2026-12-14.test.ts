import { describe, expect, it } from "vitest";
import type { PickLeg } from "../lib/types";
import { sameGameSgmHasClash, sameGameSgmLegsClash } from "../lib/clash";
import { pickSameGameLegSubsetResolved } from "../lib/same-game-leg-resolve";
import {
  injuryHeadlineMatchesMarket,
  orderedInjuryReasonTexts,
} from "../lib/injury-reason";
import { legRowReasonLines } from "../lib/leg-row-reasons";
import { beneficiaryHeadlineForMarket } from "../lib/injury-split-beneficiaries";

function rebLeg(
  id: string,
  playerId: string,
  name: string,
  line: number,
  rebAvg: number
): PickLeg {
  return {
    id,
    gameId: "okc-phx",
    team: "Oklahoma City Thunder",
    opponent: "Phoenix Suns",
    playerId,
    playerName: name,
    headshotUrl: "",
    market: "reb",
    line,
    probability: 0.7,
    fairPrice: 1.4,
    takeAt: 1.5,
    tags: [],
    reasons: [],
    bestPrice: 1.55,
    seasonAvg: { pts: 10, reb: rebAvg, ast: 2, threes: 0 },
  };
}

describe("competing teammate reb legs (2026-12-14)", () => {
  const hart = rebLeg("4222252-reb-10", "4222252", "Isaiah Hartenstein", 10, 11.5);
  const mara = rebLeg("mara-reb-6", "mara", "Aday Mara", 6, 7.2);

  it("sameGameSgmLegsClash rejects Hartenstein reb + Mara reb", () => {
    expect(sameGameSgmLegsClash(hart, mara)).toBe(true);
  });

  it("SGM subset search never returns both competing rebounders", () => {
    const ast = rebLeg("wing-ast-5", "guy", "Wing Ast", 5, 4);
    ast.market = "ast";
    const pool = [hart, mara, ast];
    const chosen = pickSameGameLegSubsetResolved(pool, 2, 3, 1.3);
    expect(chosen).not.toBeNull();
    const ids = chosen!.map((l) => l.playerId);
    expect(ids.includes("4222252") && ids.includes("mara")).toBe(false);
  });

  it("sameGameSgmHasClash flags combos with both", () => {
    expect(sameGameSgmHasClash([hart, mara])).toBe(true);
  });
});

describe("market-matched injury headlines", () => {
  const rebHeadline =
    "Williams out → Hartenstein 11.7 reb in 20 games without him (vs 9.0 avg), 27 min";
  const ptsHeadline =
    "Williams out → Hartenstein 14.2 pts in 20 games without him (vs 11.0 avg), 27 min";

  it("reb leg headline matches reb absence sample", () => {
    expect(injuryHeadlineMatchesMarket(rebHeadline, "reb")).toBe(true);
    expect(injuryHeadlineMatchesMarket(ptsHeadline, "reb")).toBe(false);
  });

  it("ordered injury lines lead with market stat", () => {
    const ordered = orderedInjuryReasonTexts(
      [rebHeadline, ptsHeadline, "Holmgren out: +4.2 pts"],
      "reb"
    );
    expect(ordered[0]).toBe(rebHeadline);
    expect(ordered.some((l) => l.startsWith("also:"))).toBe(true);
  });

  it("reb Main Play leg rows show reb headline first", () => {
    const leg: PickLeg = {
      id: "4222252-reb-10",
      gameId: "g",
      team: "OKC",
      opponent: "PHX",
      playerId: "4222252",
      playerName: "Isaiah Hartenstein",
      headshotUrl: "",
      market: "reb",
      line: 10,
      probability: 0.75,
      fairPrice: 1.35,
      takeAt: 1.45,
      tags: ["playbook:R2"],
      reasonLine: ptsHeadline,
      reasons: [
        { type: "injury", text: ptsHeadline },
        { type: "injury", text: rebHeadline },
        { type: "matchup", text: "Suns rank #3 in allowing reb to centers (avg. 12.5)" },
      ],
    };
    const rows = legRowReasonLines(leg);
    expect(rows[0]!.text).toMatch(/reb in 20 games/);
    expect(rows[0]!.text).not.toMatch(/\d+\.\d+ pts in/);
  });
});

describe("beneficiary stamp uses per-market headline", () => {
  it("ast leg gets ast headline not pts tab ranking", () => {
    const ev = {
      beneficiaryId: "d",
      beneficiaryName: "Dieng",
      absentIds: ["a"],
      absentLabel: "Kuzma",
      without: [
        {
          gameId: "1",
          date: "2026-12-01",
          minutes: 28,
          pts: 18,
          reb: 6,
          ast: 5,
          threes: 1,
        },
        {
          gameId: "2",
          date: "2026-12-03",
          minutes: 30,
          pts: 20,
          reb: 7,
          ast: 6,
          threes: 0,
        },
        {
          gameId: "3",
          date: "2026-12-05",
          minutes: 26,
          pts: 16,
          reb: 5,
          ast: 4,
          threes: 1,
        },
      ],
      withBaseline: [
        {
          gameId: "4",
          date: "2026-11-29",
          minutes: 22,
          pts: 10,
          reb: 4,
          ast: 2,
          threes: 0,
        },
        {
          gameId: "5",
          date: "2026-11-27",
          minutes: 24,
          pts: 11,
          reb: 5,
          ast: 2,
          threes: 0,
        },
        {
          gameId: "6",
          date: "2026-11-25",
          minutes: 20,
          pts: 9,
          reb: 3,
          ast: 1,
          threes: 0,
        },
      ],
      roleChange: false,
      sampleGames: 3,
      compactLine: "Dieng: +6 pts, +3 ast (3g)",
      headlineLine: "Kuzma out → Dieng 18.0 pts in 3 games without him (vs 10.0 avg), 28 min",
      rankingStat: "pts" as const,
      rankRelativeLift: 0.8,
      markets: ["pts", "ast"] as Array<"pts" | "ast" | "reb" | "3pm" | "minutes">,
    };
    const astHeadline = beneficiaryHeadlineForMarket(ev, "ast");
    expect(astHeadline).toMatch(/ast in 3 games/);
    expect(astHeadline).not.toMatch(/pts in/);
    const ptsHeadline = beneficiaryHeadlineForMarket(ev, "pts");
    expect(ptsHeadline).toMatch(/pts in 3 games/);
  });
});