import { afterEach, describe, expect, it, vi } from "vitest";
import fs from "fs";
import path from "path";
import { readHistoryOddsMap } from "../lib/history-odds-map";
import { picksFromHistoryOddsMap } from "../lib/offline-slate-bootstrap";
import { exactLinePreTipPrice } from "../lib/playbook/exact-line-price";
import { PLAYBOOK_MIN_RUNG_PRICE } from "../lib/playbook/rung-selection";
import { loadGameLogCache } from "../lib/game-log-cache";
import { readHistorySlate } from "../lib/history-slate";
import { BACKTEST_REPO_ROOT } from "../lib/backtest-data-read";
import * as rostersFile from "../lib/rosters-file";
import type { RostersFile } from "../lib/rosters-file";

const root = path.resolve(import.meta.dirname, "..");
const fixtureDir = path.join(root, "tests/fixtures/history/2026-11-05");
const dataRoot = path.join(fixtureDir, "data-root");
const SLATE = "2026-11-05";

describe("playbook offline pool — history odds ladder", () => {
  afterEach(async () => {
    vi.restoreAllMocks();
    const { clearBacktestArmOverrides } = await import("../lib/backtest-arm-overrides");
    clearBacktestArmOverrides();
  });

  it("Onyeka Okongwu reb 2026-11-05: full ladder from odds map with $1.50+ pre-tip", () => {
    vi.spyOn(rostersFile, "readRostersFromDataBranch").mockReturnValue(
      JSON.parse(fs.readFileSync(path.join(fixtureDir, "rosters.json"), "utf8")) as RostersFile
    );

    const historyOdds = readHistoryOddsMap(dataRoot, SLATE);
    expect(historyOdds?.size).toBeGreaterThan(100);

    const slate =
      readHistorySlate(dataRoot, SLATE) ??
      (() => {
        throw new Error("no slate");
      })();
    const cache = loadGameLogCache(dataRoot);
    const legs = picksFromHistoryOddsMap({
      slate,
      historyOdds: historyOdds!,
      cache,
      rootDir: BACKTEST_REPO_ROOT,
      slateDate: SLATE,
    });
    const okongwuReb = legs.filter(
      (l) => l.playerName.toLowerCase().includes("okongwu") && l.market === "reb"
    );
    expect(okongwuReb.length).toBeGreaterThanOrEqual(10);

    const reb8 = okongwuReb.find((l) => l.line === 8);
    expect(reb8).toBeTruthy();
    const quote = exactLinePreTipPrice(reb8!, historyOdds);
    expect(quote?.price).toBeGreaterThanOrEqual(PLAYBOOK_MIN_RUNG_PRICE);
    expect(quote?.price).toBeCloseTo(1.64, 2);

    const qualifying = okongwuReb.filter((l) => {
      const q = exactLinePreTipPrice(l, historyOdds);
      return q && q.price + 1e-9 >= PLAYBOOK_MIN_RUNG_PRICE;
    });
    expect(qualifying.length).toBeGreaterThanOrEqual(8);
  });
});