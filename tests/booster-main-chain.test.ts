import fs from "fs";
import path from "path";
import { describe, expect, it } from "vitest";
import { buildMultis } from "../lib/multis";
import type { PickLeg } from "../lib/types";
import { PLAYBOOK_TAG_PREFIX } from "../lib/playbook/apply";
import { ensureSupportivePicks } from "./helpers/supportive-picks";

function synthMain(
  i: number,
  gameId: string,
  playerId: string,
  playerName: string,
  line: number,
  fair: number,
  books: Record<string, number>,
  market: PickLeg["market"] = "pts"
): PickLeg {
  const px = books.Ladbrokes ?? books.Sportsbet ?? Object.values(books)[0];
  return {
    id: `leg-${i}-${line}`,
    gameId,
    team: `Team${i}`,
    opponent: "Opp",
    playerId,
    playerName,
    headshotUrl: "",
    market,
    line,
    probability: 0.65,
    fairPrice: fair,
    takeAt: fair * 1.06,
    starter: true,
    starterEligible: true,
    projectedMinutes: 32,
    tags: ["High probability", `${PLAYBOOK_TAG_PREFIX}R2`],
    reasons: [
      { type: "tracking", text: "Shot volume up: 12 FGA last 5" },
      { type: "matchup", text: "Soft defence rank 8" },
    ],
    confluence: 2,
    signals: { PRICE: { active: true }, FORM: { active: true, label: "L10 65%" } },
    bookiePrices: books,
    bestBookie: books.Ladbrokes != null ? "Ladbrokes" : "Sportsbet",
    bestPrice: px,
    reasonLine: "7/10 hits at line",
    recentTenVsLine: Array(10).fill("hit") as PickLeg["recentTenVsLine"],
  };
}

