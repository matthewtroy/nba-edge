import { describe, expect, it } from "vitest";
import fs from "fs";
import path from "path";
import type { InjuryEntry } from "../lib/types";
import {
  dedupeInjurySlateRows,
  isResolvedPlayerId,
  injurySlateMergeKey,
} from "../lib/injury-slate-merge";
import { mergeOfficialInjuries, NOT_ON_OFFICIAL_REPORT_FLAG } from "../scripts/espn-parse";

const raw = JSON.parse(
  fs.readFileSync(
    path.join(process.cwd(), "tests/fixtures/injuries/2026-11-30-duplicate-rows.json"),
    "utf8"
  )
) as InjuryEntry[];

describe("injury slate dedupe (2026-11-30 fixture)", () => {
  it("collapses 107 rows to one row per team+player", () => {
    const once = dedupeInjurySlateRows(raw);
  expect(once.length).toBeLessThan(raw.length);
  const keys = new Set(once.map((r) => injurySlateMergeKey(r)));
  expect(keys.size).toBe(once.length);
    expect(once.length).toBe(76);
  });

  it("repeated dedupe is a no-op", () => {
    const once = dedupeInjurySlateRows(raw);
    const twice = dedupeInjurySlateRows(once);
    expect(twice).toEqual(once);
  });

  it("Landale: one row with numeric playerId", () => {
    const once = dedupeInjurySlateRows(raw);
    const landale = once.filter((r) => r.playerName === "Jock Landale" && r.teamId === "1");
    expect(landale).toHaveLength(1);
    expect(isResolvedPlayerId(landale[0]!.playerId)).toBe(true);
  });

  it("Grant: official row wins over ESPN duplicate", () => {
    const once = dedupeInjurySlateRows(raw);
    const grant = once.find((r) => r.playerName === "Jerami Grant");
    expect(grant?.source).toBe("NBA Official");
    expect(grant?.status).toBe("Out");
    expect(isResolvedPlayerId(grant?.playerId)).toBe(true);
  });

  it("Tomlin triple collapses to one official row", () => {
    const once = dedupeInjurySlateRows(raw);
    const tomlin = once.filter((r) => r.playerName.includes("Tomlin"));
    expect(tomlin).toHaveLength(1);
    expect(tomlin[0]!.source).toBe("NBA Official");
    expect(tomlin[0]!.playerId).toBe("5106268");
    expect(tomlin[0]!.playerId).not.toMatch(/tomlin/i);
  });

  it("mergeOfficialInjuries never uses name as playerId", () => {
    const espn: InjuryEntry[] = [
      {
        playerId: "5106268",
        playerName: "Nae'Qwan Tomlin",
        teamId: "5",
        teamName: "Cleveland Cavaliers",
        gameId: "401910054",
        status: "Out",
        source: "ESPN",
        updatedAt: "2026-11-29T01:45:00.000Z",
      },
    ];
    const merged = mergeOfficialInjuries(
      espn,
      [
        {
          name: "Nae'Qwan Tomlin",
          status: "Out",
          updatedAt: "2026-11-29T20:30:00.000Z",
          reportTime: "2026-11-29T20:30:00.000Z",
        },
      ],
      new Map([["5", "401910054"]]),
      new Map([
        [
          "naeqwan tomlin",
          { teamId: "5", teamName: "Cleveland Cavaliers", playerId: "5106268" },
        ],
      ]),
      { officialParsedOk: true }
    );
    expect(merged).toHaveLength(1);
    expect(merged[0]!.source).toBe("NBA Official");
    expect(merged[0]!.playerId).toBe("5106268");
    expect(merged[0]!.adminFlags ?? []).not.toContain(NOT_ON_OFFICIAL_REPORT_FLAG);
  });
});