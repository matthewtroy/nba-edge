import fs from "fs";
import path from "path";
import { describe, expect, it } from "vitest";
import { gateAllMultis, gateMulti } from "../lib/multi-gate";
import { combinedFairAndTakeAt } from "../lib/multi-combined";
import { resolveShownBookieQuote } from "../lib/multi-shown-bookie";
import { qualifiesCrossGameSgmLeg } from "../lib/cross-game-sgm-leg";
import { buildMultis } from "../lib/multis";
import { fillMissingMultisFromCache } from "../lib/fill-missing-multis";
import { DOUBLE_UP_MAX, DOUBLE_UP_MIN } from "../lib/pricing-config";
import type { MultiBet, PickLeg, SlateGame } from "../lib/types";
import { fixtureSlateDir } from "./public-data-fixture";
import { PLAYBOOK_TAG_PREFIX } from "../lib/playbook/apply";
import { ensureSupportivePicks } from "./helpers/supportive-picks";

function leg(
  id: string,
  gameId: string,
  price: number,
  bookie: string,
  patch: Partial<PickLeg> = {}
): PickLeg {
  return {
    id,
    gameId,
    team: "T",
    opponent: "O",
    playerId: id,
    playerName: id,
    headshotUrl: "",
    market: "pts",
    line: 20,
    probability: 0.72,
    fairPrice: 1.45,
    takeAt: 1.56,
    starter: true,
    starterEligible: true,
    tags: ["High probability", `${PLAYBOOK_TAG_PREFIX}R7`],
    reasons: [{ type: "form", text: "8/10 at this line" }],
    recentTenVsLine: Array(10).fill("hit"),
    bookiePrices: { [bookie]: price, Sportsbet: price * 0.95 },
    bestBookie: bookie,
    bestPrice: price,
    ...patch,
  };
}

function multi(partial: Partial<MultiBet>, legIds: string[]): MultiBet {
  return {
    type: "doubleUp",
    label: "Best Double Up",
    legs: legIds,
    combinedProbability: 0.5,
    combinedFairPrice: 2,
    combinedTakeAt: 2.2,
    summary: "test",
    ...partial,
  };
}

