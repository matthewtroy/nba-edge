import type { SlateGame } from "../lib/types.js";
import { pricesFromLatestPull } from "../lib/latest-pull.js";
import { bookiesRefreshedFromPayloads } from "../lib/price-sanity.js";
import type { PickLeg } from "../lib/types.js";
import type { GameInjuryRank } from "../lib/game-injury-ranking.js";
import {
  computeAllowance,
  formatBudgetLog,
  isFullSlateOfficialPull,
  maxGamesAboveReserve,
  officialPublishAffordable,
  officialPublishCreditsPerGame,
  officialPublishInsufficientLog,
  selectGamesForAllowance,
  shouldPauseForReserve,
  type OddsBudgetConfig,
} from "../lib/odds-budget.js";
import { oddsPullReserveCredits, oddsReserveCredits } from "../lib/odds-reserve.js";
import {
  listOddsEvents,
  matchOddsEventId,
  fetchOddsForEvent,
  fetchProbeExtendedMarkets,
  fetchGameLinesForEvent,
  extractOddsBundles,
} from "./fetch/odds-events.js";
import { archiveOddsPayload } from "../lib/odds-pull-sidecars.js";
import { consensusGameLinesFromEvent } from "../lib/game-lines-consensus.js";
import { isPostTipOff, mergeBestOddsMaps } from "../lib/odds-cache-merge.js";
import {
  oddsMarketsForEventPull,
  oddsMarketsForProbe,
  resetPullSessionQ1Markets,
  setPullSessionQ1Markets,
} from "../lib/odds-coverage.js";
import {
  formatQ1MarketsAdminNote,
  q1MarketsFromProbe,
  summarizeEventMarketProbe,
} from "../lib/odds-market-probe.js";
import {
  Q1_GAME_LOG_DATA_ADMIN_NOTE,
  Q1_PER_QUARTER_GAME_LOGS_TRUSTED,
} from "../lib/q1-game-log-data.js";
import { rankGamesByInjuryAngle, logGameInjuryRanks } from "../lib/game-injury-ranking.js";
import { oddsMapFromRecord, oddsMapToRecord } from "./model-engine.js";
import type { OddsCacheFile } from "./odds-schedule.js";
import type { OddsPullTrigger } from "./odds-schedule.js";

export interface BudgetedOddsResult {
  oddsMap: Map<string, { price: number; bookie: string }>;
  allOddsMap: Map<string, Record<string, number>>;
  payloads: unknown[];
  pulledGameIds: Set<string>;
  unpulledGameIds: Set<string>;
  ranking: GameInjuryRank[];
  creditsUsed: number;
  creditsRemaining?: number;
  creditsPerGame: number;
  gameNames: string[];
  payloadByGameId: Map<string, unknown>;
  q1MarketsEnabled?: boolean;
  q1MarketsBookies?: string[];
  q1MarketsNote?: string;
  consensusLinesByGameId: Record<string, { spread?: number; total?: number }>;
}

