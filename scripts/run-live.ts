import fs from "fs";
import path from "path";
import {
  fetchScoreboard,
  fetchSummary,
  fetchLeagueInjuries,
  fetchRoster,
  fetchPlayerGameLog,
} from "./fetch/espn.js";
import { fetchLatestInjuryPdf, parsePdfInjuries } from "./fetch/nba-pdf.js";
import {
  mergeOfficialPdfIntoInjuries,
  officialReportUnappliedAdminLine,
  shouldWarnOfficialReportUnapplied,
  slateUsEtGameDates,
  countRowsMatchedToSlate,
  type OfficialPdfRow,
} from "../lib/official-injury-report.js";
import { shouldPauseOdds } from "../lib/odds.js";
import { oddsPullReserveCredits, oddsReserveCredits } from "../lib/odds-reserve.js";
import { sydneyYmd, type OddsBudgetConfig } from "../lib/odds-budget.js";
import { isPostTipOff, mergeBestOddsMaps } from "../lib/odds-cache-merge.js";
import {
  formatYyyymmddInZone,
  createB2bScoreboardParser,
  previousEtYyyymmdd,
  parseEspnLeagueInjuries,
  parseGameLogsFromEspn,
  parseBoxscore,
  parseQ1FromPlays,
} from "./espn-parse.js";
import { mapPool } from "./lib/concurrency.js";
import { Q1_PER_QUARTER_GAME_LOGS_TRUSTED } from "../lib/q1-game-log-data.js";
import { espnHeadshotUrl } from "../lib/player-headshot.js";
import {
  applyHeadshotUrlsToSlatePicks,
  collectPlayerIdsFromPublishedSlates,
  downloadHeadshotsForPlayers,
} from "../lib/headshot-pipeline.js";
import { loadOddsApiKey } from "./lib/env.js";
import { runModel, oddsMapFromRecord, oddsMapToRecord, type ModelPlayer } from "./model-engine.js";
import { refreshLineupsForSlate } from "../lib/lineup-refresh.js";
import {
  TEAM_PPG_CACHE_FILE,
  applyScoreboardsToTeamPpgCache,
  emptyTeamPpgCache,
  teamPpgMapFromCache,
  type TeamPpgCacheFile,
} from "../lib/team-season-ppg.js";
import { readJsonFile } from "../lib/atomic-json.js";
import { loadHistory } from "./run-model.js";
import { appendRecommendations, gradeOpenLegs, writeMarketPlattFile } from "./grading-run.js";
import {
  detectOddsPullTrigger,
  recordOddsPull,
  resetOddsDayIfNeeded,
  injuryRefreshSkipsOdds,
  sydneyTomorrowYmd,
  type OddsCacheFile,
  type OddsPullTrigger,
} from "./odds-schedule.js";
import { pullBudgetedOddsForSlate, pullMissingPropGames } from "./budgeted-odds-pull.js";
import {
  playersFromLogsWhenRosterMisses,
  resolveSlateTeamId,
  type PricedPlayerDrop,
} from "../lib/priced-player-coverage.js";
import { dueMissingPropGames, noteMissingPropGames } from "../lib/missing-prop-retry.js";
import {
  createSupabaseClient,
  finalizePipelineSupabaseSync,
  loadOddsBudgetFromSupabase,
  saveOddsBudgetAfterPull,
  type SlateSyncBundle,
  type SupabaseUpsertClient,
} from "./supabase-sync.js";
import { ensurePlayerTracking } from "../lib/player-tracking-fetch.js";

import {
  DEFAULT_ODDS_MONTHLY_LIMIT,
  effectiveCreditsRemaining,
} from "../lib/odds-credits-resolve.js";

const DEFAULT_ODDS_BUDGET: OddsBudgetConfig = {
  monthlyLimit: DEFAULT_ODDS_MONTHLY_LIMIT,
  resetDay: 1,
  pretipPull: false,
  creditsPerGame: 10,
};

/** Supabase failures must not fail the static JSON pipeline (Actions exit 0). */
export async function safeFinalizePipelineSupabaseSync(
  rootDir: string,
  bundles: SlateSyncBundle[]
): Promise<void> {
  try {
    await finalizePipelineSupabaseSync(rootDir, bundles);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error(`supabase sync failed: ${msg}`);
  }
}
import { logsForModelRates } from "../lib/baseline.js";
import { filterPlayersForSlate, writeSlateBundle } from "./slate-bundle.js";
import { buildDefenseRatings, logDefenseSpotCheck } from "../lib/defense-ratings.js";
import { buildPlayerPositionRanks } from "../lib/player-position-rank.js";
import {
  pruneGameLogCacheBeforeSeason,
  runLeagueSeasonBackfill,
  type LeagueBackfillReport,
} from "../lib/league-season-backfill.js";
import { repairStartedFlagsFromRecentFinals } from "../lib/game-log-started-repair.js";
import { matchupGateLogLine, matchupSignalsReady } from "../lib/matchup-gate.js";
import { MATCHUP_ENABLED } from "../lib/pricing-config.js";
import { backfillRosterLogsOnce } from "../lib/season-log-backfill.js";
import {
  cacheSlateOddsSnapshot,
  cachedMapFromFile,
  mergePricingMaps,
  resolveSlateOddsMaps,
  snapshotFromPricingMaps,
} from "../lib/odds-slate-cache.js";
import {
  compactOddsCacheForPublishRun,
  oddsCreditsLogLine,
} from "../lib/odds-cache-file.js";
import type { InjuryEntry, SlateGame } from "../lib/types.js";
import { normalizePlayerName } from "../lib/player-names.js";
import { loadAliasMap } from "../lib/player-names-node.js";
import {
  filterOpenGamesOnSydneyDate,
  slateTeamIds,
  slateTipDateFromGames,
  tomorrowSydneyDateString,
} from "../lib/slate-today.js";
import { buildDataIndex, writeDataIndex } from "../lib/data-index.js";
import {
  mergePlanWithPersisted,
  nextSlateGamesFromMerged,
  rebuildIndexEntriesFromDisk,
  planScoreboardSlates,
  pipelineSydneyDates,
  resolveSlatesToPublish,
  slatesToPublishFromPlan,
} from "../lib/slate-retention.js";
import {
  expectedNextSlateFolderYmd,
  nextSlateRolloverAlertLines,
} from "../lib/next-slate-rollover-alerts.js";
import {
  indexRetentionDropReason,
  listDataBranchRetainedFolders,
  loadDataIndexFile,
} from "../lib/index-guard.js";
import {
  applyForwardMetadata,
  forwardSlateMetadataFromGames,
} from "../lib/index-forward-scan.js";
import { nextPublishAtAfterOfficialRun } from "../lib/index-publish-at.js";
import { publishReadsCacheOnly } from "../lib/publish-odds-source.js";
import { resolveSlateOddsPulledAt } from "../lib/publish-odds-freshness.js";
import { buildOddsCoverage } from "../lib/odds-coverage.js";
import {
  countPricedLegsByMarket,
  coverageAttachWarnings,
  expandOddsMapForPlayers,
  tracePlayerOddsStages,
} from "../lib/odds-attach.js";
import { buildRosterIndex, mergeInjuryEntry } from "../lib/injury-match.js";
import {
  loadOfficialCard,
  shouldPublishOfficialCard,
  writeOfficialCard,
} from "../lib/official-card.js";
import { sydneyDateString, sydneyHour } from "../lib/official-card-time.js";
import { slateFirstTipStarted } from "../lib/slate-started.js";
import {
  readExplicitPublishDate,
  slateOfficialPublishWindowOpen,
} from "../lib/publish-slate-target.js";
import { republishCardIsLocked } from "../lib/republish-card-lock.js";
import { resolveOddsLastPulled } from "../lib/odds-pull-meta.js";
import { logOfficialCard } from "../lib/official-card-log.js";
import {
  cacheLogsFromRaw,
  getCachedLogs,
  loadGameLogCache,
  normalizeLogsForPlayer,
  saveGameLogCache,
} from "../lib/game-log-cache.js";
import { validateGameLogCacheSuspects } from "../lib/game-log-ingest.js";
import {
  playersFromEspnRosters,
  writeRostersFile,
  readRostersFile,
  enrichInjuriesWithRoster,
  type RostersFile,
} from "../lib/rosters-file.js";
import { backfillGameLogCacheFromRosters } from "../lib/roster-cache-backfill.js";
import { ensureH2hSeasonLogs } from "../lib/h2h-season-logs.js";
import {
  mergeGlobalOddsMapRecord,
  oddsMapDowngradeBlocked,
  oddsMapKeyCount,
} from "../lib/odds-cache-guard.js";
import {
  espnCacheShrinkBlocked,
  historyEntryCount,
  recordKeyCount,
  warnEspnCacheShrinkBlocked,
} from "../lib/espn-cache-guard.js";
import { loadH2hSeasonCache, saveH2hSeasonCache } from "../lib/h2h-cache.js";
import {
  mergeH2hSeasonCaches,
  pruneH2hSeasonCacheBeyondModelWindow,
} from "../lib/h2h-season-cache-merge.js";
import { atomicWriteJsonSync } from "../lib/atomic-json.js";
import { scoutLogFullPull, scoutLogPropsProbe, scoutLogSkip } from "../lib/scout-log.js";
import {
  resolveScoutPriorSlateGames,
  scoutTargetSlateDate,
  scoutTargetSlateGames,
} from "../lib/scout-slate.js";
import {
  planScoutOddsTick,
  scoutOddsDeclineReason,
  scoutPipelineEnvBlock,
  scoutPullTriggerFromPlan,
} from "../lib/scout-tick.js";

const ET = "America/New_York";

import { snapshotFromPicks, writeFromLiveOddsSnapshot } from "./load-from-live-odds.js";
import {
  fetchPublishedBundle,
  oddsMapsFromPublished,
} from "./fetch-published-data.js";
import {
  formatPublishSkipAdminLine,
  publishNowProbeSkipMessage,
  publishNowReady,
  type ProbedGameRow,
} from "../lib/publish-now-probe.js";
import { runPublishNowProbe } from "./publish-now-probe.js";
import { loadRuntimeConfig } from "../lib/runtime-config.js";
import { correctRuntimeFromLatestBacktest } from "../lib/correct-runtime-experimental.js";
import {
  experimentalCardEnabled,
  setExperimentalCardRuntimeOverride,
} from "../lib/experimental-card-config.js";

