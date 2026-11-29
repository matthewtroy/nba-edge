import { describe, expect, it, afterEach } from "vitest";
import {
  formatQ1MarketsAdminNote,
  q1MarketsFromProbe,
  summarizeEventMarketProbe,
} from "../lib/odds-market-probe";
import {
  oddsMarketsForEventPull,
  resetPullSessionQ1Markets,
  setPullSessionQ1Markets,
} from "../lib/odds-coverage";
import { oddsApiMarketToLeg } from "../lib/odds";

afterEach(() => {
  resetPullSessionQ1Markets();
});

describe("Q1 probe pipeline flags", () => {
  it("enables Q1 markets when AU bookie returns q1 props", () => {
    const rows = summarizeEventMarketProbe({
      bookmakers: [
        {
          title: "Sportsbet",
          markets: [
            {
              key: "player_points_q1",
              outcomes: [{ name: "Over", description: "Player" }],
            },
          ],
        },
      ],
    });
    const q1 = q1MarketsFromProbe(rows);
    expect(q1.enabled).toBe(true);
    expect(q1.markets).toContain("player_points_q1");
    setPullSessionQ1Markets(q1.markets);
    expect(oddsMarketsForEventPull()).toContain("player_points_q1");
    expect(formatQ1MarketsAdminNote(true, q1.bookies)).toBe(
      "Q1 markets: on (Sportsbet)"
    );
  });

  it("skips Q1 when probe has no AU bookie", () => {
    const rows = summarizeEventMarketProbe({
      bookmakers: [
        {
          title: "bet365",
          markets: [
            {
              key: "player_points_q1",
              outcomes: [{ name: "Over" }],
            },
          ],
        },
      ],
    });
    const q1 = q1MarketsFromProbe(rows);
    expect(q1.enabled).toBe(false);
    expect(formatQ1MarketsAdminNote(false, [])).toBe(
      "Q1 markets: off: no AU bookie"
    );
  });

  it("maps q1 API keys to model markets", () => {
    expect(oddsApiMarketToLeg("player_points_q1")).toBe("q1pts");
    expect(oddsApiMarketToLeg("player_rebounds_q1")).toBe("q1reb");
    expect(oddsApiMarketToLeg("player_assists_q1")).toBe("q1ast");
  });
});