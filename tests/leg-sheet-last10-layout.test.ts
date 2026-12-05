import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import path from "path";
import { lastTenOpponentAbbrevs, opponentAbbrevForGameLog } from "../lib/leg-history";
import type { PlayerGameLog } from "../lib/types";

const legSheet = readFileSync(
  path.join(process.cwd(), "src/components/LegSheet.tsx"),
  "utf8"
);

describe("leg sheet last 10 layout", () => {
  it("labels Last 10 with opponent abbrevs and dates above the bars", () => {
    expect(legSheet).toContain("leg-last10-labels");
    expect(legSheet).toMatch(/leg-last10-labels[\s\S]*BAR_AREA_PX/);
    expect(legSheet).toContain("lastTenOpponentAbbrevs");
    expect(legSheet).toContain("lastTenGameDates");
  });

  it("opponent abbrevs from game logs use @ for away", () => {
    const logs: PlayerGameLog[] = [
      {
        gameId: "1",
        date: "2026-11-29",
        minutes: 30,
        pts: 20,
        reb: 5,
        ast: 3,
        threes: 1,
        opponent: "Boston Celtics",
        isHome: false,
      },
      {
        gameId: "2",
        date: "2026-11-28",
        minutes: 28,
        pts: 18,
        reb: 4,
        ast: 2,
        threes: 0,
        opponent: "Memphis Grizzlies",
        isHome: true,
      },
    ];
    expect(lastTenOpponentAbbrevs(logs)).toEqual(["@BOS", "MEM"]);
    expect(opponentAbbrevForGameLog(logs[0]!)).toBe("@BOS");
    logs.forEach((g, i) => {
      const row = lastTenOpponentAbbrevs([g])[0]!;
      expect(row.length).toBeGreaterThan(0);
      expect(row).not.toBe("?");
    });
  });
});