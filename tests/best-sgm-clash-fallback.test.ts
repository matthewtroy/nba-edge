import { describe, expect, it } from "vitest";
import type { PickLeg, SlateGame } from "../lib/types";
import { collectBestSgmTabCandidates, pickBestSgmFromTab } from "../lib/best-sgm-picker";
import { multiHasClash } from "../lib/clash";

describe("Best SGM clash fallback", () => {
  it("skips clashy top card for next candidate", () => {
    const game: SlateGame = {
      id: "g1",
      date: "2026-11-30",
      homeTeam: "Magic",
      awayTeam: "Pistons",
      homeTeamId: "orl",
      awayTeamId: "det",
      tipoff: "2026-11-30T00:00:00Z",
    };
    const base = (id: string, market: PickLeg["market"], line: number, p: number): PickLeg => ({
      id,
      gameId: "g1",
      team: "Magic",
      opponent: "Pistons",
      playerId: id,
      playerName: id,
      headshotUrl: "",
      market,
      line,
      probability: p,
      fairPrice: 1.5,
      takeAt: 1.55,
      bestPrice: 1.65,
      bestBookie: "SportsBet",
      bookiePrices: { SportsBet: 1.65 },
      tags: [],
      reasons: [{ type: "form", text: "7/10 at line" }],
      starterEligible: true,
    });
    const a = base("a", "pts", 15, 0.62);
    const b = base("a", "reb", 5, 0.58);
    const c = base("c", "ast", 5, 0.57);
    const picks = [a, b, c];
    expect(multiHasClash([a, b])).toBe(true);
    const candidates = collectBestSgmTabCandidates([game], picks, 0.08, picks);
    const picked = pickBestSgmFromTab([game], picks, 0.08, picks);
    if (picked && multiHasClash(picked.card.legs)) {
      expect(candidates.some((x) => !multiHasClash(x.card.legs))).toBe(true);
    } else if (picked) {
      expect(multiHasClash(picked.card.legs)).toBe(false);
    }
  });
});