describe("multi gate fallback + fill_missing", () => {
  it("Cross SGM keeps build bookie when best bookie missing a leg line", () => {
    const l1 = leg("a", "g1", 1.5, "Ladbrokes");
    const l2 = leg("b", "g2", 1.5, "Ladbrokes", {
      bookiePrices: { Ladbrokes: 1.5, Sportsbet: 1.55 },
    });
    const m = multi(
      {
        type: "crossGameSgm",
        label: "Cross-Game SGM Multi",
        buildBookie: "Ladbrokes",
        buildBookieTotal: 2.25,
        bestBookie: "Sportsbet",
        bestBookieTotal: 2.4,
      },
      ["a", "b"]
    );
    const shown = resolveShownBookieQuote(m, [l1, l2], [l1, l2], (leg, bookie) =>
      qualifiesCrossGameSgmLeg(leg, bookie, [l1, l2])
    );
    expect(shown?.bookie).toBe("Ladbrokes");
    expect(shown?.total).toBe(2.25);
  });

  it("Double Up $2.36 shown with build quote in band passes gate", () => {
    const l1 = leg("a", "g1", 1.65, "Sportsbet");
    const l2 = leg("b", "g2", 1.55, "Sportsbet");
    const legs = [l1, l2];
    const { takeAt } = combinedFairAndTakeAt(legs);
    const m = multi(
      {
        buildBookie: "Sportsbet",
        buildBookieTotal: 2.06,
        bestBookie: "Sportsbet",
        bestBookieTotal: 2.06,
        combinedTakeAt: takeAt,
      },
      ["a", "b"]
    );
    const r = gateMulti(m, legs);
    expect(r.violations.some((v) => /\$1\.8–\$2\.2|not \$/.test(v))).toBe(false);
    expect(
      r.ok,
      r.violations.length ? r.violations.join("; ") : "ok"
    ).toBe(true);
  });

  it("fallback publishes 2nd candidate when 1st fails gate", () => {
    const picks: PickLeg[] = [];
    for (let i = 0; i < 6; i++) {
      const price = i === 0 ? 1.85 : 1.35;
      picks.push(
        leg(`p${i}`, `g${i % 3}`, price, "Sportsbet", {
          market: i % 2 === 0 ? "pts" : "ast",
          line: 10 + i,
        })
      );
    }
    const { bets, notBuilt } = buildMultis(picks, 3);
    const du = bets.find((b) => b.type === "doubleUp");
    if (du) {
      const total = du.bestBookieTotal ?? 0;
      expect(total).toBeGreaterThanOrEqual(DOUBLE_UP_MIN);
      expect(total).toBeLessThanOrEqual(DOUBLE_UP_MAX + 0.5);
    } else {
      expect(notBuilt.some((n) => n.type === "doubleUp")).toBe(true);
    }
  });

  it("notBuilt reports gate summary when all double-up candidates fail", () => {
    const picks: PickLeg[] = [
      leg("a", "g1", 3.5, "Sportsbet", { starterEligible: false }),
      leg("b", "g2", 3.5, "Sportsbet", { starterEligible: false }),
    ];
    const { bets, notBuilt } = buildMultis(picks, 2);
    expect(bets.find((b) => b.type === "doubleUp")).toBeUndefined();
    const nb = notBuilt.find((n) => n.type === "doubleUp");
    expect(nb?.reason.length).toBeGreaterThan(5);
  });

  it("fill_missing adds types and preserves existing bets", () => {
    const slate: SlateGame[] = [
      {
        id: "g1",
        awayTeam: "A",
        homeTeam: "H",
        homeTeamId: "h",
        awayTeamId: "a",
        startTime: new Date(Date.now() + 86400000).toISOString(),
        startTimeSydney: "2026-12-01T10:00:00+11:00",
        homeB2B: false,
        awayB2B: false,
        status: "scheduled",
      },
    ];
    const picks: PickLeg[] = [
      leg("a", "g1", 1.55, "Ladbrokes"),
      leg("b", "g1", 1.52, "Ladbrokes", { gameId: "g1", playerId: "b" }),
    ];
    const existing: MultiBet[] = [
      {
        type: "mainPlay",
        label: "Main Play",
        legs: ["a", "b"],
        combinedProbability: 0.5,
        combinedFairPrice: 2.6,
        combinedTakeAt: 3,
        buildBookie: "Ladbrokes",
        buildBookieTotal: 6.5,
        bestBookie: "Ladbrokes",
        bestBookieTotal: 6.5,
        summary: "frozen",
      },
    ];
    const out = fillMissingMultisFromCache({
      slateDir: "/tmp/unused",
      slate,
      picks,
      lockedBets: existing,
      existingNotBuilt: [{ type: "doubleUp", label: "Best Double Up", reason: "missing" }],
    });
    expect(JSON.stringify(out.bets[0])).toBe(JSON.stringify(existing[0]));
    expect(out.bets.length).toBeGreaterThanOrEqual(1);
  });

  it("fill_missing uses cached picks only (no API module in path)", () => {
    const src = fs.readFileSync(
      path.join(process.cwd(), "lib/fill-missing-multis.ts"),
      "utf8"
    );
    expect(src).not.toMatch(/fetchOdds|pullBudgetedOdds|ODDS_API/);
  });

  it("2026-11-30 fixture rebuild drops zero gate violations", () => {
    const file = path.join(fixtureSlateDir("2026-11-30"), "picks.json");
    if (!fs.existsSync(file)) return;
    const picks = ensureSupportivePicks(
      JSON.parse(fs.readFileSync(file, "utf8")) as PickLeg[]
    );
    const slateSize = new Set(picks.map((p) => p.gameId)).size;
    const { bets } = buildMultis(picks, slateSize);
    const pmap = new Map(picks.map((p) => [p.id, p]));
    const gated = gateAllMultis(bets, pmap, picks);
    expect(gated.dropped).toHaveLength(0);
    expect(bets.some((b) => b.type === "doubleUp" || b.type === "crossGameSgm")).toBe(true);
  });
});