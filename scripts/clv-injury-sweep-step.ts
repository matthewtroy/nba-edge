import fs from "fs";
import path from "path";
import { loadOddsApiKey } from "./lib/env.js";
import { loadOfficialCard } from "../lib/official-card.js";
import { slateDataDir } from "../lib/data-index.js";
import { loadDataIndexFile } from "../lib/index-guard.js";
import {
  gamesInClvRecheckWindow,
  runClvPretipRecheckForGame,
  type ClvRecheckContext,
} from "../lib/clv-pretip-recheck.js";
import {
  loadClvStore,
  mergeClvClosing,
  writeClvStore,
} from "../lib/clv-store.js";
import { loadSweepState, writeSweepState } from "../lib/sweep-state.js";
import { listOddsEvents, matchOddsEventId, fetchOddsForEventMarkets } from "./fetch/odds-events.js";
import { extractOddsBundles } from "./fetch/odds-events.js";
import type { PickLeg, SlateGame } from "../lib/types.js";

export async function runClvInjurySweepStep(
  rootDir: string,
  slate: SlateGame[],
  now: Date
): Promise<void> {
  if (process.env.CLV_PRETIP_SKIP === "1") return;
  const apiKey = loadOddsApiKey(rootDir);
  if (!apiKey) {
    console.log("clv pretip: skip — no ODDS_API_KEY");
    return;
  }

  const outDir = path.join(rootDir, "public/data");
  const recheckGames = gamesInClvRecheckWindow(slate, now);
  if (!recheckGames.length) {
    console.log("clv pretip: no games in 45–75m window");
    return;
  }

  const index = loadDataIndexFile(outDir);
  const slateDate =
    index?.dates?.find((d) => d.status === "official")?.date ?? index?.defaultDate;
  if (!slateDate) return;

  const official = loadOfficialCard(slateDataDir(outDir, slateDate));
  if (!official?.legSnapshots) {
    console.log("clv pretip: no official leg snapshots");
    return;
  }

  const picksPath = path.join(slateDataDir(outDir, slateDate), "picks.json");
  const picks: PickLeg[] = fs.existsSync(picksPath)
    ? (JSON.parse(fs.readFileSync(picksPath, "utf8")) as PickLeg[])
    : [];
  const picksById = new Map(picks.map((p) => [p.id, p]));

  const { events } = await listOddsEvents(apiKey);
  const oddsEventIdByGameId = new Map<string, string>();
  for (const g of slate) {
    const id = matchOddsEventId(g, events);
    if (id) oddsEventIdByGameId.set(g.id, id);
  }

  const sweep = loadSweepState(outDir);
  const store = loadClvStore(outDir);
  let sessionCredits = 0;

  const ctx: ClvRecheckContext = {
    now,
    dataRoot: outDir,
    apiKey,
    slate,
    officialLegs: official.legSnapshots,
    multis: official.multis,
    picksById,
    oddsEventIdByGameId,
    fetchMarkets: fetchOddsForEventMarkets,
    extractAllOdds: (payload) => extractOddsBundles([payload]).all,
    sweepState: sweep,
  };

  for (const g of recheckGames) {
    const res = await runClvPretipRecheckForGame(ctx, g, slateDate);
    if (!res) continue;
    sessionCredits += res.creditsUsed;
    if (res.records.length) mergeClvClosing(store, res.records);
  }

  writeSweepState(outDir, sweep);
  writeClvStore(outDir, store);
  console.log(`clv pretip: session credits ~${sessionCredits} (sweep total ${sweep.clvCreditsUsedSession})`);
}