export async function pullBudgetedOddsForSlate(opts: {
  apiKey: string;
  targetSlate: SlateGame[];
  unionSlate: SlateGame[];
  injuries: import("../lib/types.js").InjuryEntry[];
  picksForRanking: PickLeg[];
  cache: OddsCacheFile;
  now: Date;
  budget: OddsBudgetConfig;
  trigger: OddsPullTrigger;
  targetSlateDate?: string;
  /** When > 0, pull exactly this many top games (capped by reserve). */
  fixedGameCount?: number;
  publishNow?: boolean;
  dataRoot?: string;
  /** spreads+totals on full-slate and pre-tip pulls */
  pullGameLines?: boolean;
}): Promise<BudgetedOddsResult | null> {
  const ranking = rankGamesByInjuryAngle(
    opts.targetSlate,
    opts.injuries,
    opts.picksForRanking
  );
  logGameInjuryRanks(ranking);

  resetPullSessionQ1Markets();
  let q1Probe:
    | { enabled: boolean; bookies: string[]; note: string }
    | undefined;

  const marketsPerEventInitial = oddsMarketsForEventPull().length;
  let marketsPerEvent = marketsPerEventInitial;
  const creditsPerGame = officialPublishCreditsPerGame(
    opts.budget.creditsPerGame && opts.budget.creditsPerGame <= marketsPerEvent
      ? opts.budget.creditsPerGame
      : marketsPerEvent
  );
  const fullSlate = isFullSlateOfficialPull(opts.trigger, opts.publishNow === true);
  console.log(
    `odds pull: ${marketsPerEvent} API markets/event · ${creditsPerGame} credits/game` +
      (fullSlate ? " · full-slate official publish" : "")
  );
  const priorBest = oddsMapFromRecord(opts.cache.oddsMap ?? {});
  let creditsRemaining = opts.budget.creditsRemaining ?? opts.cache.creditsRemaining;
  const remainingBefore = creditsRemaining;

  const reserve = oddsPullReserveCredits(opts.publishNow === true);
  if (fullSlate && opts.publishNow) {
    console.log(`odds pull: publish_now reserve ${reserve} (scheduled uses ${oddsReserveCredits()})`);
  }
  if (shouldPauseForReserve(creditsRemaining, reserve)) {
    console.log(`odds pull: paused — below ${reserve} credit reserve`);
    return null;
  }

  if (creditsRemaining != null) {
    console.log(`odds pull: credits before ${creditsRemaining}`);
  }

  const slateGameCount = opts.targetSlate.length;
  let selected: typeof ranking;

  if (fullSlate) {
    const afford = officialPublishAffordable(
      creditsRemaining ?? 0,
      slateGameCount,
      creditsPerGame,
      reserve,
      1
    );
    if (!afford.ok) {
      const label = opts.publishNow ? "publish_now" : "scheduled_9pm";
      console.log(
        officialPublishInsufficientLog(label, slateGameCount, afford.need, afford.have)
      );
      return {
        oddsMap: priorBest,
        allOddsMap: new Map(),
        payloads: [],
        pulledGameIds: new Set(),
        unpulledGameIds: new Set(opts.targetSlate.map((g) => g.id)),
        ranking,
        creditsUsed: 0,
        creditsRemaining,
        creditsPerGame,
        gameNames: [],
        payloadByGameId: new Map(),
        consensusLinesByGameId: {},
      };
    }
    selected = ranking.slice(0, slateGameCount);
    console.log(
      `odds pull: full slate ${slateGameCount} games · need ${afford.need} spendable credits`
    );
  } else {
    const allowance = computeAllowance(opts.now, {
      ...opts.budget,
      creditsRemaining,
      creditsPerGame,
      reserveCredits: reserve,
    });
    console.log(formatBudgetLog(allowance, creditsRemaining ?? 0));

    const capGames =
      creditsRemaining != null
        ? maxGamesAboveReserve(creditsRemaining, creditsPerGame, 1, reserve)
        : 0;

    if (opts.fixedGameCount != null && opts.fixedGameCount > 0) {
      const n = Math.min(opts.fixedGameCount, capGames, ranking.length);
      selected = ranking.slice(0, n);
      console.log(
        `odds pull: fixed game count ${opts.fixedGameCount} → pulling ${n} (cap ${capGames} above reserve)`
      );
    } else {
      selected = selectGamesForAllowance(
        ranking,
        allowance.allowance,
        1,
        creditsPerGame
      );
    }
  }
  if (!selected.length) {
    console.log("odds pull: no allowance for games this run");
    return {
      oddsMap: priorBest,
      allOddsMap: new Map(),
      payloads: [],
      pulledGameIds: new Set(),
      unpulledGameIds: new Set(),
      ranking,
      creditsUsed: 0,
      creditsRemaining,
      creditsPerGame,
      gameNames: [],
      payloadByGameId: new Map(),
      consensusLinesByGameId: {},
    };
  }

  const { events, remaining: remAfterList } = await listOddsEvents(opts.apiKey);
  let creditsHeaderRead = remAfterList != null;
  if (remAfterList != null) creditsRemaining = remAfterList;

  if (fullSlate && events.length > 0) {
    const probeGame = opts.targetSlate[0];
    const probeEventId = probeGame
      ? matchOddsEventId(probeGame, events)
      : events[0]?.id;
    if (probeEventId) {
      const { data: probeData, remaining: remProbe } = await fetchProbeExtendedMarkets(
        opts.apiKey,
        probeEventId,
        [...oddsMarketsForProbe()]
      );
      if (remProbe != null) {
        creditsRemaining = remProbe;
        creditsHeaderRead = true;
      }
      const rows = summarizeEventMarketProbe(probeData);
      const q1 = q1MarketsFromProbe(rows);
      const q1Enabled = Q1_PER_QUARTER_GAME_LOGS_TRUSTED && q1.enabled;
      if (q1Enabled) {
        setPullSessionQ1Markets(q1.markets);
        marketsPerEvent = oddsMarketsForEventPull().length;
        console.log(
          `odds pull: Q1 markets enabled (${q1.bookies.join(", ") || "AU"}) · ${marketsPerEvent} markets/event`
        );
      } else if (!Q1_PER_QUARTER_GAME_LOGS_TRUSTED) {
        console.log(`odds pull: Q1 markets off — ${Q1_GAME_LOG_DATA_ADMIN_NOTE}`);
      } else {
        console.log("odds pull: Q1 markets off — no AU bookie on probe");
      }
      const note = !Q1_PER_QUARTER_GAME_LOGS_TRUSTED
        ? Q1_GAME_LOG_DATA_ADMIN_NOTE
        : formatQ1MarketsAdminNote(q1.enabled, q1.bookies);
      q1Probe = { enabled: q1Enabled, bookies: q1Enabled ? q1.bookies : [], note };
    }
  }

  const payloads: unknown[] = [];
  const pulledIds = new Set<string>();
  const payloadByGameId = new Map<string, unknown>();
  const gameNames: string[] = [];

  for (const row of selected) {
    const g = opts.targetSlate.find((x) => x.id === row.gameId);
    if (!g) continue;
    const oddsId = matchOddsEventId(g, events);
    if (!oddsId) continue;
    const { data, remaining: rem } = await fetchOddsForEvent(opts.apiKey, oddsId);
    if (rem != null) {
      creditsRemaining = rem;
      creditsHeaderRead = true;
    }
    if (data) {
      payloads.push(data);
      payloadByGameId.set(g.id, data);
      pulledIds.add(g.id);
      gameNames.push(`${g.awayTeam} @ ${g.homeTeam}`);
      if (opts.dataRoot) archiveOddsPayload(opts.dataRoot, oddsId, data, opts.now);
    }
    if (creditsRemaining != null && shouldPauseForReserve(creditsRemaining, reserve)) {
      break;
    }
  }

  const creditsUsed =
    remainingBefore != null && creditsRemaining != null
      ? Math.max(0, remainingBefore - creditsRemaining)
      : pulledIds.size + (payloads.length ? 1 : 0);

  const measuredPerGame =
    pulledIds.size > 0 ? creditsUsed / pulledIds.size : creditsPerGame;

  const consensusLinesByGameId: Record<string, { spread?: number; total?: number }> = {};
  if (opts.pullGameLines && opts.dataRoot) {
    for (const row of selected) {
      const g = opts.targetSlate.find((x) => x.id === row.gameId);
      if (!g || !pulledIds.has(g.id)) continue;
      const oddsId = matchOddsEventId(g, events);
      if (!oddsId) continue;
      const { data: linesData, remaining: remLines } = await fetchGameLinesForEvent(
        opts.apiKey,
        oddsId
      );
      if (remLines != null) {
        creditsRemaining = remLines;
        creditsHeaderRead = true;
      }
      if (linesData) {
        archiveOddsPayload(opts.dataRoot, oddsId, linesData, opts.now);
        const { spread, total } = consensusGameLinesFromEvent(linesData, g.homeTeam);
        if (spread != null || total != null) {
          consensusLinesByGameId[g.id] = {
            ...(spread != null ? { spread } : {}),
            ...(total != null ? { total } : {}),
          };
          console.log(
            `game lines: ${g.awayTeam} @ ${g.homeTeam} · spread ${spread ?? "—"} · total ${total ?? "—"}`
          );
        }
      }
    }
  }

  const bundles = extractOddsBundles(payloads);
  const postTip = isPostTipOff(opts.now, opts.unionSlate);
  const oddsMap = mergeBestOddsMaps(priorBest, bundles.best, { postTipOff: postTip });
  const priorOdds = new Map<string, Record<string, number>>();
  const snap = opts.targetSlateDate
    ? opts.cache.bySlateDate?.[opts.targetSlateDate]
    : undefined;
  if (snap?.allOddsMap) {
    for (const [k, v] of Object.entries(snap.allOddsMap)) priorOdds.set(k, v);
  }
  const allOddsMap = pricesFromLatestPull(
    priorOdds,
    bundles.all,
    bookiesRefreshedFromPayloads(payloads)
  );
  const unpulled = new Set(
    opts.targetSlate.filter((g) => !pulledIds.has(g.id)).map((g) => g.id)
  );

  opts.cache.oddsMap = oddsMapToRecord(oddsMap);
  opts.cache.creditsRemaining = creditsRemaining;
  if (creditsHeaderRead) opts.cache.creditsRemainingAt = opts.now.toISOString();

  const priceCount = payloads.reduce((n: number, p) => {
    const e = p as { bookmakers?: { markets?: { outcomes?: unknown[] }[] }[] };
    let c = 0;
    for (const bm of e.bookmakers ?? []) {
      for (const m of bm.markets ?? []) c += m.outcomes?.length ?? 0;
    }
    return n + c;
  }, 0);

  console.log(
    `odds pull: games [${gameNames.join(", ")}], ${priceCount} prices, credits used ${creditsUsed}, credits left ${creditsRemaining ?? "?"}`
  );
  if (creditsRemaining != null) {
    console.log(`odds pull: credits after ${creditsRemaining}`);
  }

  return {
    oddsMap,
    allOddsMap,
    payloads,
    pulledGameIds: pulledIds,
    unpulledGameIds: unpulled,
    ranking,
    creditsUsed,
    creditsRemaining,
    creditsPerGame: measuredPerGame,
    gameNames,
    payloadByGameId,
    ...(q1Probe
      ? {
          q1MarketsEnabled: q1Probe.enabled,
          q1MarketsBookies: q1Probe.bookies,
          q1MarketsNote: q1Probe.note,
        }
      : {}),
    consensusLinesByGameId,
  };
}

