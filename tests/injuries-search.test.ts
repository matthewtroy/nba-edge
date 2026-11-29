import { describe, expect, it } from "vitest";
import type { InjuryEntry } from "../lib/types";
import type { InjuryTeamBlock } from "../lib/injuries-standalone";
import {
  filterInjuryBlocks,
  injuryStatusSortKey,
  sortInjuriesForDisplay,
} from "../lib/injuries-search";

function inj(name: string, status: InjuryEntry["status"]): InjuryEntry {
  return {
    playerId: name,
    playerName: name,
    teamId: "1",
    teamName: "Los Angeles Lakers",
    gameId: "g",
    status,
    source: "test",
    updatedAt: "",
  };
}

describe("injuries search and sort", () => {
  it("sorts players by status then name", () => {
    const list = sortInjuriesForDisplay([
      inj("Zeta Player", "Probable"),
      inj("Alpha Player", "Out"),
      inj("Beta Player", "Questionable"),
    ]);
    expect(list.map((i) => i.playerName)).toEqual([
      "Alpha Player",
      "Beta Player",
      "Zeta Player",
    ]);
    expect(injuryStatusSortKey("Out")).toBeLessThan(injuryStatusSortKey("Questionable"));
  });

  it("filters by player or team case-insensitively", () => {
    const blocks: InjuryTeamBlock[] = [
      {
        gameId: "g",
        teamId: "1",
        teamName: "Los Angeles Lakers",
        tipIso: "2026-11-30T00:00:00Z",
        injuries: [inj("Austin Reaves", "Probable"), inj("Other", "Out")],
      },
      {
        gameId: "g2",
        teamId: "2",
        teamName: "Boston Celtics",
        tipIso: "2026-11-30T01:00:00Z",
        injuries: [inj("Jaylen Brown", "Questionable")],
      },
    ];
    const filtered = filterInjuryBlocks(blocks, "reaves");
    expect(filtered).toHaveLength(1);
    expect(filtered[0]!.injuries).toHaveLength(1);
    expect(filterInjuryBlocks(blocks, "celtics")[0]?.teamName).toContain("Celtics");
    expect(filterInjuryBlocks(blocks, "nomatch")).toHaveLength(0);
  });
});