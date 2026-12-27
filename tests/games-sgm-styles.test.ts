import { describe, expect, it } from "vitest";
import type { PickLeg, SlateGame } from "../lib/types";
import {
  comboMeetsUnderTwoCap,
  isHighProbSgmLeg,
  qualifiesValueStyleSgmLeg,
  sgmStyleBandRules,
} from "../lib/games-sgm-style";
import { GAMES_SGM_PRESETS } from "../lib/games-sgm-presets";
import {
  gamesTabRulesForStyle,
  pickBestGamesTabSgmCombo,
  GAMES_TAB_SGM_RULES,
} from "../lib/games-tab-sgm";
import { buildGameSgmCard, isGameSgmCard } from "../lib/game-sgm-builder";
import { gameSgmRulesForFilter } from "../lib/games-sgm";
import { freezeGamesSgms } from "../lib/games-sgm-freeze";
import { settleGamesSgms } from "../lib/games-sgm-freeze";

const game: SlateGame = {
  id: "g1",
  startTime: "2026-11-25T10:00:00Z",
  startTimeSydney: "9:00 pm",
  homeTeam: "Boston Celtics",
  awayTeam: "Brooklyn Nets",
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
  line = 15,
  playerId = id,
  team = "BOS"
): PickLeg {
  const fair = 1 / p;
  return {
    id,
    gameId: "g1",
    playerId,
    playerName: id,
    market,
    line,
    probability: p,
    fairPrice: fair,
    takeAt: fair * 1.08,
    starterEligible: true,
    starter: true,
    tags,
    team,
    opponent: team === "BOS" ? "BKN" : "BOS",
    headshotUrl: "",
    reasons: [{ type: "form", text: "7/10 at this line" }],
    recentTenVsLine: Array(10).fill("hit"),
    bookiePrices: { Sportsbet: price, Ladbrokes: price },
    bestBookie: "Sportsbet",
    bestPrice: price,
  } as PickLeg;
}

describe("Games SGM styles", () => {
  it("Value 50+ allows at most 5 legs and 1 under $2", () => {
    const band = sgmStyleBandRules({ label: "50+" }, "value");
    expect(band).toEqual({ minLegs: 3, maxLegs: 5, maxUnderTwo: 1 });
  });

  it("rejects $2+ non-Value legs in Value style", () => {
    const hpOnly = leg("hp", 2.02, 0.75, ["High probability"]);
    hpOnly.fairPrice = 1.95;
    hpOnly.takeAt = 2.11;
    expect(qualifiesValueStyleSgmLeg(hpOnly, "Sportsbet")).toBe(false);
    const valued = leg("v", 2.1, 0.65, ["Value"]);
    valued.fairPrice = 1.9;
    valued.takeAt = 2.05;
    expect(qualifiesValueStyleSgmLeg(valued, "Sportsbet")).toBe(true);
  });

  it("HP style rejects non-HP legs", () => {
    const lowP = leg("low", 1.5, 0.6);
    expect(isHighProbSgmLeg(lowP, "Sportsbet")).toBe(false);
    const hp = leg("hp", 1.5, 0.75, ["High probability"]);
    expect(isHighProbSgmLeg(hp, "Sportsbet")).toBe(true);
  });

  it("Value style combo respects under-$2 cap", () => {
    // Step 7: legsClash blocks cross-team reb vs opp pts/ast in same-game SGM.
    const pool = [
      leg("a", 1.55, 0.74, ["High probability"], "pts", 15, "pa"),
      leg("b", 2.25, 0.62, ["Value"], "reb", 6, "pb"),
      leg("c", 2.3, 0.61, ["Value"], "ast", 5, "pc"),
    ];
    pool[1].fairPrice = 1.95;
    pool[1].takeAt = 2.1;
    pool[2].fairPrice = 1.98;
    pool[2].takeAt = 2.14;
    const rules = gamesTabRulesForStyle(
      GAMES_TAB_SGM_RULES,
      sgmStyleBandRules({ label: "4–10" }, "value"),
      "value"
    );
    const combo = pickBestGamesTabSgmCombo(pool, "Sportsbet", pool, 4, 10, rules);
    expect(combo).not.toBeNull();
    expect(combo!.legs.length).toBeLessThanOrEqual(4);
    expect(comboMeetsUnderTwoCap(combo!.legs, "Sportsbet", pool, 1)).toBe(true);
  });

  it("freeze and settle carry style separately", () => {
    const picks = [
      leg("a", 1.55, 0.74, ["High probability"], "pts", 15, "pa"),
      leg("b", 1.6, 0.73, ["High probability"], "reb", 6, "pb"),
      leg("c", 2.05, 0.66, ["Value"], "ast", 5, "pc"),
    ];
    picks[2].fairPrice = 1.85;
    picks[2].takeAt = 2;
    const frozen = freezeGamesSgms([game], picks);
    const styles = new Set(frozen.bets.map((b) => b.style));
    expect(styles.has("value")).toBe(true);
    expect(styles.has("highProbability")).toBe(true);
    const settled = settleGamesSgms("2026-11-28", frozen, new Map());
    expect(settled.some((r) => r.style === "value")).toBe(true);
    expect(settled.some((r) => r.style === "highProbability")).toBe(true);
  });

  it("builder uses style rules from filter", () => {
    const rules = gameSgmRulesForFilter(50, Number.POSITIVE_INFINITY, false, "value");
    const picks = Array.from({ length: 6 }, (_, i) =>
      leg(`l${i}`, i < 2 ? 1.5 : 2.2, 0.7, i < 2 ? ["High probability"] : ["Value"])
    );
    for (const p of picks) {
      if (p.bestPrice! >= 2) {
        p.fairPrice = 1.9;
        p.takeAt = 2.05;
      }
    }
    const built = buildGameSgmCard(game, picks, 50, Number.POSITIVE_INFINITY, undefined, picks, rules);
    if (isGameSgmCard(built)) {
      expect(built.legs.length).toBeLessThanOrEqual(5);
      expect(comboMeetsUnderTwoCap(built.legs, built.bestBookie, picks, 1)).toBe(true);
    }
  });
});