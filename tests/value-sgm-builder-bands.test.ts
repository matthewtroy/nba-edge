import { describe, expect, it } from "vitest";
import type { PickLeg } from "../lib/types";
import {
  comboMeetsUnderTwoCap,
  sortValueSgmComboPool,
  valueSgmComboScore,
  valueSgmMaxLegPrice,
} from "../lib/games-sgm-style";
import { buildGameSgmCard, isGameSgmCard } from "../lib/game-sgm-builder";
import type { SlateGame } from "../lib/types";
import { gameSgmRulesForFilter } from "../lib/games-sgm";
import path from "node:path";
import { existsSync, readFileSync } from "node:fs";
import { freezeGamesSgms } from "../lib/games-sgm-freeze";
import type { SlateGame as Slate } from "../lib/types";
import { filterPicksWithSupportiveReasons } from "../lib/picks-supportive-filter";
import { fixtureSlateDir } from "./public-data-fixture";

const game: SlateGame = {
  id: "g1",
  startTime: "2026-11-28T10:00:00Z",
  startTimeSydney: "9:00 pm",
  homeTeam: "Indiana Pacers",
  awayTeam: "Philadelphia 76ers",
  homeTeamId: "h1",
  awayTeamId: "a1",
  homeB2B: false,
  awayB2B: false,
  status: "pre",
};

function leg(
  id: string,
  price: number,
  p: number,
  tags: string[] = [],
  market: PickLeg["market"] = "pts",
  line = 20
): PickLeg {
  const fair = 1 / p;
  return {
    id,
    gameId: "g1",
    playerId: id,
    playerName: id,
    market,
    line,
    probability: p,
    fairPrice: fair,
    takeAt: Math.round(fair * 1.08 * 100) / 100,
    starterEligible: true,
    starter: true,
    tags,
    team: "PHI",
    opponent: "IND",
    headshotUrl: "",
    reasons: [{ type: "form", text: "7/10 at this line" }],
    recentTenVsLine: Array(10).fill("hit"),
    bookiePrices: { Ladbrokes: price, Sportsbet: price },
    bestBookie: "Ladbrokes",
    bestPrice: price,
  } as PickLeg;
}

describe("Value SGM builder bands", () => {
  it("raises per-leg ceiling for wider bookie-total bands", () => {
    expect(valueSgmMaxLegPrice(1.5, 4)).toBe(2.5);
    expect(valueSgmMaxLegPrice(50, Number.POSITIVE_INFINITY)).toBe(8);
  });

  it("builds 50+ from three $2+ Value legs plus one sub-$2", () => {
    const pool = [
      leg("a", 3.8, 0.42, ["Value"], "pts", 25),
      leg("b", 3.2, 0.48, ["Value"], "reb", 10),
      leg("c", 2.6, 0.52, ["Value"], "ast", 7),
      leg("d", 1.75, 0.74, ["High probability"], "pts", 10),
    ];
    for (const p of pool.slice(0, 3)) {
      p.fairPrice = 2.1;
      p.takeAt = 2.27;
    }
    const rules = gameSgmRulesForFilter(50, Number.POSITIVE_INFINITY, false, "value");
    const built = buildGameSgmCard(
      game,
      pool,
      50,
      Number.POSITIVE_INFINITY,
      undefined,
      pool,
      rules
    );
    expect(isGameSgmCard(built)).toBe(true);
    if (isGameSgmCard(built)) {
      expect(built.bestTotal).toBeGreaterThanOrEqual(50);
      expect(built.legs.length).toBeLessThanOrEqual(5);
      expect(comboMeetsUnderTwoCap(built.legs, built.bestBookie, pool, 1)).toBe(
        true
      );
      const valueTwoPlus = built.legs.filter(
        (l) => (l.bookiePrices?.Ladbrokes ?? 0) + 1e-9 >= 2
      );
      expect(valueTwoPlus.length).toBeGreaterThanOrEqual(3);
    }
  });

  it("ranks higher-priced Value legs ahead of probability for combo search", () => {
    const pool = [
      leg("low", 1.55, 0.8, ["High probability"]),
      leg("mid", 2.1, 0.55, ["Value"]),
      leg("high", 3.2, 0.45, ["Value"]),
    ];
    pool[1].fairPrice = 1.9;
    pool[1].takeAt = 2.05;
    pool[2].fairPrice = 2.1;
    pool[2].takeAt = 2.27;
    const sorted = sortValueSgmComboPool(pool, "Ladbrokes", pool);
    expect(sorted[0].id).toBe("high");
  });

  it("valueSgmComboScore prefers tighter totals at 50+", () => {
    const legs = [leg("a", 2, 0.5), leg("b", 2, 0.5)];
    const low = valueSgmComboScore(legs, 55, 50);
    const high = valueSgmComboScore(legs, 400, 50);
    expect(low).toBeGreaterThan(high);
  });

  const slateDataRoot =
    process.env.PIPELINE_DATA_ROOT ??
    (existsSync(path.join(fixtureSlateDir("2026-11-28"), "slate.json"))
      ? fixtureSlateDir("2026-11-28")
      : "");

  it.skipIf(!slateDataRoot)(
    "2026-11-28 Value 50+ builds at least eight of eleven games",
    () => {
      const slate: Slate[] = JSON.parse(
        readFileSync(`${slateDataRoot}/slate.json`, "utf8")
      );
      const picks = filterPicksWithSupportiveReasons(
        JSON.parse(readFileSync(`${slateDataRoot}/picks.json`, "utf8"))
      );
      const frozen = freezeGamesSgms(slate, picks);
      const built = frozen.bets.filter(
        (b) => b.filter === "50+" && b.style === "value"
      );
      expect(built.length).toBeGreaterThanOrEqual(8);
      for (const bet of built) {
        expect(comboMeetsUnderTwoCap(
          bet.legs
            .map((id) => picks.find((p) => p.id === id))
            .filter(Boolean) as PickLeg[],
          bet.bookie,
          picks,
          1
        )).toBe(true);
        expect(bet.total).toBeGreaterThanOrEqual(50);
      }
    }
  );
});