/** One list-events plus one event pull per game still missing player props. */
export async function pullMissingPropGames(opts: {
  apiKey: string;
  games: SlateGame[];
  now: Date;
  dataRoot?: string;
  creditsRemaining?: number;
  reserveCredits: number;
}): Promise<{
  oddsMap: Map<string, { price: number; bookie: string }>;
  allOddsMap: Map<string, Record<string, number>>;
  payloads: unknown[];
  pulledGameIds: Set<string>;
  creditsUsed: number;
  creditsRemaining?: number;
  payloadByGameId: Map<string, unknown>;
}> {
  const payloadByGameId = new Map<string, unknown>();
  const empty = {
    oddsMap: new Map<string, { price: number; bookie: string }>(),
    allOddsMap: new Map<string, Record<string, number>>(),
    payloads: [] as unknown[],
    pulledGameIds: new Set<string>(),
    creditsUsed: 0,
    creditsRemaining: opts.creditsRemaining,
    payloadByGameId,
  };
  if (!opts.games.length) return empty;
  if (shouldPauseForReserve(opts.creditsRemaining, opts.reserveCredits)) return empty;

  const { events, remaining: remAfterList } = await listOddsEvents(opts.apiKey);
  let creditsRemaining = remAfterList ?? opts.creditsRemaining;
  const payloads: unknown[] = [];
  const pulledIds = new Set<string>();
  for (const g of opts.games) {
    if (shouldPauseForReserve(creditsRemaining, opts.reserveCredits)) break;
    const oddsId = matchOddsEventId(g, events);
    if (!oddsId) continue;
    const { data, remaining } = await fetchOddsForEvent(opts.apiKey, oddsId);
    if (remaining != null) creditsRemaining = remaining;
    if (data) {
      payloads.push(data);
      payloadByGameId.set(g.id, data);
      pulledIds.add(g.id);
      if (opts.dataRoot) archiveOddsPayload(opts.dataRoot, oddsId, data, opts.now);
      console.log(`missing props retry: ${g.awayTeam} @ ${g.homeTeam}`);
    }
  }
  const bundles = extractOddsBundles(payloads);
  const creditsUsed =
    opts.creditsRemaining != null && creditsRemaining != null
      ? Math.max(0, opts.creditsRemaining - creditsRemaining)
      : pulledIds.size + (payloads.length ? 1 : 0);
  console.log(
    `missing props retry: ${pulledIds.size} games, credits used ${creditsUsed}, credits left ${creditsRemaining ?? "?"}`
  );
  return {
    oddsMap: bundles.best,
    allOddsMap: bundles.all,
    payloads,
    pulledGameIds: pulledIds,
    creditsUsed,
    creditsRemaining,
    payloadByGameId,
  };
}