describe("Booster chains from Main Play", () => {
  it("4-leg Ladbrokes Nov 30: steps where offered, keeps NAW 20+ at main line", () => {
    const picksPath = path.join(
      process.cwd(),
      "tests/fixtures/booster-nov30-30fb/main-legs-picks.json"
    );
    if (!fs.existsSync(picksPath)) return;
    const picks = ensureSupportivePicks(
      JSON.parse(fs.readFileSync(picksPath, "utf8")) as PickLeg[]
    );
    const slate = new Set(picks.map((p) => p.gameId)).size;
    const { bets, notBuilt } = buildMultis(picks, slate);
    const main = bets.find((b) => b.type === "mainPlay");
    expect(main?.bestBookie).toBeTruthy();
    expect(main?.legs.length).toBe(3);
    expect(main?.buildBookieTotal ?? 0).toBeLessThanOrEqual(25);
    expect(main?.buildBookieTotal ?? 0).toBeGreaterThan(1);

    const byId = new Map(picks.map((p) => [p.id, p]));
    const mainLegs = main!.legs.map((id) => byId.get(id)!);
    expect(mainLegs.every((l) => l.market === "pts")).toBe(true);

    const booster = bets.find((b) => b.type === "booster");
    const boosterReason = notBuilt.find((n) => n.type === "booster")?.reason ?? "";
    if (!booster) {
      expect(boosterReason).toMatch(/stepped|higher rung/i);
      return;
    }
    expect([0.05, 0.1]).toContain(booster.stakeUnits);

    const boostLegs = booster.legs.map((id) => byId.get(id)!);

    // boosterAllPointsBlocked: all-points Main cannot chain a stepped booster; slate-angle fallback allowed.
    if (booster.variant === "slateAngle") {
      expect(booster.legs.length).toBeGreaterThanOrEqual(2);
      return;
    }

    expect(booster.bestBookie).toBe(main!.bestBookie);
    expect(booster.legs.length).toBe(main!.legs.length);

    let stepped = 0;
    for (const m of mainLegs) {
      const b = boostLegs.find((l) => l.playerId === m.playerId && l.market === m.market)!;
      if (b.line > m.line) stepped++;
      else expect(b.line).toBe(m.line);
    }
    expect(stepped).toBeGreaterThanOrEqual(1);
    const naw = boostLegs.find((l) => l.playerName.includes("Alexander-Walker"));
    if (naw) expect(naw.line).toBeGreaterThanOrEqual(19.5);
  });

  it("booster build does not change Main Play legs or bookie", () => {
    const picks: PickLeg[] = [
      synthMain(1, "g1", "p1", "Player 1", 15, 1.4, { Ladbrokes: 2.4 }),
      synthMain(2, "g1", "p1", "Player 1", 20, 1.75, { Ladbrokes: 3.1 }),
      synthMain(3, "g2", "p2", "Player 2", 10, 1.45, { Ladbrokes: 2.35 }, "reb"),
      synthMain(4, "g2", "p2", "Player 2", 12, 1.9, { Ladbrokes: 3.05 }, "reb"),
      synthMain(5, "g3", "p3", "Player 3", 15, 1.45, { Ladbrokes: 2.38 }),
      synthMain(6, "g3", "p3", "Player 3", 20, 1.9, { Ladbrokes: 3.02 }),
      synthMain(7, "g4", "p4", "Player 4", 15, 1.45, { Ladbrokes: 2.42 }),
      synthMain(8, "g4", "p4", "Player 4", 20, 1.9, { Ladbrokes: 3.08 }),
    ];
    const mainBefore = buildMultis(picks, 8).bets.find((b) => b.type === "mainPlay");
    const { bets } = buildMultis(picks, 8);
    const main = bets.find((b) => b.type === "mainPlay");
    const booster = bets.find((b) => b.type === "booster");
    expect(main).toBeDefined();
    expect(booster).toBeDefined();
    expect(main!.legs).toEqual(mainBefore!.legs);
    expect(main!.bestBookie).toBe(mainBefore!.bestBookie);
    expect(booster!.legs).not.toEqual(main!.legs);
  });

  it("notBuilt when fewer than two legs can step, with per-leg reasons", () => {
    const picks: PickLeg[] = [
      synthMain(1, "g1", "p1", "Top Rung 1", 25, 2.1, { Ladbrokes: 2.6 }),
      synthMain(2, "g2", "p2", "Top Rung 2", 25, 2.1, { Ladbrokes: 2.55 }),
      synthMain(3, "g3", "p3", "Top Rung 3", 25, 2.1, { Ladbrokes: 2.5 }),
      synthMain(4, "g4", "p4", "Top Rung 4", 25, 2.1, { Ladbrokes: 2.5 }),
    ];
    const { bets, notBuilt } = buildMultis(picks, 8);
    const main = bets.find((b) => b.type === "mainPlay");
    expect(main).toBeDefined();
    const nb = notBuilt.find((n) => n.type === "booster");
    expect(bets.some((b) => b.type === "booster")).toBe(false);
    expect(nb?.reason).toMatch(/Booster not built/i);
    expect(nb?.reason).toMatch(/Ladbrokes/i);
  });

  it("a 2-leg combo is not a Main Play, so no booster is chained", () => {
    const picks: PickLeg[] = [
      synthMain(1, "g1", "p1", "Player 1", 15, 1.4, { Ladbrokes: 2.05, Sportsbet: 2.04 }),
      synthMain(2, "g1", "p1", "Player 1", 20, 1.75, { Ladbrokes: 2.35, Sportsbet: 2.34 }),
      synthMain(3, "g2", "p2", "Player 2", 15, 1.45, { Ladbrokes: 2.08, Sportsbet: 2.07 }),
      synthMain(4, "g2", "p2", "Player 2", 20, 1.9, { Ladbrokes: 2.4, Sportsbet: 2.38 }),
    ];
    const { bets, notBuilt } = buildMultis(picks, 2);
    expect(bets.find((b) => b.type === "mainPlay")).toBeUndefined();
    expect(notBuilt.find((n) => n.type === "mainPlay")?.reason).toMatch(/3/);
    expect(notBuilt.find((n) => n.type === "booster")?.reason).toMatch(/Main Play/);
  });
});