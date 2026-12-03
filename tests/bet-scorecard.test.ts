import fs from "fs";
import os from "os";
import path from "path";
import { describe, expect, it } from "vitest";
import {
  betCloseMath,
  betClvFromCombined,
  buildBetScorecard,
  priceProduct,
  renderBetScorecardMarkdown,
  settleScorecardBet,
  type ScorecardBet,
  type ScorecardLeg,
} from "../lib/bet-scorecard";
import { loadScorecardBets } from "../lib/bet-scorecard-load";

function leg(partial: Partial<ScorecardLeg> & Pick<ScorecardLeg, "id">): ScorecardLeg {
  return {
    playerName: partial.id,
    market: "pts",
    line: 20,
    fairAtPublish: 2,
    publishPrice: 2,
    result: "won",
    ...partial,
  };
}

function bet(partial: Partial<ScorecardBet> & Pick<ScorecardBet, "legs">): ScorecardBet {
  return {
    slateDate: "2026-12-01",
    source: "official",
    type: "mainPlay",
    label: "Main Play",
    bookie: "Sportsbet",
    stake: 1,
    shownPrice: priceProduct(partial.legs.map((l) => l.publishPrice)),
    ...partial,
  };
}

describe("bet scorecard", () => {
  it("combined CLV for a 3-leg multi is publish product over close product minus 1", () => {
    const row = bet({
      legs: [
        leg({ id: "a", publishPrice: 1.9, finalClose: { price: 1.7 } }),
        leg({ id: "b", publishPrice: 2.1, finalClose: { price: 2.0 } }),
        leg({ id: "c", publishPrice: 1.8, finalClose: { price: 1.9 } }),
      ],
    });
    const publish = 1.9 * 2.1 * 1.8;
    const close = 1.7 * 2.0 * 1.9;
    const math = betCloseMath(row);
    expect(math.publishCombined).toBeCloseTo(publish, 6);
    expect(math.closeCombined).toBeCloseTo(close, 6);
    expect(math.clv).toBeCloseTo(betClvFromCombined(publish, close), 6);
    expect(math.closeSource).toBe("final");
  });

  it("a void leg reduces the multi to the product of the legs that stood", () => {
    const row = bet({
      stake: 1,
      legs: [
        leg({ id: "a", publishPrice: 2, result: "won" }),
        leg({ id: "b", publishPrice: 2, result: "won" }),
        leg({ id: "c", publishPrice: 2, result: "void" }),
      ],
    });
    const settled = settleScorecardBet(row);
    expect(settled.result).toBe("won");
    expect(settled.settledPrice).toBeCloseTo(4, 6);
    expect(settled.profit).toBeCloseTo(3, 6);
  });

  it("a suspect close is excluded from the mean and counted", () => {
    const clean = bet({
      slateDate: "2026-12-03",
      legs: [
        leg({
          id: "ok",
          publishPrice: 2,
          finalClose: { price: 1.8 },
          otherBookieClosePrices: [1.75, 1.82, 1.79],
          result: "won",
        }),
      ],
    });
    const suspect = bet({
      slateDate: "2026-12-03",
      legs: [
        leg({
          id: "bad",
          publishPrice: 2.4,
          finalClose: { price: 2.4 },
          otherBookieClosePrices: [1.4, 1.42, 1.45],
          result: "lost",
        }),
      ],
    });
    const lineMismatch = bet({
      slateDate: "2026-12-03",
      legs: [
        leg({
          id: "line",
          publishPrice: 1.9,
          line: 20.5,
          closeLine: 21.5,
          finalClose: { price: 1.85 },
          result: "won",
        }),
      ],
    });
    const card = buildBetScorecard([clean, suspect, lineMismatch], new Date("2026-12-04T12:00:00.000Z"));
    const overall = card.windows.find((w) => w.id === "all")?.rows.find((r) => r.type === "Overall");
    expect(overall?.suspectCloses).toBe(2);
    expect(overall?.excludedFromMeans).toBe(2);
    expect(overall?.meanBetClv).toBeCloseTo(2 / 1.8 - 1, 6);
  });

  it("falls back to the early close and says so", () => {
    const row = bet({
      legs: [leg({ id: "e", publishPrice: 2, earlyClose: { price: 1.8 } })],
    });
    const math = betCloseMath(row);
    expect(math.closeSource).toBe("early");
    expect(math.clv).toBeCloseTo(2 / 1.8 - 1, 6);
    const card = buildBetScorecard([row], new Date("2026-12-04T12:00:00.000Z"));
    const md = renderBetScorecardMarkdown(card);
    expect(md).toContain("early close");
  });

  it("splits Main Play legs over fair and under fair at publish", () => {
    const row = bet({
      slateDate: "2026-12-03",
      legs: [
        leg({
          id: "over",
          publishPrice: 2.2,
          fairAtPublish: 1.9,
          finalClose: { price: 2 },
          result: "won",
        }),
        leg({
          id: "under",
          publishPrice: 1.7,
          fairAtPublish: 2,
          finalClose: { price: 1.8 },
          result: "lost",
        }),
      ],
    });
    const card = buildBetScorecard([row], new Date("2026-12-04T12:00:00.000Z"));
    const split = card.mainPlayFairSplit.find((s) => s.window === "All")?.rows ?? [];
    const over = split.find((r) => r.side === "Over fair");
    const under = split.find((r) => r.side === "Under fair");
    expect(over?.legs).toBe(1);
    expect(under?.legs).toBe(1);
    expect(over?.hitRate).toBe(1);
    expect(under?.hitRate).toBe(0);
    expect(over?.meanClv).toBeCloseTo(2.2 / 2 - 1, 6);
    expect(under?.roi).toBeCloseTo(-1, 6);
  });

  it("labels a draft-only slate as draft", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "scorecard-"));
    const slate = path.join(dir, "2026-12-02");
    fs.mkdirSync(slate, { recursive: true });
    fs.writeFileSync(
      path.join(slate, "multis.json"),
      JSON.stringify({
        bets: [
          {
            type: "mainPlay",
            label: "Main Play",
            legs: ["a", "b", "c"],
            combinedProbability: 0.2,
            combinedFairPrice: 6,
            combinedTakeAt: 6,
            bestBookie: "TAB",
            bestBookieTotal: 5.4,
            summary: "draft",
            stakeUnits: 1,
          },
        ],
        notBuilt: [],
      })
    );
    const loaded = loadScorecardBets(dir);
    expect(loaded).toHaveLength(1);
    expect(loaded[0]?.source).toBe("draft");
    const card = buildBetScorecard(loaded, new Date("2026-12-04T12:00:00.000Z"));
    const md = renderBetScorecardMarkdown(card);
    expect(md).toContain("Main Play (draft)");
    expect(card.draftBets).toBe(1);
  });
});
