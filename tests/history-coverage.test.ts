import { describe, expect, it, beforeEach, afterEach } from "vitest";
import fs from "fs";
import path from "path";
import os from "os";
import type { PickLeg, SlateGame } from "../lib/types";
import { writeHistorySlate } from "../lib/history-slate";
import { writeHistoryOddsMap } from "../lib/history-odds-map";
import { historicalOddsGameCoverage } from "../lib/backtest-scoring";
import { appendHistoricalOddsArchivePayload } from "../lib/odds-archive";
import { tagHistoryQuote } from "../lib/history-odds-quote";

describe("historical odds game coverage", () => {
  let tmp: string;
  beforeEach(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "cov-"));
  });
  afterEach(() => {
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  it("uses ESPN history slate total, not only published slates on data branch", () => {
    const games: SlateGame[] = [
      {
        id: "g1",
        startTime: "2026-11-12T01:00:00.000Z",
        startTimeSydney: "",
        homeTeam: "Knicks",
        awayTeam: "Celtics",
        homeTeamId: "1",
        awayTeamId: "2",
        homeB2B: false,
        awayB2B: false,
        status: "final",
      },
      {
        id: "g2",
        startTime: "2026-11-12T03:00:00.000Z",
        startTimeSydney: "",
        homeTeam: "Lakers",
        awayTeam: "Bucks",
        homeTeamId: "3",
        awayTeamId: "4",
        homeB2B: false,
        awayB2B: false,
        status: "final",
      },
    ];
    writeHistorySlate(tmp, "2026-11-12", games);
    appendHistoricalOddsArchivePayload(tmp, "2026-11-12", "ev1", {
      gameId: "g1",
      regions: { au: { data: { bookmakers: [] } } },
    });
    const odds = new Map<string, Record<string, ReturnType<typeof tagHistoryQuote>>>();
    odds.set("Player A|pts|10", { SportsBet: tagHistoryQuote(1.9, "au") });
    writeHistoryOddsMap(tmp, "2026-11-12", odds);
    fs.mkdirSync(path.join(tmp, "2026-11-12"), { recursive: true });
    const pick: PickLeg = {
      id: "p1",
      gameId: "g1",
      team: "Knicks",
      opponent: "Celtics",
      playerId: "1",
      playerName: "Player A",
      market: "pts",
      line: 10,
      probability: 0.5,
    } as PickLeg;
    fs.writeFileSync(
      path.join(tmp, "2026-11-12", "picks.json"),
      JSON.stringify([pick])
    );
    const cov = historicalOddsGameCoverage(["2026-11-12"], tmp);
    expect(cov.gamesTotal).toBe(2);
    expect(cov.gamesCovered).toBe(1);
  });
});