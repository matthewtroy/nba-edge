import { describe, expect, it } from "vitest";
import { NAME_TO_TRICODE, slateMatchupWithTip, teamTricode } from "../lib/team-abbrev";

describe("team abbrev", () => {
  it("formats CLE @ NYK with Sydney tip", () => {
    expect(
      slateMatchupWithTip({
        awayTeam: "Cleveland Cavaliers",
        homeTeam: "New York Knicks",
        startTimeSydney: "11:30 am",
      })
    ).toBe("CLE @ NYK · 11:30 am");
  });

  it("maps all 30 canonical names and LA/LAC variants", () => {
    expect(Object.keys(NAME_TO_TRICODE).length).toBeGreaterThanOrEqual(30);
    expect(teamTricode("LA Clippers")).toBe("LAC");
    expect(teamTricode("Los Angeles Clippers")).toBe("LAC");
    expect(teamTricode("Heat")).toBe("MIA");
  });
});