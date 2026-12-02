import fs from "fs";
import path from "path";
import { loadOddsApiKey } from "./lib/env.js";
import { loadOfficialCard } from "../lib/official-card.js";
import { slateDataDir } from "../lib/data-index.js";
import { loadDataIndexFile } from "../lib/index-guard.js";
import {
  gamesInClvRecheckWindow,
  gamesInClvFinalWindow,
  legsForClvRecheckGame,
  runClvPretipRecheckForGame,
  trackedClvLegsForGame,
  logClvPretipExit,
  CLV_PRETIP_EARLY_WINDOW_LABEL,
  CLV_PRETIP_FINAL_WINDOW_LABEL,
  type ClvRecheckContext,
} from "../lib/clv-pretip-recheck.js";
import { pretipPullAllowed } from "../lib/clv-pretip-budget.js";
import {
  loadClvStore,
  mergeClvClosing,
  writeClvStore,
  type ClvLegRecord,
} from "../lib/clv-store.js";
import { loadSweepState, writeSweepState } from "../lib/sweep-state.js";
import { persistClosingSnapshots } from "../lib/clv-picks-persist.js";
import { clvRecheckCreditsEstimate, uniqueOddsApiMarketsForLegs } from "../lib/clv-markets.js";
import { readOddsCacheCreditsRemaining } from "../lib/scout-budget.js";
import { listOddsEvents, matchOddsEventId, fetchOddsForEventMarkets } from "./fetch/odds-events.js";
import { extractOddsBundles } from "./fetch/odds-events.js";
import { gamesSgmLegIdSet } from "../lib/clv-groups.js";
import type { PickLeg, SlateGame } from "../lib/types.js";

export type ClvInjurySweepDeps = {
  listEvents?: typeof listOddsEvents;
  fetchMarkets?: ClvRecheckContext["fetchMarkets"];
  extractAllOdds?: ClvRecheckContext["extractAllOdds"];
};