export async function runLivePipeline(
  rootDir: string,
  outDir: string,
  opts: {
    forceOdds?: boolean;
    fromLive?: boolean;
    skipOfficialPublish?: boolean;
    republishCard?: boolean;
    forceRepublish?: boolean;
    publishNow?: boolean;
    now?: Date;
  } = {}
): Promise<void> {
  const forceOdds = opts.forceOdds === true;
  const fromLive = opts.fromLive === true;
  const publishNow = opts.publishNow === true || process.env.PIPELINE_PUBLISH_NOW === "1";
  const reserveCredits = oddsReserveCredits();
  const scheduled950 = process.env.PIPELINE_SCHEDULED_950 === "1";
  const scoutMode = process.env.PIPELINE_SCOUT === "1";
  const missedPublishSafety = process.env.PIPELINE_MISSED_PUBLISH_SAFETY === "1";
  const pullReserveCredits = oddsPullReserveCredits(
    publishNow,
    scheduled950 ? "scheduled_950" : undefined
  );
  const fixedOddsGames = (() => {
    const raw = process.env.PIPELINE_ODDS_GAMES;
    if (raw == null || raw.trim() === "") return 0;
    const n = Number(raw);
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
  })();
  const skipOfficialPublish = opts.skipOfficialPublish === true;
  let republishCard = opts.republishCard === true;
  const forceRepublish =
    opts.forceRepublish === true || process.env.PIPELINE_FORCE_REPUBLISH === "1";
  const { blockInjuryDrivenRepublish } = await import("../lib/post-publish-pipeline-guard.js");
  if (
    republishCard &&
    blockInjuryDrivenRepublish({
      republishCard: true,
      publishNow,
      scheduled950,
      settleOnly: process.env.SETTLE_ONLY === "1",
      scoutMode,
      forceRepublish,
    })
  ) {
    console.log("official-card: republish blocked — injury-only / non-publish tick");
    republishCard = false;
  }
  loadAliasMap(rootDir);
  try {
    const guard = correctRuntimeFromLatestBacktest(outDir);
    if (guard?.corrected) {
      console.log(
        `runtime guard: experimentalCard=${guard.experimentalCard}${guard.reason ? ` (${guard.reason})` : ""}`
      );
    }
  } catch (e) {
    console.warn("runtime experimental guard:", e instanceof Error ? e.message : e);
  }
  const runtimeCfg = loadRuntimeConfig(outDir);
  if (runtimeCfg?.experimentalCard) {
    setExperimentalCardRuntimeOverride(true);
  }
  console.log(`runtime experimentalCard=${experimentalCardEnabled()} (file=${runtimeCfg?.experimentalCard ?? false})`);
  const now = opts.now ?? new Date();
  const explicitPublishDate = readExplicitPublishDate();
  const cacheOnly = process.env.NBA_EDGE_CACHE_ONLY === "1";
  const priorIndex = loadDataIndexFile(outDir);
  const sources: Record<string, string> = {
    espn: "ok",
    nbaOfficial: "ok",
    odds: "stale",
  };

  let slatesToPublish: SlateGame[][] = [];
  let unionSlate: SlateGame[] = [];
  /** Full ESPN merge (incl. forward ET scan) for index forward metadata — not just publish slates. */
  let scoreboardMerged: SlateGame[] = [];
  const scoreboardRaws: unknown[] = [];
  let teamSeasonPpgByTeamId = new Map<string, number>();
  if (cacheOnly) {
    const plan = mergePlanWithPersisted({ today: [], tomorrow: [] }, outDir, now);
    slatesToPublish = slatesToPublishFromPlan(plan.today, plan.tomorrow);
    unionSlate = dedupeGames(slatesToPublish.flat());
    console.log(
      `dual-slate: cache-only today=${plan.today.length} tomorrow=${plan.tomorrow.length}`
    );
  } else try {
    const b2b = createB2bScoreboardParser(fetchScoreboard);
    const todayEt = formatYyyymmddInZone(now, ET);
    const yEt = previousEtYyyymmdd(todayEt);

    const [boardToday, boardYesterday] = await Promise.all([
      fetchScoreboard(dateFromYyyymmdd(todayEt)),
      fetchScoreboard(dateFromYyyymmdd(yEt)),
    ]);
    scoreboardRaws.push(boardToday, boardYesterday);

    b2b.seedEtDay(yEt, boardYesterday);
    let merged = dedupeGames(await b2b.parseScoreboardForEtDay(todayEt, boardToday));
    let plan = planScoreboardSlates(merged, now);
    const { tomorrowYmd } = pipelineSydneyDates(now);
    console.log(
      `dual-slate: scoreboard ET ${todayEt} · merged=${merged.length} · today Sydney=${plan.today.length} · tomorrow Sydney ${tomorrowYmd}=${plan.tomorrow.length}`
    );
    if (!plan.tomorrow.length) {
      const tomorrowBoard = await maybeTomorrowBoard(now, b2b);
      const tEt = formatYyyymmddInZone(new Date(now.getTime() + 86400000), ET);
      console.log(
        `dual-slate: scoreboard ET ${tEt} probed · ${tomorrowBoard.length} games parsed · filter Sydney ${tomorrowYmd}`
      );
      merged = dedupeGames([...merged, ...tomorrowBoard]);
      plan = planScoreboardSlates(merged, now);
    }
    if (!plan.tomorrow.length) {
      const t2Et = formatYyyymmddInZone(new Date(now.getTime() + 2 * 86400000), ET);
      try {
        const boardT2 = await fetchScoreboard(dateFromYyyymmdd(t2Et));
        scoreboardRaws.push(boardT2);
        const parsed = await b2b.parseScoreboardForEtDay(t2Et, boardT2);
        merged = dedupeGames([...merged, ...parsed]);
        plan = planScoreboardSlates(merged, now);
        console.log(
          `dual-slate: scoreboard ET ${t2Et} probed · ${parsed.length} games parsed · next slate=${plan.tomorrow.length}`
        );
      } catch {
        /* next slate stays empty */
      }
    }
    plan = mergePlanWithPersisted(plan, outDir, now);
    if (!plan.tomorrow.length) {
      for (let i = 2; i < 7; i++) {
        const d = new Date(now.getTime() + i * 86400000);
        const et = formatYyyymmddInZone(d, ET);
        try {
          const board = await fetchScoreboard(dateFromYyyymmdd(et));
          scoreboardRaws.push(board);
          const parsed = await b2b.parseScoreboardForEtDay(et, board);
          if (!parsed.length) continue;
          merged = dedupeGames([...merged, ...parsed]);
          plan = planScoreboardSlates(merged, now);
          console.log(
            `dual-slate: forward ET ${et} · +${parsed.length} games · today Sydney=${plan.today.length} · tomorrow=${plan.tomorrow.length}`
          );
          if (plan.tomorrow.length) break;
        } catch {
          /* keep scanning */
        }
      }
      plan = mergePlanWithPersisted(plan, outDir, now);
    }
    scoreboardMerged = merged;
    slatesToPublish = resolveSlatesToPublish(plan, merged);
    unionSlate = dedupeGames(slatesToPublish.flat());
  } catch (e) {
    console.error("ESPN scoreboard error:", e);
    sources.espn = "failed";
  }
  if (!slatesToPublish.length) {
    const plan = mergePlanWithPersisted({ today: [], tomorrow: [] }, outDir, now);
    slatesToPublish = slatesToPublishFromPlan(plan.today, plan.tomorrow);
    unionSlate = dedupeGames(slatesToPublish.flat());
    console.log(
      `dual-slate: scoreboard empty · restored from disk today=${plan.today.length} tomorrow=${plan.tomorrow.length}`
    );
  }
  try {
    const cachePath = path.join(outDir, TEAM_PPG_CACHE_FILE);
    const prior = readJsonFile<TeamPpgCacheFile | null>(cachePath, null);
    const next = applyScoreboardsToTeamPpgCache(
      prior?.version === 1 ? prior : emptyTeamPpgCache(now),
      scoreboardRaws
    );
    atomicWriteJsonSync(cachePath, next);
    teamSeasonPpgByTeamId = teamPpgMapFromCache(next);
    console.log(`team ppg cache: ${Object.keys(next.teams).length} teams tracked`);
  } catch (e) {
    console.warn("team ppg cache:", e instanceof Error ? e.message : e);
  }
  const slate = unionSlate;

  const slateByTeam = new Map<string, string>();
  for (const g of slate) {
    slateByTeam.set(g.homeTeamId, g.id);
    slateByTeam.set(g.awayTeamId, g.id);
  }

  let injuries: InjuryEntry[] = [];
  if (cacheOnly) {
    injuries = loadPreviousInjuries(outDir);
    const tip = slateTipDateFromGames(unionSlate);
    if (tip) {
      const dated = path.join(outDir, tip, "injuries.json");
      if (fs.existsSync(dated)) {
        try {
          injuries = JSON.parse(fs.readFileSync(dated, "utf8")) as InjuryEntry[];
        } catch {
          /* keep root injuries */
        }
      }
    }
  } else try {
    const rawInj = await fetchLeagueInjuries();
    injuries = parseEspnLeagueInjuries(rawInj, slateByTeam);
  } catch {
    sources.espn = sources.espn === "failed" ? "failed" : "stale";
  }

  const playerTeamLookup = new Map<
    string,
    { teamId: string; teamName: string; playerId: string }
  >();

  const teamIds = [...new Set(slate.flatMap((g) => [g.homeTeamId, g.awayTeamId]))];
  const slateTeamSet = new Set(teamIds);
  injuries = injuries.filter((i) => slateTeamSet.has(i.teamId));

  const gameLogCache = loadGameLogCache(outDir);
  const baselineGameLogCache = structuredClone(gameLogCache);
  const baselineGameLogKeys = recordKeyCount(gameLogCache);
  const baselineH2hSeasonCache = loadH2hSeasonCache(outDir);
  const baselineH2hSeasonKeys = recordKeyCount(baselineH2hSeasonCache);
  const espnDegraded = () => sources.espn !== "ok";
  const postTipOff = () => isPostTipOff(now, unionSlate);
  const blockEspnShrink = () => espnDegraded() || postTipOff();
  let leagueBackfillReport: LeagueBackfillReport | undefined;
  type EspnRosterRaw = {
    team?: { displayName?: string; abbreviation?: string };
    athletes?: {
      id: string;
      displayName?: string;
      fullName?: string;
      position?: { abbreviation?: string };
      age?: number;
      headshot?: { href?: string };
    }[];
  };
  let espnRosterFetch: { tid: string; raw: EspnRosterRaw }[] = [];
  let rostersFileForSlate: RostersFile | null = null;
  if (cacheOnly) {
    const stored = readRostersFile(outDir);
    const byTeam = new Map<string, EspnRosterRaw>();
    for (const p of stored?.players ?? []) {
      if (!teamIds.includes(p.teamId)) continue;
      const raw = byTeam.get(p.teamId) ?? {
        team: { displayName: p.teamName },
        athletes: [],
      };
      raw.athletes = raw.athletes ?? [];
      raw.athletes.push({
        id: p.playerId,
        displayName: p.name,
        fullName: p.name,
        position: { abbreviation: p.position },
      });
      byTeam.set(p.teamId, raw);
      playerTeamLookup.set(normalizePlayerName(p.name), {
        teamId: p.teamId,
        teamName: p.teamName,
        playerId: p.playerId,
      });
    }
    espnRosterFetch = [...byTeam.entries()].map(([tid, raw]) => ({ tid, raw }));
    rostersFileForSlate = stored;
  }
  try {
    if (cacheOnly) {
      /* roster already loaded from rosters.json */
    } else espnRosterFetch = await mapPool(teamIds, 4, async (tid) => {
      const raw = (await fetchRoster(tid)) as EspnRosterRaw;
      return { tid, raw };
    });

    for (const { tid, raw } of espnRosterFetch) {
      const data = raw as { team?: { displayName?: string }; athletes?: { id: string; displayName?: string; fullName?: string }[] };
      const teamName = data.team?.displayName ?? "";
      for (const a of data.athletes ?? []) {
        const name = a.displayName ?? a.fullName ?? "";
        playerTeamLookup.set(normalizePlayerName(name), {
          teamId: tid,
          teamName,
          playerId: a.id,
        });
      }
    }
  } catch {
    sources.espn = sources.espn === "failed" ? "failed" : "stale";
  }

  let nbaOfficialUrl: string | undefined;
  let nbaOfficialLastTriedUrl: string | undefined;
  let officialParsedRows: OfficialPdfRow[] = [];
  let baseOfficialReport:
    | import("../lib/types.js").OfficialReportMeta
    | undefined;
  if (!cacheOnly) try {
    const pdfOutcome = await fetchLatestInjuryPdf(now, {
      slateEtYmds: slateUsEtGameDates(slate),
    });
    if (pdfOutcome.ok) {
      const pdf = pdfOutcome.result;
      nbaOfficialUrl = pdf.url;
      sources.nbaOfficial = "ok";
      officialParsedRows = parsePdfInjuries(pdf.text);
      const merged = mergeOfficialPdfIntoInjuries({
        injuries,
        officialRows: officialParsedRows,
        slate,
        slateByTeam,
        playerTeamLookup,
        pdfUrl: pdf.url,
        fallbackReportTime: now.toISOString(),
      });
      injuries = merged.injuries;
      baseOfficialReport = merged.officialReport;
      if (shouldWarnOfficialReportUnapplied(slate, merged.officialReport, now)) {
        const line = officialReportUnappliedAdminLine(merged.officialReport);
        console.warn(`nbaOfficial: ${line}`);
      }
    } else {
      if (pdfOutcome.blocked403) {
        console.log("nba pdf blocked (403), using ESPN injuries");
      }
      sources.nbaOfficial = "stale";
      const last = pdfOutcome.tryLog[pdfOutcome.tryLog.length - 1];
      nbaOfficialLastTriedUrl = last?.url;
    }
  } catch (e) {
    console.warn("nbaOfficial PDF error:", e instanceof Error ? e.message : e);
    sources.nbaOfficial = "stale";
  }
  if (cacheOnly) sources.nbaOfficial = "stale";

  const players: ModelPlayer[] = [];
  const rosterIds = new Set<string>();
  const playerSkips: PricedPlayerDrop[] = [];
  const failedRosterTeamIds = new Set<string>();
  const summaryCache = new Map<string, Awaited<ReturnType<typeof fetchSummary>>>();

  async function getSummary(id: string) {
    if (!summaryCache.has(id)) {
      summaryCache.set(id, await fetchSummary(id));
    }
    return summaryCache.get(id)!;
  }

  try {
    const rosterPlayers =
      espnRosterFetch.length > 0
        ? espnRosterFetch
        : await mapPool(teamIds, 2, async (tid) => {
            try {
              const raw = (await fetchRoster(tid)) as {
                team?: { displayName?: string; abbreviation?: string };
                athletes?: {
                  id: string;
                  displayName?: string;
                  fullName?: string;
                  position?: { abbreviation?: string };
                  age?: number;
                  headshot?: { href?: string };
                }[];
              };
              if (!raw.athletes?.length) failedRosterTeamIds.add(tid);
              return { tid, raw };
            } catch {
              failedRosterTeamIds.add(tid);
              return {
                tid,
                raw: {
                  team: undefined as { displayName?: string; abbreviation?: string } | undefined,
                  athletes: [] as {
                    id: string;
                    displayName?: string;
                    fullName?: string;
                    position?: { abbreviation?: string };
                    age?: number;
                    headshot?: { href?: string };
                  }[],
                },
              };
            }
          });

    type AthleteMeta = NonNullable<
      NonNullable<(typeof rosterPlayers)[0]["raw"]["athletes"]>[number]
    >;
    const tasks: { athleteId: string; teamId: string; teamName: string; meta: AthleteMeta }[] = [];
    for (const { tid, raw } of rosterPlayers) {
      const teamName = raw.team?.displayName ?? "";
      for (const a of raw.athletes ?? []) {
        tasks.push({ athleteId: a.id, teamId: tid, teamName, meta: a });
      }
    }

    let cacheHits = 0;
    await mapPool(tasks, 8, async (task) => {
      try {
        const headshotHref = task.meta.headshot?.href ?? "";
        let logs = getCachedLogs(gameLogCache, task.athleteId, now);
        if (!logs && cacheOnly) {
          const row = gameLogCache[task.athleteId];
          if (row?.logs?.length) logs = normalizeLogsForPlayer(row.logs);
        }
        if (logs) {
          cacheHits += 1;
        } else if (cacheOnly) {
          playerSkips.push({
            name: task.meta.displayName ?? task.meta.fullName ?? task.athleteId,
            reason: "log fetch failed",
          });
          return;
        } else {
          const logRaw = await fetchPlayerGameLog(task.athleteId);
          const headshot = espnHeadshotUrl(task.athleteId, headshotHref);
          logs = cacheLogsFromRaw(
            gameLogCache,
            task.athleteId,
            logRaw,
            headshot,
            now,
            task.teamId,
            {
              playerName: task.meta.displayName ?? task.meta.fullName,
              position: task.meta.position?.abbreviation ?? "G",
            }
          );
        }
        logs = normalizeLogsForPlayer(logs);
        const playerName = task.meta.displayName ?? task.meta.fullName ?? "";
        const slateTeamIds = new Set(slate.flatMap((g) => [g.homeTeamId, g.awayTeamId]));
        const resolved = resolveSlateTeamId({
          rosterTeamId: task.teamId,
          logs,
          slateTeamIds,
        });
        const teamId = resolved.teamId;
        const rateLogs = logsForModelRates(logs);
        if (rateLogs.length < 3) {
          playerSkips.push({ name: playerName, reason: "no projection" });
          return;
        }

        const avgMin = rateLogs.reduce((s, g) => s + g.minutes, 0) / rateLogs.length;
        if (avgMin < 12) {
          playerSkips.push({ name: playerName, reason: "minutes under 12" });
          return;
        }

        const recentIds = cacheOnly ? [] : logs.slice(0, 5).map((g) => g.gameId);
        if (Q1_PER_QUARTER_GAME_LOGS_TRUSTED) {
          for (const gid of recentIds) {
            try {
              const sum = await getSummary(gid);
              const plays = (sum as { plays?: unknown }).plays;
              if (!plays) continue;
              const q1 = parseQ1FromPlays(
                plays as Parameters<typeof parseQ1FromPlays>[0],
                task.athleteId
              );
              const entry = logs.find((g) => g.gameId === gid);
              if (entry) Object.assign(entry, { q1Pts: q1.pts, q1Reb: q1.reb, q1Ast: q1.ast });
            } catch {
              /* skip q1 for this game */
            }
          }
        }

        const game = slate.find((g) => g.homeTeamId === teamId || g.awayTeamId === teamId);
        if (!game) {
          playerSkips.push({ name: playerName, reason: "not on slate" });
          return;
        }

        const home = game.homeTeamId === teamId;
        const opponent = home ? game.awayTeam : game.homeTeam;
        const opponentTeamId = home ? game.awayTeamId : game.homeTeamId;
        const teamName = home ? game.homeTeam : game.awayTeam;

        rosterIds.add(task.athleteId);
        players.push({
          id: task.athleteId,
          name: playerName,
          teamId,
          teamName,
          position: task.meta.position?.abbreviation ?? "G",
          age: task.meta.age,
          headshotUrl: espnHeadshotUrl(task.athleteId, headshotHref),
          gameLogs: logs,
          seasonAvgMinutes: avgMin,
          gameId: game.id,
          opponent,
          opponentTeamId,
        });
      } catch {
        const name = task.meta.displayName ?? task.meta.fullName ?? task.athleteId;
        playerSkips.push({ name, reason: "log fetch failed" });
      }
    });
    const backfillTasks = tasks.map((t) => ({
      athleteId: t.athleteId,
      teamId: t.teamId,
    }));
    const backfill = cacheOnly
      ? { refreshed: 0 }
      : await backfillRosterLogsOnce(gameLogCache, backfillTasks, now, {
          concurrency: 3,
        });
    if (!cacheOnly) {
      const prunedRows = pruneGameLogCacheBeforeSeason(gameLogCache);
      if (prunedRows > 0) {
        console.log(`league backfill: pruned ${prunedRows} pre-season log rows from cache`);
      }
      leagueBackfillReport = await runLeagueSeasonBackfill(outDir, gameLogCache, {
        maxGames: Number(process.env.LEAGUE_BACKFILL_MAX_GAMES ?? 400),
        concurrency: 2,
        until: now,
      });
      const startedRepair = await repairStartedFlagsFromRecentFinals(gameLogCache, {
        until: now,
      });
      if (startedRepair.rowsTouched > 0) {
        console.log(
          `game-log started repair: ${startedRepair.rowsTouched} row(s) from ${startedRepair.gamesChecked} recent finals`
        );
      }
      for (const p of players) {
        const cached = gameLogCache[p.id]?.logs;
        if (cached?.length) {
          p.gameLogs = normalizeLogsForPlayer(cached);
        }
      }
    }
    const tipForRosters = slateTipDateFromGames(unionSlate) ?? slateTipDateFromGames(slate);
    const rostersBuilt: RostersFile = {
      updatedAt: now.toISOString(),
      ...(tipForRosters ? { slateDate: tipForRosters } : {}),
      players: playersFromEspnRosters(
        rosterPlayers.map(({ tid, raw }) => ({
          teamId: tid,
          teamName: raw.team?.displayName ?? "",
          athletes: raw.athletes ?? [],
        })),
        injuries
      ),
    };
    rostersFileForSlate = rostersBuilt;
    writeRostersFile(outDir, rostersBuilt);
    const rosterBackfill = backfillGameLogCacheFromRosters(gameLogCache, rostersFileForSlate);
    if (rosterBackfill > 0) {
      console.log(`rosters: backfilled cache meta for ${rosterBackfill} players`);
    }
    const rosterMissLog: string[] = [];
    injuries = enrichInjuriesWithRoster(injuries, rostersFileForSlate, rosterMissLog);
    if (rosterMissLog.length) {
      console.log(`rosters: ${rosterMissLog.length} injuries without roster id`);
    }

    if (!cacheOnly) {
      const slatePlayerIds = new Set(players.map((p) => p.id));
      const suspectReport = await validateGameLogCacheSuspects(outDir, gameLogCache, {
        playerIds: slatePlayerIds,
        concurrency: 3,
        now,
      });
      if (suspectReport.suspectCount > 0) {
        console.log(
          `game-log suspect: ${suspectReport.suspectCount} unresolved row(s) across slate (${suspectReport.repairedPlayers} players touched)`
        );
      }
      for (const p of players) {
        const cached = gameLogCache[p.id]?.logs;
        if (cached?.length) p.gameLogs = normalizeLogsForPlayer(cached);
      }
    }

    const nextGameLogKeys = recordKeyCount(gameLogCache);
    if (espnCacheShrinkBlocked(baselineGameLogKeys, nextGameLogKeys) && blockEspnShrink()) {
      warnEspnCacheShrinkBlocked("game-log-cache", baselineGameLogKeys, nextGameLogKeys);
      saveGameLogCache(outDir, baselineGameLogCache);
    } else {
      saveGameLogCache(outDir, gameLogCache);
    }
    console.log(
      `espn logs: ${players.length} players, ${cacheHits} game-log cache hits` +
        ` · backfill refreshed ${backfill.refreshed}`
    );
  } catch {
    sources.espn = sources.espn === "failed" ? "failed" : "stale";
  }

  let defenseBundle: import("../lib/defense-ratings.js").DefenseRatingsBundle = {
    defense: [],
    pace: [],
    unavailable: ["defense: not computed"],
  };
  let positionRanks = new Map<
    string,
    Partial<Record<"pts" | "reb" | "ast", import("../lib/player-position-rank.js").PlayerStatRankRow>>
  >();
  try {
    const playerMeta = new Map(
      players.map((p) => [p.id, { teamId: p.teamId, position: p.position }])
    );
    defenseBundle = buildDefenseRatings(gameLogCache, playerMeta);
    logDefenseSpotCheck(defenseBundle);
    fs.writeFileSync(
      path.join(outDir, "defense-ratings.json"),
      JSON.stringify(defenseBundle, null, 2)
    );
    console.log(
      `defense ranks: ${defenseBundle.defense.length} rows, pace ${defenseBundle.pace.length}`
    );
    positionRanks = buildPlayerPositionRanks(gameLogCache, playerMeta);
    console.log(`position rank table: ${positionRanks.size} players with ranks`);
  } catch (e) {
    console.warn("defense ratings:", e instanceof Error ? e.message : e);
  }

  const matchupSignalsEnabled =
    MATCHUP_ENABLED &&
    Boolean(leagueBackfillReport && matchupSignalsReady(leagueBackfillReport));
  if (!MATCHUP_ENABLED) {
    console.log("matchup signals off: MATCHUP_ENABLED=false");
  } else if (leagueBackfillReport && !matchupSignalsEnabled) {
    console.log(matchupGateLogLine(leagueBackfillReport));
  }

  await refreshRecentFinalBoxScores(now, summaryCache);

  const oddsCachePath = path.join(outDir, "odds-cache.json");
  const cache: OddsCacheFile = loadOddsCache(oddsCachePath);
  const publishCacheOnlyEarly = publishReadsCacheOnly({
    publishNow,
    scheduled950,
    missedPublishSafety,
    forceOdds,
  });
  if (publishCacheOnlyEarly && compactOddsCacheForPublishRun(cache)) {
    console.log(
      "odds cache: publish-only — dropped global oddsMap (per-slate snapshots only)"
    );
  }
  const baselineOddsMap = { ...(cache.oddsMap ?? {}) };
  const baselineOddsMapKeys = oddsMapKeyCount(cache);
  const baselineLastPulled = cache.lastPulled;
  resetOddsDayIfNeeded(cache, now);
  console.log(
    `odds cache: ${baselineOddsMapKeys} global keys` +
      (cache.lastPulled ? ` · last pull ${cache.lastPulled}` : "")
  );
  const todayTip =
    slatesToPublish[0]?.length
      ? slateTipDateFromGames(slatesToPublish[0]) ?? sydneyDateString(now)
      : sydneyDateString(now);
  const nextSlateSource = scoreboardMerged.length ? scoreboardMerged : unionSlate;
  const nextSlateGamesEarly = nextSlateGamesFromMerged(nextSlateSource, now);
  const nextSlateTipEarly = slateTipDateFromGames(nextSlateGamesEarly) ?? undefined;
  const existingNextOfficial = nextSlateTipEarly
    ? loadOfficialCard(path.join(outDir, nextSlateTipEarly))
    : null;
  const nextSlateOfficialPublished = Boolean(
    existingNextOfficial?.publishedAt &&
      existingNextOfficial.slateDate === nextSlateTipEarly &&
      !republishCard
  );

  let oddsMap = cachedMapFromFile(cache);
  let allOddsMap = new Map<string, Record<string, number>>();
  let oddsPayloads: unknown[] = [];
  let oddsPulledAt = cache.lastPulled;
  const apiKey = loadOddsApiKey(rootDir);

  let publishNowProbeOnly = false;
  let fullSlateOddsIncomplete = false;
  type PublishVisibility = {
    publishSkipReason?: string;
    probedGames?: ProbedGameRow[];
    publishCheckedAt?: string;
  };
  let publishVisibility: PublishVisibility | undefined;
  const publishCacheOnly = publishCacheOnlyEarly;
  if (!publishCacheOnly && publishNow && nextSlateGamesEarly.length && apiKey) {
    const probe = await runPublishNowProbe(apiKey, nextSlateGamesEarly);
    if (probe.remaining != null) {
      cache.creditsRemaining = probe.remaining;
      cache.creditsRemainingAt = now.toISOString();
    }
    console.log(oddsCreditsLogLine(cache));
    const checkedAt = now.toISOString();
    if (!publishNowReady(probe.listed, probe.total, probe.anyProbedHasProps)) {
      console.log(publishNowProbeSkipMessage(probe.listed, probe.total));
      publishNowProbeOnly = true;
      publishVisibility = {
        publishSkipReason: formatPublishSkipAdminLine({
          probedGames: probe.probedGames,
          checkedAt,
          reason: "props",
          listed: probe.listed,
          total: probe.total,
        }),
        probedGames: probe.probedGames,
        publishCheckedAt: checkedAt,
      };
    }
  } else if (!publishCacheOnly && publishNow && !apiKey) {
    console.log("publish_now skipped: no ODDS_API_KEY");
    publishNowProbeOnly = true;
  }
  const unpulledBySlateDate = new Map<string, Set<string>>();
  const rankingBySlateDate = new Map<string, import("../lib/game-injury-ranking.js").GameInjuryRank[]>();
  let lastPullTrigger: OddsPullTrigger | undefined;
  let lastCreditsUsed = 0;
  let lastCreditsPerGame = 10;
  let lastQ1MarketsEnabled: boolean | undefined;
  let lastQ1MarketsBookies: string[] | undefined;
  let lastQ1MarketsNote: string | undefined;
  let oddsPullSucceeded = false;
  /** Slate whose prices came from this run's pull (or from-live); other slates keep only their own snapshot. */
  let freshOddsTip: string | undefined;
  const legacyOddsCache = !Object.keys(cache.bySlateDate ?? {}).length;

  const monthKey = sydneyYmd(now).slice(0, 7);
  let supabaseClient: SupabaseUpsertClient | null = null;
  let budgetFromDb: OddsBudgetConfig = { ...DEFAULT_ODDS_BUDGET };
  try {
    const supabaseConn = await createSupabaseClient(rootDir);
    supabaseClient = supabaseConn.client;
    if (supabaseClient) {
      const fromDb = await loadOddsBudgetFromSupabase(supabaseClient, monthKey);
      budgetFromDb = fromDb ? { ...DEFAULT_ODDS_BUDGET, ...fromDb } : { ...DEFAULT_ODDS_BUDGET };
      const merged = effectiveCreditsRemaining(
        cache.creditsRemaining,
        budgetFromDb.creditsRemaining
      );
      if (merged != null) {
        budgetFromDb.creditsRemaining = merged;
        cache.creditsRemaining = merged;
      }
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error(`supabase sync failed: ${msg}`);
    supabaseClient = null;
  }

  const nextSlateGames = nextSlateGamesFromMerged(nextSlateSource, now);
  const nextSlateTip = slateTipDateFromGames(nextSlateGames) ?? undefined;

  const skipOddsEnv =
    publishNowProbeOnly ||
    (injuryRefreshSkipsOdds() && !forceOdds && !publishNow);
  let pullTrigger = detectOddsPullTrigger(now, unionSlate, cache, {
    nextSlateOfficialPublished,
    pretipPull: budgetFromDb?.pretipPull ?? false,
    forceOdds,
    skipScheduled9pm: skipOddsEnv,
    nextSlateTipDate: nextSlateTip,
  });
  if (scheduled950 && !publishNowProbeOnly && !fromLive && !skipOddsEnv) {
    pullTrigger = "scheduled_950";
  }
  let scoutPriorSlate = resolveScoutPriorSlateGames(
    outDir,
    scoreboardMerged.length ? scoreboardMerged : unionSlate,
    now
  );
  if (scoutMode) {
    const { slateAllFinal } = await import("../lib/scout-slate-status.js");
    if (!slateAllFinal(scoutPriorSlate)) {
      try {
        const { finalsFromNbaScoreboard } = await import("../lib/lineup-refresh.js");
        const { observeLiveFinals } = await import("../lib/scout-window.js");
        const res = await fetch(
          "https://cdn.nba.com/static/json/liveData/scoreboard/todaysScoreboard.json",
          { headers: { Accept: "application/json", Referer: "https://www.nba.com/" } }
        );
        if (res.ok) {
          scoutPriorSlate = observeLiveFinals(
            scoutPriorSlate,
            finalsFromNbaScoreboard(await res.json()),
            now
          );
        }
      } catch {
        /* a missing board keeps the stored status; tip+3h only when that status is blank */
      }
    }
  }
  let scoutRunLog: string | undefined;
  let scoutPullSlot = "first";
  const scoutEnvBlock = scoutPipelineEnvBlock({
    scoutMode,
    publishNowProbeOnly,
    fromLive,
    skipOddsEnv,
    scheduled950,
    publishNow,
    apiKey,
  });
  if (scoutMode) {
    if (scoutEnvBlock) {
      scoutRunLog = scoutLogSkip(scoutEnvBlock);
    } else {
      const {
        loadScoutMeta,
        writeScoutMeta,
        recordScoutPropsProbe,
      } = await import("../lib/scout-budget.js");
      const indexNext = loadDataIndexFile(outDir)?.nextSlateDate;
      const scoutTarget =
        indexNext ??
        scoutTargetSlateDate(
          scoreboardMerged.length ? scoreboardMerged : unionSlate,
          now
        ) ??
        nextSlateTip;
      const scoutTargetGames =
        scoutTarget === nextSlateTip && nextSlateGames.length
          ? nextSlateGames
          : scoutTarget
            ? scoutTargetSlateGames(
                scoreboardMerged.length ? scoreboardMerged : unionSlate,
                now
              )
            : nextSlateGames;
      let scoutMeta = loadScoutMeta(outDir);
      const propsKnown = scoutMeta.propsPostedForTarget === true;
      const { scoutSlateOpenedLog, overlayLiveStatus, observeLiveFinals } = await import(
        "../lib/scout-window.js"
      );
      const scoutPriorLive = observeLiveFinals(
        overlayLiveStatus(
          scoutPriorSlate,
          scoreboardMerged.length ? scoreboardMerged : unionSlate
        ),
        scoreboardMerged.length ? scoreboardMerged : unionSlate,
        now
      );
      const openedLine = scoutSlateOpenedLog(scoutPriorLive, now);
      if (openedLine) console.log(openedLine);
      const plan = planScoutOddsTick(
        now,
        scoutMeta,
        scoutPriorLive,
        scoutTarget,
        cache.creditsRemaining,
        propsKnown
      );
      pullTrigger = null;
      if (plan.windowOpen && plan.targetSlateDate) {
        if (apiKey && plan.propsProbeDue) {
          const probe = await runPublishNowProbe(apiKey, scoutTargetGames);
          scoutMeta = recordScoutPropsProbe(scoutMeta, now, probe.creditsUsed, {
            targetSlateDate: plan.targetSlateDate,
            propsPosted: probe.anyProbedHasProps,
            apiCreditsRemaining: probe.remaining,
          });
          writeScoutMeta(outDir, scoutMeta);
          scoutRunLog = scoutLogPropsProbe(
            probe.creditsUsed,
            probe.anyProbedHasProps
          );
          if (probe.remaining != null) {
            cache.creditsRemaining = probe.remaining;
            cache.creditsRemainingAt = now.toISOString();
          }
        }
        const planAfterProbe = planScoutOddsTick(
          now,
          scoutMeta,
          scoutPriorLive,
          scoutTarget,
          cache.creditsRemaining,
          scoutMeta.propsPostedForTarget === true
        );
        const trigger = scoutPullTriggerFromPlan(planAfterProbe);
        if (trigger) {
          pullTrigger = trigger;
          scoutPullSlot = planAfterProbe.pullSlot ?? "first";
        } else if (!scoutRunLog) {
          scoutRunLog = scoutLogSkip(
            scoutOddsDeclineReason(
              planAfterProbe,
              scoutMeta,
              now,
              cache.creditsRemaining,
              apiKey
            )
          );
        }
      } else if (!scoutRunLog) {
        const declinePlan = planScoutOddsTick(
          now,
          scoutMeta,
          scoutPriorSlate,
          scoutTarget,
          cache.creditsRemaining,
          propsKnown
        );
        scoutRunLog = scoutLogSkip(
          scoutOddsDeclineReason(
            declinePlan,
            scoutMeta,
            now,
            cache.creditsRemaining,
            apiKey
          )
        );
      }
    }
  }
  if ((publishNow || missedPublishSafety) && !publishNowProbeOnly && !fromLive) {
    pullTrigger = "scheduled_9pm";
  }
  if (skipOddsEnv && (pullTrigger === "scheduled_9pm" || pullTrigger === "scheduled_950")) {
    pullTrigger = detectOddsPullTrigger(now, unionSlate, cache, {
      pretipPull: budgetFromDb?.pretipPull ?? false,
      skipScheduled9pm: true,
    });
  }
  if (skipOddsEnv && pullTrigger !== "pretip") pullTrigger = null;
  if (publishCacheOnly) pullTrigger = null;

  const eveningSydney = sydneyHour(now) >= 21 && sydneyHour(now) < 22;
  if (eveningSydney && !forceOdds && !fromLive && !publishNow) {
    const pulled = new Set(cache.pullSlotsToday ?? []);
    if (pullTrigger === "scheduled_9pm" || pullTrigger === "scheduled_950") {
      console.log("scheduled: acted");
    } else if (nextSlateOfficialPublished && existingNextOfficial?.publishedAt) {
      console.log(
        `already published at ${existingNextOfficial.publishedAt}, skipping pull`
      );
    } else if (nextSlateTip && nextSlateTip !== sydneyTomorrowYmd(now)) {
      console.log(`scheduled: skipped — next slate ${nextSlateTip} is priced on its eve, not tonight`);
    } else if (pulled.has("scheduled_9pm") || pulled.has("scheduled_950")) {
      console.log("scheduled: already done");
    } else if (
      nextSlateTip &&
      cache.lastScheduled9pmSlate === nextSlateTip
    ) {
      console.log("scheduled: already done");
    }
  }

  let usedLiveOddsPull = false;
  let publishedPicksCount = 0;
  let pulledPropPayloads = new Map<string, unknown>();

  if (fromLive) {
    try {
      const published = await fetchPublishedBundle();
      const maps = oddsMapsFromPublished(published.picks, published.oddsCache);
      oddsMap = maps.best;
      allOddsMap = maps.all;
      oddsPulledAt = published.oddsCache.lastPulled ?? published.fetchedAt;
      if (published.oddsCache.oddsMap) {
        cache.oddsMap = published.oddsCache.oddsMap;
        cache.lastPulled = published.oddsCache.lastPulled;
        cache.creditsRemaining = published.oddsCache.creditsRemaining;
        cache.pullSlotsToday = published.oddsCache.pullSlotsToday;
      }
      publishedPicksCount = published.picks.length;
      freshOddsTip = todayTip;
      sources.odds = "ok (from-live pages)";
      usedLiveOddsPull = true;
      console.log(
        `from-live: loaded Pages odds (${publishedPicksCount} legs, cache keys ${Object.keys(published.oddsCache.oddsMap ?? {}).length})`
      );
    } catch (e) {
      console.error("from-live Pages fetch failed:", e);
      sources.odds = "failed (from-live pages)";
    }
  } else if (!apiKey) {
    sources.odds = "stale";
  } else if (
    cache.creditsRemaining != null &&
    shouldPauseOdds(
      cache.creditsRemaining,
      budgetFromDb?.monthlyLimit ?? DEFAULT_ODDS_MONTHLY_LIMIT,
      pullReserveCredits
    )
  ) {
    sources.odds = "paused (credit limit)";
  } else if (pullTrigger) {
    const targetSlate =
      pullTrigger === "scheduled_9pm" ||
      pullTrigger === "scheduled_950" ||
      pullTrigger === "scout" ||
      forceOdds
        ? nextSlateGamesFromMerged(nextSlateSource, now).length
          ? nextSlateGamesFromMerged(nextSlateSource, now)
          : unionSlate
        : unionSlate;
    const preview = runModel({
      rootDir,
      slate: targetSlate,
      injuries,
      players: filterPlayersForSlate(players, targetSlate),
      rosterIds,
      oddsMap: expandOddsMapForPlayers(oddsMap, players.map((p) => p.name)),
      metaSources: sources,
      teamSeasonPpgByTeamId,
    });
    try {
      const pull = await pullBudgetedOddsForSlate({
        apiKey,
        targetSlate,
        unionSlate,
        injuries,
        picksForRanking: preview.picks,
        cache,
        now,
        budget: {
          monthlyLimit: budgetFromDb?.monthlyLimit ?? DEFAULT_ODDS_MONTHLY_LIMIT,
          resetDay: budgetFromDb?.resetDay ?? 1,
          pretipPull: budgetFromDb?.pretipPull ?? false,
          creditsRemaining: effectiveCreditsRemaining(
            cache.creditsRemaining,
            budgetFromDb?.creditsRemaining
          ),
          creditsPerGame: budgetFromDb?.creditsPerGame ?? 10,
          reserveCredits: pullReserveCredits,
        },
        trigger: pullTrigger,
        targetSlateDate: slateTipDateFromGames(targetSlate) ?? undefined,
        fixedGameCount: forceOdds && fixedOddsGames > 0 ? fixedOddsGames : undefined,
        publishNow,
        dataRoot: outDir,
        pullGameLines:
          pullTrigger === "pretip" ||
          pullTrigger === "scheduled_9pm" ||
          pullTrigger === "scheduled_950" ||
          publishNow,
      });
      if (pull) {
        oddsMap = pull.oddsMap;
        allOddsMap = pull.allOddsMap;
        oddsPayloads = pull.payloads;
        pulledPropPayloads = pull.payloadByGameId;
        const propTip = slateTipDateFromGames(targetSlate);
        if (propTip && (scheduled950 || publishNow)) {
          cache.missingPropGames = noteMissingPropGames({
            prior: cache.missingPropGames,
            slateDate: propTip,
            slate: targetSlate,
            payloadByGameId: pull.payloadByGameId,
            now,
            recordNewGaps: true,
          });
        }
        const pulledAnything = pull.pulledGameIds.size > 0 && pull.creditsUsed > 0;
        if (pulledAnything) {
          oddsPullSucceeded = true;
          freshOddsTip = slateTipDateFromGames(targetSlate) ?? undefined;
          oddsPulledAt = now.toISOString();
          cache.lastPulled = oddsPulledAt;
          recordOddsPull(
            cache,
            now,
            pullTrigger,
            pullTrigger === "scheduled_9pm" ? nextSlateTip : undefined
          );
        } else {
          console.log("odds pull: empty — keeping prior cache and lastPulled");
        }
        sources.odds = pulledAnything ? "ok" : "stale";
        usedLiveOddsPull = pulledAnything;
        lastPullTrigger = pullTrigger;
        lastCreditsUsed = pull.creditsUsed;
        lastCreditsPerGame = pull.creditsPerGame;
        lastQ1MarketsEnabled = pull.q1MarketsEnabled;
        lastQ1MarketsBookies = pull.q1MarketsBookies;
        lastQ1MarketsNote = pull.q1MarketsNote;
        if (pull.q1MarketsNote) {
          console.log(`odds pull: ${pull.q1MarketsNote}`);
        }
        const officialFullPull =
          publishNow || pullTrigger === "scheduled_9pm";
        if (
          officialFullPull &&
          pull.unpulledGameIds.size > 0 &&
          targetSlate.length > 0
        ) {
          fullSlateOddsIncomplete = true;
          console.log(
            `official publish: partial odds ${pull.pulledGameIds.size}/${targetSlate.length} games — skip card`
          );
        }
        if (
          officialFullPull &&
          pull.creditsUsed === 0 &&
          pull.pulledGameIds.size === 0
        ) {
          fullSlateOddsIncomplete = true;
          if ((publishNow || pullTrigger === "scheduled_9pm") && !publishVisibility) {
            const checkedAt = now.toISOString();
            publishVisibility = {
              publishSkipReason: formatPublishSkipAdminLine({
                probedGames: [],
                checkedAt,
                reason: "credits",
              }),
              publishCheckedAt: checkedAt,
            };
          }
        }
        if (supabaseClient && pull.creditsUsed > 0) {
          await saveOddsBudgetAfterPull(supabaseClient, monthKey, {
            monthlyLimit: budgetFromDb?.monthlyLimit ?? DEFAULT_ODDS_MONTHLY_LIMIT,
            resetDay: budgetFromDb?.resetDay ?? 1,
            pretipPull: budgetFromDb?.pretipPull ?? false,
            creditsRemaining: pull.creditsRemaining,
            creditsPerGame: pull.creditsPerGame,
          });
        }
        const tip = slateTipDateFromGames(targetSlate);
        if (tip && pull.pulledGameIds.size && pull.unpulledGameIds.size) {
          unpulledBySlateDate.set(tip, pull.unpulledGameIds);
        }
        if (tip) rankingBySlateDate.set(tip, pull.ranking);
      }
    } catch {
      sources.odds = "stale";
    }
  } else if (Object.keys(cache.oddsMap ?? {}).length) {
    sources.odds = "ok";
  }

  const dueProps = dueMissingPropGames(cache.missingPropGames, now).filter(
    (g) => !pulledPropPayloads.has(g.gameId)
  );
  if (apiKey && dueProps.length && !fromLive && !publishCacheOnly) {
    const byId = new Map(unionSlate.map((g) => [g.id, g]));
    const games = dueProps.map((g) => byId.get(g.gameId)).filter((g): g is NonNullable<typeof g> => Boolean(g));
    try {
      const retry = await pullMissingPropGames({
        apiKey,
        games,
        now,
        dataRoot: outDir,
        creditsRemaining: cache.creditsRemaining,
        reserveCredits: pullReserveCredits,
      });
      if (retry.pulledGameIds.size) {
        oddsMap = mergeBestOddsMaps(oddsMap, retry.oddsMap, { postTipOff: isPostTipOff(now, unionSlate) });
        for (const [k, v] of retry.allOddsMap) allOddsMap.set(k, v);
        oddsPayloads.push(...retry.payloads);
        lastCreditsUsed += retry.creditsUsed;
        if (retry.creditsRemaining != null) {
          cache.creditsRemaining = retry.creditsRemaining;
          cache.creditsRemainingAt = now.toISOString();
        }
        usedLiveOddsPull = true;
      }
      cache.missingPropGames = noteMissingPropGames({
        prior: cache.missingPropGames,
        slateDate: dueProps[0]?.slateDate ?? "",
        slate: games,
        payloadByGameId: retry.payloadByGameId,
        now,
        recordNewGaps: false,
      });
    } catch (e) {
      console.warn("missing props retry:", e instanceof Error ? e.message : e);
    }
  }

  if (failedRosterTeamIds.size) {
    const pricedNames = new Set<string>();
    for (const key of oddsMap.keys()) {
      const name = key.split("|")[0]?.trim();
      if (name) pricedNames.add(normalizePlayerName(name));
    }
    const already = new Set(players.map((p) => normalizePlayerName(p.name)));
    const cachePlayers = Object.entries(gameLogCache).map(([id, row]) => ({
      id,
      name: row.playerName ?? "",
      teamId: row.teamId,
      position: row.position,
      headshot: row.headshot,
      logs: row.logs ?? [],
    }));
    const supplemented = playersFromLogsWhenRosterMisses({
      cachePlayers,
      alreadyNames: already,
      pricedNames,
      slate: unionSlate,
      injuries,
      onlyTeamIds: failedRosterTeamIds,
    });
    for (const row of supplemented.added) {
      rosterIds.add(row.id);
      players.push({ ...row, age: undefined });
    }
    playerSkips.push(...supplemented.drops);
    if (supplemented.added.length) {
      console.log(
        `roster miss: added ${supplemented.added.length} priced players from game logs`
      );
    }
  }

  const playerNames = players.map((p) => p.name);
  const playerTeamIds = new Map(
    players.map((p) => [normalizePlayerName(p.name), p.teamId])
  );
  const pulledOddsExpanded = expandOddsMapForPlayers(oddsMap, playerNames);
  const extractedKeyList = [...oddsMap.keys()];

  if (nextSlateTip && !cacheOnly) {
    const slatePlayers = filterPlayersForSlate(players, nextSlateGames);
    try {
      await ensurePlayerTracking(rootDir, nextSlateTip, slatePlayers);
    } catch (e) {
      console.warn("tracking refresh failed:", e);
    }
  }

  if (!cacheOnly) try {
    const byId = new Map(players.map((p) => [p.id, p]));
    let h2hReady = 0;
    const h2hSeasonCache = structuredClone(baselineH2hSeasonCache);
    await mapPool([...byId.values()], 4, async (p) => {
      const merged = await ensureH2hSeasonLogs({
        rootDir: outDir,
        playerId: p.id,
        asOf: now,
        cache: h2hSeasonCache,
      });
      if (merged.length) {
        p.h2hLogs = merged;
        h2hReady += 1;
      }
    });
    console.log(`h2h season logs: ${h2hReady}/${byId.size} players (${3} ESPN seasons)`);
    const prunedH2h = pruneH2hSeasonCacheBeyondModelWindow(h2hSeasonCache, now);
    const mergedH2h = mergeH2hSeasonCaches(baselineH2hSeasonCache, prunedH2h);
    const nextH2hKeys = recordKeyCount(mergedH2h);
    if (espnCacheShrinkBlocked(baselineH2hSeasonKeys, nextH2hKeys) && blockEspnShrink()) {
      warnEspnCacheShrinkBlocked("h2h-season-cache", baselineH2hSeasonKeys, nextH2hKeys);
      saveH2hSeasonCache(outDir, baselineH2hSeasonCache);
    } else {
      saveH2hSeasonCache(outDir, mergedH2h);
    }
  } catch (e) {
    console.warn("h2h season logs:", e instanceof Error ? e.message : e);
  }

  atomicWriteJsonSync(oddsCachePath, cache);

  let scoutLastPullAt: string | undefined;
  try {
    const { loadScoutMeta } = await import("../lib/scout-budget.js");
    scoutLastPullAt = loadScoutMeta(outDir)?.lastPullAt;
  } catch {
    scoutLastPullAt = undefined;
  }

  const indexEntries: import("../lib/data-index.js").DataIndexDateEntry[] = [];
  let todayPicks: ReturnType<typeof runModel>["picks"] = [];
  let todayMultis: ReturnType<typeof runModel>["multis"] = [];
  let lastPricingMapSize = 0;

  for (const oneSlate of slatesToPublish) {
    const tip = slateTipDateFromGames(oneSlate);
    const slateMaps = tip
      ? resolveSlateOddsMaps(cache, tip, oneSlate, playerNames, playerTeamIds)
      : {
          best: pulledOddsExpanded,
          all: allOddsMap,
          lastPulled: oddsPulledAt,
        };
    const freshForSlate =
      legacyOddsCache ||
      (tip != null && tip === freshOddsTip) ||
      (publishCacheOnly && Boolean(tip && cache.bySlateDate?.[tip]?.lastPulled));
    const slateBest = freshForSlate
      ? mergePricingMaps(slateMaps.best, pulledOddsExpanded)
      : slateMaps.best;
    const slateAll = new Map(slateMaps.all);
    if (freshForSlate) for (const [k, v] of allOddsMap) slateAll.set(k, v);
    for (const [k, v] of slateAll) {
      const [name, market, line] = k.split("|");
      for (const p of players) {
        if (normalizePlayerName(p.name) === name) {
          slateAll.set(`${p.name}|${market}|${line}`, v);
          slateAll.set(`${normalizePlayerName(p.name)}|${market}|${line}`, v);
        }
      }
    }
    const pricingOdds = expandOddsMapForPlayers(slateBest, playerNames);
    lastPricingMapSize = pricingOdds.size;
    const slatePulledAt =
      tip != null
        ? resolveSlateOddsPulledAt({
            slateDate: tip,
            cache,
            scoutLastPullAt,
            runPullAt: freshForSlate ? oddsPulledAt ?? undefined : undefined,
            publishCacheOnly,
          })
        : freshForSlate
          ? oddsPulledAt ?? slateMaps.lastPulled
          : slateMaps.lastPulled;
    if (tip && !slateBest.size) {
      console.log(`odds: slate ${tip} · no prices yet (model legs only, no odds credits spent)`);
    }
    if (tip && !cacheOnly) {
      try {
        await refreshLineupsForSlate({
          rootDir,
          slateDate: tip,
          slate: oneSlate,
          players,
          now,
        });
      } catch (err) {
        console.warn("lineup refresh failed:", err instanceof Error ? err.message : err);
      }
    }
    const entry = writeSlateBundle({
      rootDir,
      rootOutDir: outDir,
      slate: oneSlate,
      injuriesAll: injuries,
      playersAll: players,
      rosterIds,
      playerSkips,
      oddsMap: pricingOdds,
      allOddsMap: slateAll,
      oddsPulledAt: slatePulledAt,
      oddsPayloads: tip === nextSlateTip ? oddsPayloads : [],
      sources,
      cache,
      now,
      nbaOfficialUrl,
      nbaOfficialLastTriedUrl,
      ...(baseOfficialReport
        ? {
            officialReport: {
              ...baseOfficialReport,
              rowsMatchedToSlate: countRowsMatchedToSlate(
                officialParsedRows,
                oneSlate,
                playerTeamLookup
              ),
            },
            officialReportUnapplied:
              shouldWarnOfficialReportUnapplied(
                oneSlate,
                {
                  ...baseOfficialReport,
                  rowsMatchedToSlate: countRowsMatchedToSlate(
                    officialParsedRows,
                    oneSlate,
                    playerTeamLookup
                  ),
                },
                now
              )
                ? officialReportUnappliedAdminLine({
                    ...baseOfficialReport,
                    rowsMatchedToSlate: countRowsMatchedToSlate(
                      officialParsedRows,
                      oneSlate,
                      playerTeamLookup
                    ),
                  })
                : undefined,
          }
        : {}),
      unpulledGameIds: tip ? unpulledBySlateDate.get(tip) : undefined,
      skipOfficialPublish:
        skipOfficialPublish ||
        (scoutMode && !scheduled950) ||
        publishNowProbeOnly ||
        (fullSlateOddsIncomplete && tip === nextSlateTip),
      scoutDraft: scoutMode && !scheduled950 && tip === nextSlateTip,
      publishNow:
        publishNow &&
        !publishNowProbeOnly &&
        tip === nextSlateTip &&
        slateOfficialPublishWindowOpen(oneSlate, now, explicitPublishDate),
      republishCard,
      explicitPublishDate,
      ...(tip === nextSlateTip && lastQ1MarketsNote
        ? {
            q1MarketsEnabled: lastQ1MarketsEnabled,
            q1MarketsBookies: lastQ1MarketsBookies,
            q1MarketsNote: lastQ1MarketsNote,
          }
        : {}),
      ...(tip === nextSlateTip && publishVisibility
        ? {
            publishSkipReason: publishVisibility.publishSkipReason,
            probedGames: publishVisibility.probedGames,
            publishCheckedAt: publishVisibility.publishCheckedAt,
          }
        : {}),
      missedPublishSafety:
        missedPublishSafety && tip === nextSlateTip && !publishNowProbeOnly,
      speedAtPublish:
        slateOfficialPublishWindowOpen(oneSlate, now, explicitPublishDate) &&
        (scheduled950 ||
          missedPublishSafety ||
          (publishNow && !publishNowProbeOnly && tip === nextSlateTip)),
      speedScoutPull: scoutMode && (pullTrigger === "scout" || lastPullTrigger === "scout"),
      defense: defenseBundle,
      matchupSignalsEnabled,
      positionRanks,
      teamSeasonPpgByTeamId,
      gameLogCache,
      rostersFile: rostersFileForSlate ?? readRostersFile(outDir),
      scoutLastPullAt,
    });
    const forceOddsPullSucceeded = Boolean(forceOdds && oddsPullSucceeded);
    if (tip && (slateBest.size > 0 || forceOddsPullSucceeded)) {
      cacheSlateOddsSnapshot(
        cache,
        tip,
        snapshotFromPricingMaps(
          tip,
          slateBest,
          slateAll,
          slatePulledAt ?? now.toISOString(),
          unpulledBySlateDate.get(tip)?.size
            ? oneSlate
                .filter((g) => !unpulledBySlateDate.get(tip)!.has(g.id))
                .map((g) => g.id)
            : oneSlate.map((g) => g.id)
        )
      );
      cache.oddsMap = mergeGlobalOddsMapRecord(
        cache.oddsMap,
        oddsMapToRecord(slateBest),
        { forceOddsPullSucceeded }
      );
      console.log(
        `odds cache: slate ${tip} · ${slateBest.size} merged keys (${slateMaps.best.size} cached)`
      );
    } else if (tip && slateBest.size === 0 && baselineOddsMapKeys > 0) {
      console.log(`odds cache: slate ${tip} · skip empty snapshot (keep ${baselineOddsMapKeys} global keys)`);
    }
    if (entry) indexEntries.push(entry);
    if (tip === todayTip) {
      const picksPath = path.join(outDir, tip, "picks.json");
      const multisPath = path.join(outDir, tip, "multis.json");
      if (fs.existsSync(picksPath)) {
        todayPicks = JSON.parse(fs.readFileSync(picksPath, "utf8"));
        const multisRaw = JSON.parse(fs.readFileSync(multisPath, "utf8")) as {
          bets: typeof todayMultis;
        };
        todayMultis = multisRaw.bets;
      }
    }
  }

  if (cacheOnly) {
    console.log("cache-only: wrote slate bundles, skipping index and remote sync");
    return;
  }

  if (fromLive && usedLiveOddsPull && sources.odds.startsWith("ok") && todayPicks.length) {
    writeFromLiveOddsSnapshot(
      rootDir,
      snapshotFromPicks(todayPicks, oddsPulledAt ?? now.toISOString())
    );
  }

  const tatumLegs = todayPicks.filter((p) => p.playerName === "Jayson Tatum");
  if (tatumLegs.length || extractedKeyList.some((k) => k.includes("tatum"))) {
    tracePlayerOddsStages("Jayson Tatum", {
      extractedKeys: extractedKeyList,
      pricingMapSize: lastPricingMapSize,
      pricedLegs: tatumLegs,
    });
  }

  let history = loadHistory(rootDir);
  const baselineHistory = history;
  const baselineHistoryCount = historyEntryCount(history);
  const picksById = new Map(todayPicks.map((p) => [p.id, p]));
  const boxesByGame = await loadFinalBoxesForGrading(now, summaryCache);
  history = gradeOpenLegs(history, picksById, boxesByGame);
  history = appendRecommendations(history, todayPicks, todayMultis, todayTip);

  const forceOddsPullSucceeded = Boolean(forceOdds && oddsPullSucceeded);
  const finalKeys = oddsMapKeyCount(cache);
  if (
    oddsMapDowngradeBlocked(baselineOddsMapKeys, finalKeys, { forceOddsPullSucceeded })
  ) {
    console.warn(
      `odds cache: blocked downgrade ${baselineOddsMapKeys}→${finalKeys} keys — keeping restored map`
    );
    cache.oddsMap = baselineOddsMap;
    if (!oddsPullSucceeded && baselineLastPulled) {
      cache.lastPulled = baselineLastPulled;
    }
  }

  fs.mkdirSync(outDir, { recursive: true });
  const nextHistoryCount = historyEntryCount(history);
  if (espnCacheShrinkBlocked(baselineHistoryCount, nextHistoryCount) && blockEspnShrink()) {
    warnEspnCacheShrinkBlocked("history.json", baselineHistoryCount, nextHistoryCount);
    history = baselineHistory;
  }
  atomicWriteJsonSync(path.join(outDir, "history.json"), history);
  writeMarketPlattFile(outDir, history.legs);
  try {
    const { readAllSettledLegs } = await import("../lib/settled-legs-store.js");
    const {
      fitSettledLegCalibration,
      writeCalibrationLatestFile,
    } = await import("../lib/settled-leg-calibration.js");
    const settled = readAllSettledLegs(rootDir);
    if (settled.length) {
      writeCalibrationLatestFile(rootDir, fitSettledLegCalibration(settled));
    }
  } catch {
    /* optional */
  }
  atomicWriteJsonSync(oddsCachePath, cache);
  console.log(oddsCreditsLogLine(cache));
  let scoutPricedLegs = 0;
  if (nextSlateTip) {
    const picksPath = path.join(outDir, nextSlateTip, "picks.json");
    if (fs.existsSync(picksPath)) {
      const picks = JSON.parse(
        fs.readFileSync(picksPath, "utf8")
      ) as import("../lib/types.js").PickLeg[];
      scoutPricedLegs = picks.filter(
        (p) => p.bestPrice != null && Number.isFinite(p.bestPrice) && p.bestPrice > 1
      ).length;
    }
  }
  if (scoutMode && lastPullTrigger === "scout" && lastCreditsUsed > 0) {
    const { loadScoutMeta, writeScoutMeta, recordScoutPull } =
      await import("../lib/scout-budget.js");
    const { scoutWindowOpenReason } = await import("../lib/scout-window.js");
    const prior = loadScoutMeta(outDir);
    const next = recordScoutPull(prior, now, lastCreditsUsed, {
      apiCreditsRemaining: cache.creditsRemaining,
      targetSlateDate: nextSlateTip,
      priorSlate: scoutPriorSlate,
      openReason: scoutWindowOpenReason(scoutPriorSlate) ?? undefined,
      slotId: scoutPullSlot,
    });
    writeScoutMeta(outDir, next);
    scoutRunLog = scoutLogFullPull(scoutPullSlot, lastCreditsUsed, scoutPricedLegs);
  }
  if (scoutMode && scoutRunLog) {
    console.log(scoutRunLog);
  }
  const mergedIndexEntries = rebuildIndexEntriesFromDisk(indexEntries, outDir, now);
  const defaultSlate =
    slatesToPublish.find(
      (s) => slateTipDateFromGames(s) === pipelineSydneyDates(now).todayYmd
    ) ?? slatesToPublish[0] ?? [];
  let nextIndex = buildDataIndex(mergedIndexEntries, now, {
    defaultSlate,
  });
  const forwardGames =
    scoreboardMerged.length > 0 ? scoreboardMerged : unionSlate;
  const forwardMeta = forwardSlateMetadataFromGames(forwardGames, now);
  if (forwardMeta) {
    nextIndex = applyForwardMetadata(nextIndex, forwardMeta);
    console.log(
      `index forward: ${JSON.stringify({
        nextSlateDate: forwardMeta.nextSlateDate,
        nextPublishAt: forwardMeta.nextPublishAt,
        firstTipAt: forwardMeta.firstTipAt,
        games: forwardMeta.games,
      })}`
    );
  } else {
    nextIndex = {
      ...nextIndex,
      nextSlateDate: null,
      nextPublishAt: undefined,
      games: undefined,
    };
    console.log("index forward: null (no upcoming slate on scoreboard)");
  }
  const branchFolders = listDataBranchRetainedFolders(rootDir, now);
  const dropReason = indexRetentionDropReason(priorIndex, nextIndex, now, {
    dataBranchFolders: branchFolders,
  });
  if (dropReason) {
    console.error(`index guard: blocked — ${dropReason}`);
    process.exit(1);
  }
  nextIndex = nextPublishAtAfterOfficialRun(nextIndex, now, {
    publishNow,
    republishCard,
    entries: mergedIndexEntries,
  });
  for (const line of nextSlateRolloverAlertLines({
    now,
    dataRoot: outDir,
    index: nextIndex,
    priorSlate: scoutPriorSlate,
    expectedNextFolder: forwardMeta?.nextSlateDate ?? expectedNextSlateFolderYmd(forwardGames, now),
  })) {
    console.error(line);
  }
  writeDataIndex(outDir, nextIndex);

  for (const legacy of [
    "slate.json",
    "picks.json",
    "multis.json",
    "meta.json",
    "injuries.json",
    "odds-coverage.json",
    "official-card.json",
  ]) {
    const legacyPath = path.join(outDir, legacy);
    if (fs.existsSync(legacyPath)) fs.unlinkSync(legacyPath);
  }

  const syncBundles: SlateSyncBundle[] = [];
  for (const oneSlate of slatesToPublish) {
    const tip = slateTipDateFromGames(oneSlate);
    if (!tip) continue;
    const tipPayloads =
      tip === slateTipDateFromGames(nextSlateGames) ? oddsPayloads : [];
    const officialCard = loadOfficialCard(path.join(outDir, tip));
    const tipDir = path.join(outDir, tip);
    const picksForSync = fs.existsSync(path.join(tipDir, "picks.json"))
      ? (JSON.parse(
          fs.readFileSync(path.join(tipDir, "picks.json"), "utf8")
        ) as import("../lib/types.js").PickLeg[])
      : undefined;
    syncBundles.push({
      slateDate: tip,
      slate: oneSlate,
      injuries,
      players,
      picks: picksForSync,
      officialCard: officialCard ?? undefined,
      ranking: rankingBySlateDate.get(tip) ?? [],
      pullTrigger: tip === nextSlateTip ? lastPullTrigger : undefined,
      creditsUsed: tip === nextSlateTip ? lastCreditsUsed : undefined,
      creditsRemaining: cache.creditsRemaining,
      gamesPulled: [
        ...oneSlate
          .filter((g) => !unpulledBySlateDate.get(tip)?.has(g.id))
          .map((g) => g.id),
      ],
      oddsPayloads: tipPayloads.length ? tipPayloads : undefined,
      pulledAt: oddsPulledAt,
      cache,
      defense: defenseBundle,
    });
  }
  let republishApplied = false;
  if (republishCard) {
    const nextSlate = nextSlateGamesFromMerged(nextSlateSource, now);
    const nextTip = slateTipDateFromGames(nextSlate);
    if (!nextSlate.length || !nextTip) {
      logOfficialCard("blocked", "no next slate on board");
    } else if (slateFirstTipStarted(nextSlate, now)) {
      logOfficialCard("blocked", "next slate tip already started");
    } else if (!slateOfficialPublishWindowOpen(nextSlate, now, explicitPublishDate)) {
      logOfficialCard("blocked", "slate publish window not open");
    } else {
      const slateDir = path.join(outDir, nextTip);
      const picksPath = path.join(slateDir, "picks.json");
      const multisPath = path.join(slateDir, "multis.json");
      const metaPath = path.join(slateDir, "meta.json");
      const injPath = path.join(slateDir, "injuries.json");
      if (
        fs.existsSync(picksPath) &&
        fs.existsSync(multisPath) &&
        fs.existsSync(metaPath)
      ) {
        const meta = JSON.parse(fs.readFileSync(metaPath, "utf8"));
        const multisRaw = JSON.parse(fs.readFileSync(multisPath, "utf8")) as {
          bets: import("../lib/types.js").MultiBet[];
          notBuilt: import("../lib/types.js").MultiNotBuilt[];
        };
        const injuriesSnap = fs.existsSync(injPath)
          ? (JSON.parse(fs.readFileSync(injPath, "utf8")) as InjuryEntry[])
          : injuries;
        const picksSnap = JSON.parse(
          fs.readFileSync(picksPath, "utf8")
        ) as import("../lib/types.js").PickLeg[];
        const existing = loadOfficialCard(slateDir);
        if (republishCardIsLocked(existing, now, forceRepublish)) {
          logOfficialCard(
            "blocked",
            "card locked — official card published less than 30m ago (use force_republish)"
          );
        } else {
        const republishedAt = now.toISOString();
        const official = writeOfficialCard(slateDir, {
          now,
          slate: nextSlate,
          multis: multisRaw.bets,
          notBuilt: multisRaw.notBuilt,
          injuries: injuriesSnap,
          meta,
          picks: picksSnap,
          republishedAt,
          preservePublishedAt: existing?.publishedAt,
        });
        console.log(`official-card publish experimentalCard=${experimentalCardEnabled()}`);
        meta.officialCard = {
          lockedAt: official.lockedAt,
          publishedAt: official.publishedAt ?? official.lockedAt,
          republishedAt: official.republishedAt,
          slateDate: nextTip,
          bookie: official.bookie,
        };
        fs.writeFileSync(metaPath, JSON.stringify(meta, null, 2));
        logOfficialCard(
          existing ? "republished" : "published",
          `${nextTip}, ${official.bookie}`
        );
        republishApplied = true;
        const bundle = syncBundles.find((b) => b.slateDate === nextTip);
        if (bundle) bundle.officialCard = official;
        else {
          syncBundles.push({
            slateDate: nextTip,
            slate: nextSlate,
            injuries,
            players,
            ranking: rankingBySlateDate.get(nextTip) ?? [],
            officialCard: official,
          });
        }
        }
      } else {
        logOfficialCard("blocked", `missing JSON under ${nextTip}`);
      }
    }
  }

  if (republishCard && republishApplied) {
    const indexPath = path.join(outDir, "index.json");
    if (fs.existsSync(indexPath)) {
      const current = JSON.parse(fs.readFileSync(indexPath, "utf8")) as import("../lib/data-index.js").DataIndexFile;
      const published = current.dates.some((d) => d.status === "official");
      if (published) {
        writeDataIndex(outDir, {
          ...current,
          nextPublishAt: now.toISOString(),
        });
      }
    }
  }

  await safeFinalizePipelineSupabaseSync(rootDir, syncBundles);

  const headshotSlateDates = [
    ...new Set(
      slatesToPublish
        .map((s) => slateTipDateFromGames(s))
        .filter((d): d is string => Boolean(d))
    ),
  ];
  if (headshotSlateDates.length) {
    try {
      const headshotPlayerIds = collectPlayerIdsFromPublishedSlates(
        outDir,
        headshotSlateDates
      );
      const headshotStats = await downloadHeadshotsForPlayers(outDir, headshotPlayerIds, {
        now,
      });
      const picksPatched = applyHeadshotUrlsToSlatePicks(outDir, headshotSlateDates);
      console.log(
        `headshots: ${headshotStats.downloaded} downloaded, ${headshotStats.skipped} skipped, ${headshotStats.failed} failed · ${Math.round(headshotStats.totalBytes / 1024)} KiB · picks url patch ${picksPatched}`
      );
    } catch (e) {
      console.warn("headshots:", e instanceof Error ? e.message : e);
    }
  }

  console.log(
    `Pipeline OK: ${slatesToPublish.length} slate(s) · ${indexEntries.map((e) => `${e.date} ${e.multiCount}m`).join(", ")} (${fromLive ? "from-live" : "live"})`
  );
}

function dateFromYyyymmdd(s: string): Date {
  const y = Number(s.slice(0, 4));
  const m = Number(s.slice(4, 6)) - 1;
  const d = Number(s.slice(6, 8));
  return new Date(Date.UTC(y, m, d, 12, 0, 0));
}

async function maybeTomorrowBoard(
  now: Date,
  b2b: ReturnType<typeof createB2bScoreboardParser>
): Promise<SlateGame[]> {
  const tomorrow = new Date(now.getTime() + 86400000);
  const tEt = formatYyyymmddInZone(tomorrow, ET);
  try {
    const board = await fetchScoreboard(dateFromYyyymmdd(tEt));
    return await b2b.parseScoreboardForEtDay(tEt, board);
  } catch {
    return [];
  }
}

function dedupeGames(games: SlateGame[]): SlateGame[] {
  const m = new Map<string, SlateGame>();
  for (const g of games) m.set(g.id, g);
  return [...m.values()];
}

function loadOddsCache(p: string): OddsCacheFile {
  if (!fs.existsSync(p)) return {};
  try {
    return JSON.parse(fs.readFileSync(p, "utf8")) as OddsCacheFile;
  } catch {
    throw new Error(`corrupt odds-cache at ${p}`);
  }
}

function loadPreviousInjuries(outDir: string): InjuryEntry[] {
  const p = path.join(outDir, "injuries.json");
  if (!fs.existsSync(p)) return [];
  try {
    return JSON.parse(fs.readFileSync(p, "utf8"));
  } catch {
    return [];
  }
}

function diffInjuries(prev: InjuryEntry[], next: InjuryEntry[]): string[] {
  const lines: string[] = [];
  const prevMap = new Map(prev.map((i) => [i.playerId, i]));
  for (const n of next) {
    const p = prevMap.get(n.playerId);
    if (
      !p ||
      p.status !== n.status ||
      (n.status === "Out" || n.status === "Doubtful")
    ) {
      if (n.status === "Out" || n.status === "Doubtful") {
        lines.push(`${n.playerName} ${n.status.toLowerCase()} → check beneficiaries`);
      }
    }
    if (lines.length >= 3) break;
  }
  return lines;
}

async function refreshRecentFinalBoxScores(
  now: Date,
  cache: Map<string, unknown>
): Promise<void> {
  for (let i = 1; i <= 3; i++) {
    const d = new Date(now.getTime() - i * 86400000);
    const et = formatYyyymmddInZone(d, ET);
    try {
      const board = await fetchScoreboard(dateFromYyyymmdd(et));
      const data = board as { events?: { id: string; status?: { type?: { name?: string } } }[] };
      for (const ev of data.events ?? []) {
        if (!(ev.status?.type?.name ?? "").toLowerCase().includes("final")) continue;
        if (!cache.has(ev.id)) cache.set(ev.id, await fetchSummary(ev.id));
      }
    } catch {
      /* per-day failure ok */
    }
  }
}

async function loadFinalBoxesForGrading(
  now: Date,
  cache: Map<string, unknown>
): Promise<Map<string, Map<string, import("./espn-parse.js").BoxLine>>> {
  const boxesByGame = new Map<string, Map<string, import("./espn-parse.js").BoxLine>>();
  for (let i = 0; i <= 3; i++) {
    const d = new Date(now.getTime() - i * 86400000);
    const et = formatYyyymmddInZone(d, ET);
    try {
      const board = await fetchScoreboard(dateFromYyyymmdd(et));
      const data = board as { events?: { id: string; status?: { type?: { name?: string } } }[] };
      for (const ev of data.events ?? []) {
        if (!(ev.status?.type?.name ?? "").toLowerCase().includes("final")) continue;
        const sum =
          cache.get(ev.id) ?? (await fetchSummary(ev.id));
        cache.set(ev.id, sum);
        boxesByGame.set(ev.id, parseBoxscore(sum, (sum as { plays?: unknown }).plays));
      }
    } catch {
      /* continue */
    }
  }
  return boxesByGame;
}