export async function runClvInjurySweepStep(
  rootDir: string,
  slate: SlateGame[],
  now: Date,
  deps: ClvInjurySweepDeps = {}
): Promise<void> {
  if (process.env.CLV_PRETIP_SKIP === "1") {
    logClvPretipExit("skip — CLV_PRETIP_SKIP", slate, now);
    return;
  }
  const apiKey = loadOddsApiKey(rootDir);
  if (!apiKey) {
    logClvPretipExit("skip — no ODDS_API_KEY", slate, now);
    return;
  }

  const outDir = path.join(rootDir, "public/data");
  const finalGames = gamesInClvFinalWindow(slate, now);
  const earlyGames = gamesInClvRecheckWindow(slate, now);
  const windowCounts = { early: earlyGames.length, final: finalGames.length };

  if (!finalGames.length && !earlyGames.length) {
    logClvPretipExit(
      `no games in early (${CLV_PRETIP_EARLY_WINDOW_LABEL}) or final (${CLV_PRETIP_FINAL_WINDOW_LABEL}) windows`,
      slate,
      now,
      windowCounts
    );
    return;
  }

  const index = loadDataIndexFile(outDir);
  const slateDate =
    index?.dates?.find((d) => d.status === "official")?.date ?? index?.defaultDate;
  if (!slateDate) {
    logClvPretipExit("skip — no official/default slate date in index.json", slate, now, windowCounts);
    return;
  }

  const slateDir = slateDataDir(outDir, slateDate);
  const official = loadOfficialCard(slateDir);

  const picksPath = path.join(slateDir, "picks.json");
  const officialPath = path.join(slateDir, "official-card.json");
  const picks: PickLeg[] = fs.existsSync(picksPath)
    ? (JSON.parse(fs.readFileSync(picksPath, "utf8")) as PickLeg[])
    : [];
  const picksById = new Map(picks.map((p) => [p.id, p]));

  const sweep = loadSweepState(outDir);
  const store = loadClvStore(outDir);
  writeSweepState(outDir, sweep);
  writeClvStore(outDir, store);

  const listEvents = deps.listEvents ?? listOddsEvents;
  let events: Awaited<ReturnType<typeof listOddsEvents>>["events"];
  try {
    ({ events } = await listEvents(apiKey));
  } catch (e) {
    const detail = e instanceof Error ? e.message : String(e);
    console.log(`::warning:: clv pretip listEvents failed: ${detail}`);
    logClvPretipExit(`listEvents failed (${detail})`, slate, now, windowCounts);
    return;
  }

  const oddsEventIdByGameId = new Map<string, string>();
  for (const g of slate) {
    const id = matchOddsEventId(g, events);
    if (id) oddsEventIdByGameId.set(g.id, id);
  }

  const trackedLegIds = new Set(Object.keys(store.legs ?? {}));
  let sessionCredits = 0;
  let apiRemaining = readOddsCacheCreditsRemaining(outDir);

  const ctx: ClvRecheckContext = {
    now,
    dataRoot: outDir,
    apiKey,
    slate,
    officialLegs: official?.legSnapshots ?? {},
    multis: official?.multis ?? [],
    picksById,
    gamesSgmLegIds: gamesSgmLegIdSet(official?.gamesSgms),
    oddsEventIdByGameId,
    fetchMarkets: deps.fetchMarkets ?? fetchOddsForEventMarkets,
    extractAllOdds:
      deps.extractAllOdds ?? ((payload) => extractOddsBundles([payload]).all),
    sweepState: sweep,
    trackedLegIds,
  };

  const sessionRecords: ClvLegRecord[] = [];

  try {
    for (const pass of ["final", "early"] as const) {
      const batch = pass === "final" ? finalGames : earlyGames;
      let passGames = 0;
      let passLegs = 0;
      let passCredits = 0;

      for (const g of batch) {
        const priced = legsForClvRecheckGame(ctx.officialLegs, ctx.picksById, g.id);
        const legs = trackedClvLegsForGame(priced, trackedLegIds);
        if (!legs.length) continue;

        const markets = uniqueOddsApiMarketsForLegs(legs);
        const creditsNeeded = clvRecheckCreditsEstimate(markets.length);
        if (!pretipPullAllowed(apiRemaining, creditsNeeded)) {
          logClvPretipExit(
            `skip — API credits floor (remaining ${apiRemaining ?? "?"}, need ~${creditsNeeded})`,
            slate,
            now,
            windowCounts
          );
          break;
        }

        try {
          const res = await runClvPretipRecheckForGame(ctx, g, slateDate, pass);
          if (!res) continue;
          passGames += 1;
          passCredits += res.creditsUsed;
          sessionCredits += res.creditsUsed;
          if (apiRemaining != null) {
            apiRemaining -= res.creditsUsed;
          }
          if (res.records.length) {
            passLegs += res.records.length;
            mergeClvClosing(store, res.records);
            sessionRecords.push(...res.records);
          }
        } catch (e) {
          const detail = e instanceof Error ? e.message : String(e);
          console.log(`::warning:: clv pretip ${pass} ${g.awayTeam} @ ${g.homeTeam}: ${detail}`);
        }
      }

      if (passGames > 0 || passCredits > 0) {
        console.log(`clv pretip ${pass}: ${passGames} games · ${passLegs} legs · credits ${passCredits}`);
      }
    }

    if (sessionRecords.length && fs.existsSync(picksPath)) {
      persistClosingSnapshots(picks, picksPath, official, officialPath, sessionRecords);
    }

    if (sessionCredits > 0) {
      console.log(
        `clv pretip: session credits ~${sessionCredits} (sweep total ${sweep.clvCreditsUsedSession})`
      );
    }
  } finally {
    writeSweepState(outDir, sweep);
    writeClvStore(outDir, store);
  }
}