import path from "path";
import type {
  InjuryEntry,
  PickLeg,
  PlayerProfile,
  SlateGame,
  MultiBet,
  MetaJson,
} from "../lib/types.js";
import { coalescePts } from "../lib/types.js";
import { appendInjuryCombineLog } from "../lib/injury-combine-log.js";
import { logsForModelRates, perMinuteRates, projectedMinutes, projectBaseline } from "../lib/baseline.js";
import {
  applyInjuryRedistribution,
  countOpponentOutBigs,
} from "../lib/injury-redistribution.js";
import { applyTeammateReturnRoleRisk } from "../lib/role-risk.js";
import { applyReturningNoHistory, type PlayerReturnContext } from "../lib/returning-teammate.js";
import { attachPriceOutlierAdminNotes } from "../lib/price-outlier.js";
import { attachPriceReasons } from "../lib/price-reason.js";
import { logInjuryAngleLegs } from "../lib/injury-angle-log.js";
import { logSlatePickReport } from "../lib/slate-pick-report.js";
import { applyContextAdjustments } from "../lib/context.js";
import { spreadBlowoutRisk } from "../lib/game-lines-consensus.js";
import { blowoutLegReason } from "../lib/blowout-leg-note.js";
import { buildLegsForPlayer, fairAndTakeAt } from "../lib/pricing.js";
import {
  applyModelToLastTenSanityBand,
  enforceMonotonicModelProbabilities,
} from "../lib/model-probability-ladder.js";
import { loadGameLogCache } from "../lib/game-log-cache.js";
import { playbookLogsByPlayer } from "../lib/point-in-time-audit.js";
import { assessR1Rate, r1RateOverProbability, R1_RATE_TAG, type R1RateAssessment } from "../lib/r1-rate.js";
import { filterCardLegsToLatestPull } from "../lib/latest-pull.js";
import { ensureOfferedBookieCacheLoaded } from "../lib/offered-bookie-lines-node.js";
import { buildMultis, type MultiBuildResult } from "../lib/multis.js";
import { logHeap } from "../lib/process-heap.js";
import { filterPicksWithSupportiveReasons } from "../lib/picks-supportive-filter.js";
import { logSupportiveExclusionsByMarket } from "../lib/leg-reason-supportive.js";
import { logMarketBlendSample } from "../lib/market-blend.js";
import { normalizePlayerName } from "../lib/player-names.js";
import { loadAliasMap } from "../lib/player-names-node.js";
import { legOddsLookupKey } from "../lib/odds.js";
import type { PlayerGameLog } from "../lib/types.js";
import {
  isPlayerExcluded,
  detectReturningFromNotes,
} from "../lib/player-eligibility.js";
import { buildRosterIndex } from "../lib/injury-match.js";
import {
  applyInjuryStatusLegTags,
  indexInjuriesForRoster,
} from "../lib/injury-leg-tags.js";
import { buildWhatChanged } from "../lib/what-changed.js";
import { passesAbsenceRotationGate, qualifiesStarter } from "../lib/starter-eligibility.js";
import { teamGamesChronological } from "../lib/teammate-log-absence.js";
import { returnFromInjuryRamp, RAMP_TAG } from "../lib/return-ramp.js";
import { diffNewsEvents, type NewsEvent } from "../lib/news-events.js";
import { rankNewsBeneficiaries, type NewsBeneficiary } from "../lib/absence-angle-engine.js";
import { leadNamedAngleReason } from "../lib/named-angle-reason.js";
import {
  isLikelyAbsenceTick,
  likelyAbsences,
  restedOnPriorBackToBack,
  type LikelyAbsence,
} from "../lib/likely-absences.js";
import {
  CONFIRMED_STARTER_TAG,
  NOT_STARTING_TAG,
  PROJECTED_STARTER_TAG,
  applyConfirmedBenchLegTags,
  confirmedLineupDue,
  confirmedLineupMisses,
  loadStoredConfirmedLineups,
  loadStoredDepthChartStarters,
  projectTeamStarters,
  teamGameStarterSets,
} from "../lib/projected-starters.js";
import type { H2hLineupContext } from "../lib/h2h-leg.js";
import type { DefenseRatingsBundle } from "../lib/defense-ratings.js";
import type { PlayerPositionRankMap } from "../lib/player-position-rank.js";
import { applyFormGuardExclusions, passesFormGuard } from "../lib/form-guard.js";
import { loadTrackingCacheFromDataRoot } from "../lib/player-tracking-cache.js";
import { blendRatesWithTracking } from "../lib/tracking-blend.js";
import { checkModelSanity, logModelSanity, type ModelSanityResult } from "../lib/model-sanity.js";
import {
  applyAngleFirstPickTags,
  buildAngleFirstContext,
} from "../lib/angle-first-official.js";
import { buildTeamMinutesForecast } from "../lib/minutes-forecast.js";
import {
  applyRoleAdjustedRates,
  projectFromForecastMinutes,
  isHubPasser,
} from "../lib/role-adjusted-projection.js";
import { isOutOrDoubtful } from "../lib/injury-match.js";
import {
  minutesForecastBacktestForceEnabled,
  minutesForecastLiveEnabled,
} from "../lib/minutes-forecast-config.js";
import { playbookEngineEnabled } from "../lib/playbook/config.js";
import { applyPlaybookToPicks, filterPlaybookPool } from "../lib/playbook/apply.js";
import {
  qualifiesDoubleUpEvValueFill,
  qualifiesMainPlayEvValueFill,
} from "../lib/main-play-ev-value-fill.js";
import { applyLegRules, sanitizePlaybookTagsAfterRules } from "../lib/leg-rules/index.js";
import { applyCheckPriceFlags } from "../lib/price-sanity.js";
import { applyQuestionableUsageRiskRules } from "../lib/questionable-usage-risk.js";
import { applyTeammateContingentBuildReasons } from "../lib/teammate-contingent-leg-reason.js";
import { refreshLegReasonLinesAfterRules } from "../lib/leg-rules/reason-sync.js";
import { applyLegReasonQuality } from "../lib/leg-reason-quality.js";
import {
  attachThinWithoutRedistributionReasons,
  sanitizeZeroLiftAbsenceAngles,
} from "../lib/absence-angle-leg-sanitize.js";
import { enrichLegStrengthOnPicks } from "../lib/leg-strength.js";
import {
  applyTeamAbsenceProjection,
  enrichAbsencePlaybookReasons,
} from "../lib/absence-angle-engine.js";
import { attachAbsencePerMinuteSupportReason } from "../lib/absence-per-minute-reason.js";
import {
  applyRankedAbsenceHeadlines,
  type AbsenceProjectionPlayerMeta,
} from "../lib/absence-projection-adjust.js";
import { applySharedBeneficiaryReasonsToPicks } from "../lib/injury-split-beneficiaries.js";
import { absenceAngleEngineEnabled } from "../lib/absence-angle-config.js";
import { rawModelProbability } from "../lib/model-prob-from-stats.js";
import { attachDoubleDoubleAngleTag } from "../lib/dd-td-angle.js";

export interface ModelPlayer extends PlayerProfile {
  gameId: string;
  opponent: string;
  opponentTeamId?: string;
  h2hLogs?: PlayerGameLog[];
}

export interface ModelRunInput {
  rootDir: string;
  slate: SlateGame[];
  injuries: InjuryEntry[];
  players: ModelPlayer[];
  rosterIds: Set<string>;
  oddsMap?: Map<string, { price: number; bookie: string }>;
  allOddsMap?: Map<string, Record<string, number>>;
  oddsPulledAt?: string;
  minEdge?: number;
  whatChanged?: string[];
  metaSources?: MetaJson["sources"];
  smallSlate?: boolean;
  defense?: DefenseRatingsBundle;
  matchupSignalsEnabled?: boolean;
  slateTipDate?: string;
  positionRanks?: PlayerPositionRankMap;
  teamSeasonPpgByTeamId?: Map<string, number>;
  /** When false (PIT/offline backtest), never write injury-combine-log.json. Default true. */
  persistInjuryCombineLog?: boolean;
  /** Clock for the 30-minute confirmed-lineup window. Defaults to now. */
  now?: Date;
  /** Injury rows from the previous tick. No file means this tick seeds, it does not alert. */
  priorInjuries?: InjuryEntry[];
  hadPriorInjuries?: boolean;
  /** Official publish build or a scout pull: write likely absences. */
  speedTick?: { atPublish?: boolean; scoutPull?: boolean };
  /** Offline fixtures: read caches from this dir (mirrors `public/data` layout). */
  dataRoot?: string;
}

export type ModelSpeed = {
  newsEvents: NewsEvent[];
  beneficiaries: (NewsBeneficiary & { absentPlayerId: string })[];
  rampSentences: { playerId: string; playerName: string; sentence: string }[];
  beforeTheNews: LikelyAbsence[];
  beforeTheNewsTick: boolean;
};

export function runModel(input: ModelRunInput): {
  picks: PickLeg[];
  multis: MultiBet[];
  multisPayload: MultiBuildResult;
  meta: MetaJson;
  whatChanged: string[];
  modelSanity: ModelSanityResult;
  speed: ModelSpeed;
} {
  loadAliasMap(input.rootDir);
  const dataRoot = input.dataRoot ?? path.join(input.rootDir, "public/data");
  const minEdge = input.minEdge ?? 1.08;
  const trackingCache =
    input.slateTipDate != null
      ? loadTrackingCacheFromDataRoot(dataRoot, input.slateTipDate)
      : null;

  const rosterByTeam = new Map<string, { id: string; name: string }[]>();
  for (const p of input.players) {
    const arr = rosterByTeam.get(p.teamId) ?? [];
    arr.push({ id: p.id, name: p.name });
    rosterByTeam.set(p.teamId, arr);
  }
  const rosterIndex = buildRosterIndex(
    [...rosterByTeam.entries()].map(([teamId, athletes]) => ({ teamId, athletes }))
  );
  const unmatchedInjury: string[] = [];
  const injMap = indexInjuriesForRoster(input.injuries, rosterIndex, unmatchedInjury);
  for (const line of unmatchedInjury) console.warn(line);
  const allLogsByPlayer = new Map<string, PlayerGameLog[]>();
  const teamIdByPlayer = new Map<string, string>();
  for (const p of input.players) {
    allLogsByPlayer.set(p.id, p.gameLogs);
    teamIdByPlayer.set(p.id, p.teamId);
  }
  const returning = detectReturningFromNotes(
    input.injuries,
    allLogsByPlayer,
    teamIdByPlayer
  );
  const returnContextByPlayer = new Map<string, PlayerReturnContext>();

  const injuriesByTeam = new Map<string, InjuryEntry[]>();
  for (const inj of input.injuries) {
    const arr = injuriesByTeam.get(inj.teamId) ?? [];
    arr.push(inj);
    injuriesByTeam.set(inj.teamId, arr);
  }

  const picks: PickLeg[] = [];
  const projectedByPlayer = new Map<string, import("../lib/baseline.js").ProjectedStats>();
  const absenceMetaByPlayer = new Map<string, AbsenceProjectionPlayerMeta>();
  const allCombineLog: import("../lib/injury-combine-log-ui.js").InjuryCombineLogEntry[] =
    [];
  let slatePlayerCount = 0;
  let starterFlagCount = 0;
  const allQ1Exclusions: string[] = [];
  const matchupLog: { name: string; market: string; line: number; deltaPp: number }[] = [];
  const sanityInputs: { playerName: string; gameLogs: PlayerGameLog[]; projected: import("../lib/baseline.js").ProjectedStats }[] = [];
  const byTeam = new Map<string, ModelPlayer[]>();
  for (const p of input.players) {
    const arr = byTeam.get(p.teamId) ?? [];
    arr.push(p);
    byTeam.set(p.teamId, arr);
  }
  const clock = input.now ?? new Date();
  const rampSentenceByPlayer = new Map<string, { playerName: string; sentence: string }>();
  const r1ByPlayer = new Map<string, R1RateAssessment>();
  let r1Peers: { id: string; position?: string; teamId?: string; logs: PlayerGameLog[] }[] =
    input.players.map((p) => ({
      id: p.id,
      position: p.position,
      teamId: p.teamId,
      logs: p.gameLogs,
    }));
  const slateGameIds = new Set(input.slate.map((g) => g.id));
  const slateDate = input.slateTipDate ?? "";
  let gameLogCacheFile = loadGameLogCache(dataRoot);
  try {
    const fromCache = Object.entries(gameLogCacheFile)
      .filter(([, row]) => row.logs?.length)
      .map(([id, row]) => ({
        id,
        position: row.position,
        teamId: row.teamId,
        logs: row.logs,
      }));
    if (fromCache.length) r1Peers = fromCache;
  } catch {
    /* slate logs still rank a player when the cache is missing */
  }
  const pitLogsByPlayer = playbookLogsByPlayer({
    cache: gameLogCacheFile,
    slateDate,
    slateGameIds,
    liveByPlayer: input.players.map((p) => [p.id, p.gameLogs] as const),
  });
  const logsByPlayerAll = new Map(input.players.map((p) => [p.id, p.gameLogs]));
  const teamOfPlayer = new Map(input.players.map((p) => [p.id, p.teamId]));
  const newsEvents = diffNewsEvents({
    previous: input.priorInjuries ?? [],
    next: input.injuries,
    hadPrevious: input.hadPriorInjuries === true,
    at: clock.toISOString(),
    logsByPlayer: logsByPlayerAll,
    teamIdByPlayer: teamOfPlayer,
  });
  const newsBeneficiaries: ModelSpeed["beneficiaries"] = [];
  for (const event of newsEvents) {
    const teammates = input.players
      .filter((p) => p.teamId === event.teamId)
      .map((p) => {
        const mins = projectedMinutes(p.gameLogs);
        return {
          playerId: p.id,
          playerName: p.name,
          logs: p.gameLogs,
          projectedMinutes: mins,
          projectedStarter: qualifiesStarter(p.gameLogs, mins),
        };
      });
    for (const ben of rankNewsBeneficiaries({
      absentId: event.playerId,
      absentName: event.playerName,
      teammates,
      logsByPlayer: logsByPlayerAll,
    })) {
      newsBeneficiaries.push({ ...ben, absentPlayerId: event.playerId });
    }
  }
  const newsBeneficiaryIds = new Set(newsBeneficiaries.map((b) => b.playerId));
  const beforeTheNewsTick = isLikelyAbsenceTick(clock, input.speedTick);
  const beforeTheNews: LikelyAbsence[] = likelyAbsences({
        slate: input.slate,
        injuries: input.injuries,
        players: input.players.map((p) => {
          const season = logsForModelRates(p.gameLogs);
          const ppg = season.length
            ? season.reduce((sum, g) => sum + coalescePts(g.pts), 0) / season.length
            : 0;
          const mpg = season.length
            ? season.reduce((sum, g) => sum + g.minutes, 0) / season.length
            : 0;
          const teamIds = input.players.filter((m) => m.teamId === p.teamId).map((m) => m.id);
          return {
            playerId: p.id,
            playerName: p.name,
            teamId: p.teamId,
            teamName: p.teamName,
            star: ppg >= 18 || mpg >= 30,
            restedPriorB2B: restedOnPriorBackToBack(
              p.gameLogs,
              teamGamesChronological(logsByPlayerAll, teamIds)
            ),
            logs: p.gameLogs,
          };
        }),
        beneficiariesFor: (playerId) => {
          const player = input.players.find((p) => p.id === playerId);
          if (!player) return [];
          const sitting = new Set(
            input.injuries
              .filter((row) => row.status === "Out" || row.status === "Doubtful")
              .map((row) => row.playerId)
          );
          const teammates = input.players
            .filter((p) => p.teamId === player.teamId && !sitting.has(p.id))
            .map((p) => {
              const mins = projectedMinutes(p.gameLogs);
              return {
                playerId: p.id,
                playerName: p.name,
                logs: p.gameLogs,
                projectedMinutes: mins,
                projectedStarter: qualifiesStarter(p.gameLogs, mins),
              };
            });
          return rankNewsBeneficiaries({
            absentId: playerId,
            absentName: player.name,
            teammates,
            logsByPlayer: logsByPlayerAll,
            statMatchedOnly: true,
          });
        },
      });
  const likelyBeneficiaryIds = new Set(
    beforeTheNews.flatMap((row) => row.beneficiaries.map((b) => b.playerId))
  );
  const storedConfirmed = loadStoredConfirmedLineups(input.rootDir, input.slateTipDate);
  const confirmedByTeam = new Map<string, Set<string>>();
  const h2hLineupByTeam = new Map<
    string,
    { tonightStarters: string[]; gameStarters: Map<string, Set<string>> }
  >();
  for (const [teamId, players] of byTeam) {
    const teamInjuries = injuriesByTeam.get(teamId) ?? [];
    const rosterPlayers = players.map((p) => ({ id: p.id, logs: p.gameLogs }));
    const teamGame = input.slate.find((g) => g.homeTeamId === teamId || g.awayTeamId === teamId);
    const depthChart = loadStoredDepthChartStarters(input.rootDir, teamId);
    const starterProjection = projectTeamStarters({
      teamId,
      players: rosterPlayers,
      injuries: teamInjuries,
      depthChartStarterIds: depthChart,
    });
    const storedFive = storedConfirmed.get(teamId);
    const useConfirmed = Boolean(
      teamGame && storedFive?.length && confirmedLineupDue(teamGame.startTime, clock)
    );
  h2hLineupByTeam.set(teamId, {
      tonightStarters: useConfirmed && storedFive?.length
        ? [...storedFive]
        : [...starterProjection.playerIds],
      gameStarters: teamGameStarterSets(rosterPlayers),
    });
  }

  for (const [teamId, players] of byTeam) {
    const teamInjuries = injuriesByTeam.get(teamId) ?? [];
    const outIds = new Set(
      teamInjuries
        .filter((i) => i.status === "Out" || i.status === "Doubtful")
        .map((i) => i.playerId)
    );

    const profiles: PlayerProfile[] = players.map((p) => ({
      id: p.id,
      name: p.name,
      teamId: p.teamId,
      teamName: p.teamName,
      position: p.position,
      age: p.age,
      headshotUrl: p.headshotUrl,
      seasonAvgMinutes:
        p.gameLogs.reduce((s, g) => s + g.minutes, 0) / Math.max(1, p.gameLogs.length),
      gameLogs: p.gameLogs,
    }));

    const gameLogsByPlayer = pitLogsByPlayer;
    const rates = new Map<string, ReturnType<typeof perMinuteRates>>();
    const base = new Map<string, ReturnType<typeof projectBaseline>>();

    for (const p of profiles) {
      if (
        isPlayerExcluded({
          playerId: p.id,
          playerName: p.name,
          teamId: p.teamId,
          gameLogs: p.gameLogs,
          injuriesByPlayer: injMap,
          rosterIds: input.rosterIds,
          returningPlayerIds: returning,
        })
      ) {
        continue;
      }
      let r = perMinuteRates(p.gameLogs);
      if (!r) continue;
      const teamSchedule = teamGamesChronological(
        gameLogsByPlayer,
        profiles.map((row) => row.id)
      );
      const ramp = returnFromInjuryRamp(p.gameLogs, teamSchedule);
      if (ramp) {
        rampSentenceByPlayer.set(p.id, { playerName: p.name, sentence: ramp.reasonLine });
      }
      const mins = ramp ? Math.min(42, ramp.shrunkMinutes) : projectedMinutes(p.gameLogs);
      const trackingRow = trackingCache?.players[p.id];
      if (trackingRow) {
        r = blendRatesWithTracking(r, trackingRow, mins);
      }
      if (outIds.has(p.id)) {
        if (!base.has(p.id)) base.set(p.id, projectBaseline(r, mins));
        if (!rates.has(p.id)) rates.set(p.id, r);
        continue;
      }
      rates.set(p.id, r);
      base.set(p.id, projectBaseline(r, mins));
    }

    const teamGame = input.slate.find((g) => g.homeTeamId === teamId || g.awayTeamId === teamId);
    const depthChart = loadStoredDepthChartStarters(input.rootDir, teamId);
    const starterProjection = projectTeamStarters({
      teamId,
      players: profiles.map((p) => ({ id: p.id, logs: p.gameLogs })),
      injuries: teamInjuries,
      depthChartStarterIds: depthChart,
    });
    const projectedStarterIds = new Set(starterProjection.playerIds);
    const storedFive = storedConfirmed.get(teamId);
    const useConfirmed = Boolean(
      teamGame && storedFive?.length && confirmedLineupDue(teamGame.startTime, clock)
    );
    const confirmedStarterIds = useConfirmed ? new Set(storedFive) : null;
    if (confirmedStarterIds) confirmedByTeam.set(teamId, confirmedStarterIds);
    for (const profile of profiles) {
      const namedStarter =
        projectedStarterIds.has(profile.id) || (confirmedStarterIds?.has(profile.id) ?? false);
      if (!namedStarter) continue;
      const assessed = assessR1Rate({
        playerId: profile.id,
        playerName: profile.name,
        position: profile.position,
        teamId: profile.teamId,
        logs: profile.gameLogs,
        projectedStarter: true,
        peers: r1Peers,
      });
      if (assessed) r1ByPlayer.set(profile.id, assessed);
    }
    const oppTeamId =
      teamGame?.homeTeamId === teamId ? teamGame.awayTeamId : teamGame?.homeTeamId;
    const oppProfiles: import("../lib/types.js").PlayerProfile[] | undefined = oppTeamId
      ? (byTeam.get(oppTeamId) ?? []).map((p) => ({
          id: p.id,
          name: p.name,
          teamId: p.teamId,
          teamName: p.teamName,
          position: p.position,
          age: p.age,
          headshotUrl: p.headshotUrl,
          seasonAvgMinutes:
            p.gameLogs.reduce((s, g) => s + g.minutes, 0) / Math.max(1, p.gameLogs.length),
          gameLogs: p.gameLogs,
        }))
      : undefined;
    const oppInjuries = oppTeamId ? injuriesByTeam.get(oppTeamId) ?? [] : [];
    const opponentOutBigCount = countOpponentOutBigs(oppProfiles, oppInjuries);
    const oppTeamName =
      teamGame?.homeTeamId === teamId ? teamGame.awayTeam : teamGame?.homeTeam;

    const movingInjuries = teamInjuries.filter((inj) => {
      if (!isOutOrDoubtful(inj.status)) return true;
      const absent = profiles.find((p) => p.id === inj.playerId);
      const mates = profiles.filter((p) => p.id !== inj.playerId).map((p) => p.gameLogs);
      return passesAbsenceRotationGate(absent?.gameLogs ?? [], { teamId, teammateLogs: mates });
    });
    const teamCtx = {
      players: profiles,
      injuries: movingInjuries,
      gameLogsByPlayer,
      opponentOutBigCount,
      opponentPlayers: oppProfiles,
      opponentInjuries: oppInjuries,
      opponentTeamName: oppTeamName,
    };
    const { adjusted, reasons, boardsShared, combineLog } = applyInjuryRedistribution(
      teamCtx,
      base,
      rates as Map<string, NonNullable<ReturnType<typeof perMinuteRates>>>,
      { slateDate: input.slateTipDate }
    );
    if (combineLog.length) allCombineLog.push(...combineLog);
    const teamReturnCtx = new Map<string, PlayerReturnContext>();
    applyTeammateReturnRoleRisk(
      teamCtx,
      base,
      rates as Map<string, NonNullable<ReturnType<typeof perMinuteRates>>>,
      adjusted,
      reasons,
      teamReturnCtx
    );
    applyReturningNoHistory(
      teamCtx,
      base,
      rates as Map<string, NonNullable<ReturnType<typeof perMinuteRates>>>,
      adjusted,
      reasons,
      teamReturnCtx
    );
    for (const [pid, ctx] of teamReturnCtx) {
      returnContextByPlayer.set(pid, ctx);
    }

    if (minutesForecastLiveEnabled()) {
      const minutesForecast = buildTeamMinutesForecast({
        teamId,
        gameId: teamGame?.id ?? players[0]!.gameId,
        players: profiles,
        injuries: movingInjuries,
        gameLogsByPlayer,
        rosterIds: input.rosterIds,
      });
      const applyMinutesForecast =
        minutesForecastBacktestForceEnabled() ||
        movingInjuries.some(
          (i) =>
            isOutOrDoubtful(i.status) ||
            i.status === "Questionable" ||
            i.status === "Probable"
        );
      const usageOuts = movingInjuries
        .filter((i) => isOutOrDoubtful(i.status))
        .map((i) => {
          const plogs = gameLogsByPlayer.get(i.playerId) ?? [];
          const fga = plogs
            .slice(0, 10)
            .reduce((s, g) => s + (g.fga ?? coalescePts(g.pts) * 0.45), 0);
          const mins = plogs.slice(0, 10).reduce((s, g) => s + g.minutes, 0);
          return {
            absentPlayerId: i.playerId,
            absentName: i.playerName,
            absentUsageShare: mins > 0 ? fga / mins : 0.4,
          };
        });
      for (const [pid, fc] of minutesForecast) {
        if (!applyMinutesForecast) break;
        if (outIds.has(pid) || fc.forecastMinutes < 8) continue;
        if (Math.abs(fc.delta) < 1 && fc.reasonChain.length === 0) continue;
        const adj = adjusted.get(pid);
        const r = rates.get(pid);
        if (!adj || !r) continue;
        const player = profiles.find((x) => x.id === pid);
        if (!player) continue;
        const { rates: adjRates, notes } = applyRoleAdjustedRates({
          playerId: pid,
          rates: r,
          forecast: fc,
          logs: player.gameLogs,
          position: player.position,
          usageOuts,
          hubPasser: isHubPasser(player.gameLogs, player.position),
        });
        rates.set(pid, adjRates);
        const mins = Math.min(42, fc.forecastMinutes);
        const projected = projectFromForecastMinutes(adjRates, mins);
        adjusted.set(pid, {
          ...adj,
          ...projected,
          minutes: mins,
        });
        const arr = reasons.get(pid) ?? [];
        for (const c of fc.reasonChain) {
          if (!arr.includes(c)) arr.push(c);
        }
        for (const n of notes) {
          if (!arr.includes(n)) arr.push(n);
        }
        reasons.set(pid, arr);
      }
    }

    if (absenceAngleEngineEnabled()) {
      const teamMeta = applyTeamAbsenceProjection({
        players: profiles,
        injuries: teamInjuries,
        gameLogsByPlayer,
        adjusted,
        rates: rates as Map<string, NonNullable<ReturnType<typeof perMinuteRates>>>,
        reasons,
        rootDir: input.rootDir,
        slateDate: input.slateTipDate,
      });
      for (const [pid, m] of teamMeta) absenceMetaByPlayer.set(pid, m);
    }

    for (const p of players) {
      if (
        isPlayerExcluded({
          playerId: p.id,
          playerName: p.name,
          teamId: p.teamId,
          gameLogs: p.gameLogs,
          injuriesByPlayer: injMap,
          rosterIds: input.rosterIds,
          returningPlayerIds: returning,
        })
      ) {
        continue;
      }
      if (outIds.has(p.id)) continue;
      const adj = adjusted.get(p.id);
      if (!adj) continue;

      const game = input.slate.find((g) => g.id === p.gameId);
      const spread = game?.consensusSpread ?? game?.spread;
      const home = game?.homeTeamId === teamId;
      const b2b = home ? game?.homeB2B : game?.awayB2B;
      const inj = teamInjuries.find((i) => i.playerId === p.id);

      const ctxAdj = applyContextAdjustments(adj, {
        oppFactor: 0.02,
        spread: spread !== undefined ? (home ? spread : -spread) : undefined,
        b2b,
        age: p.age,
      });
      const r1 = r1ByPlayer.get(p.id);
      if (r1) {
        ctxAdj.minutes = r1.projectedMinutes;
        for (const stat of r1.stats) {
          const mean = stat.perMinute * r1.projectedMinutes;
          if (stat.stat === "pts") ctxAdj.pts = mean;
          else if (stat.stat === "reb") ctxAdj.reb = mean;
          else if (stat.stat === "ast") ctxAdj.ast = mean;
          else ctxAdj.threes = mean;
        }
      }
      projectedByPlayer.set(p.id, ctxAdj);

      const playerReasons = [...(reasons.get(p.id) ?? [])];

      const q1Exclusions: string[] = [];
      const seasonMinutes =
        p.gameLogs.reduce((s, g) => s + g.minutes, 0) / Math.max(1, p.gameLogs.length);
      const injuryAngle = playerReasons.some((r) => /\+\d|benefit|redistrib/i.test(r));
      const trackingRow = trackingCache?.players[p.id];
      const inProjected = projectedStarterIds.has(p.id);
      const inConfirmed = confirmedStarterIds?.has(p.id) ?? false;
      const starter = qualifiesStarter(
        p.gameLogs,
        ctxAdj.minutes,
        confirmedStarterIds
          ? { inLineup: inConfirmed, source: "confirmed" }
          : starterProjection.source === "boxscore"
            ? { inLineup: inProjected, source: "boxscore" }
            : starterProjection.source === "unknown"
              ? { inLineup: false, source: "minutes-proxy" }
              : { inLineup: false, source: "minutes-proxy" }
      );
      const starterTag = confirmedStarterIds
        ? inConfirmed
          ? CONFIRMED_STARTER_TAG
          : inProjected
            ? NOT_STARTING_TAG
            : null
        : starterProjection.source === "boxscore" && inProjected
          ? PROJECTED_STARTER_TAG
          : null;
      slatePlayerCount += 1;
      if (starter) starterFlagCount += 1;
      const retCtx = returnContextByPlayer.get(p.id);
      const playerH2h = h2hLineupByTeam.get(p.teamId);
      const oppTeamId = p.opponentTeamId ?? "";
      const oppH2h = oppTeamId ? h2hLineupByTeam.get(oppTeamId) : undefined;
      const h2hLineup: H2hLineupContext | undefined =
        playerH2h && oppH2h
          ? {
              playerTeamStartersTonight: playerH2h.tonightStarters,
              opponentStartersTonight: oppH2h.tonightStarters,
              playerTeamGameStarters: playerH2h.gameStarters,
              opponentTeamGameStarters: oppH2h.gameStarters,
            }
          : undefined;
      const newLegs = buildLegsForPlayer({
          gameId: p.gameId,
          team: p.teamName,
          opponent: p.opponent,
          playerId: p.id,
          playerName: p.name,
          headshotUrl: p.headshotUrl,
          stats: ctxAdj,
          logs: p.gameLogs,
          h2hLogs: p.h2hLogs,
          reasons: playerReasons,
          tags: starterTag ? [starterTag] : [],
          q1Exclusions,
          defense: input.defense,
          defendingTeamId: p.opponentTeamId,
          playerTeamId: p.teamId,
          playerPosition: p.position,
          seasonMinutes,
          injuryAngle,
          matchupSignalsEnabled: input.matchupSignalsEnabled,
          matchupLog,
          flags: {
            questionable: inj?.status === "Questionable",
            boardsShared: boardsShared.has(p.id),
            b2b,
            blowoutRisk: spreadBlowoutRisk(spread) || ctxAdj.blowoutRisk,
            ageB2B: ctxAdj.ageB2B,
            projectedMinutes: ctxAdj.minutes,
            starter,
            starterEligible: starter,
          },
          bestOdds: input.oddsMap,
          allOdds: input.allOddsMap,
          oddsPulledAt: input.oddsPulledAt,
          minEdge,
          tracking: trackingRow,
          positionRanks: input.positionRanks,
          returnContext: retCtx,
          slateGame: game,
          slateDate: input.slateTipDate,
          playerHome: home,
          teamSeasonPpg: input.teamSeasonPpgByTeamId?.get(teamId),
          h2hLineup,
        });
      const absenceMeta = absenceMetaByPlayer.get(p.id);
      if (r1) {
        const r1Touched: PickLeg[] = [];
        for (const leg of newLegs) {
          const stat = r1.stats.find((row) => row.stat === leg.market);
          if (!stat) continue;
          const mixed = r1RateOverProbability(stat.stat, leg.line, stat.perMinute, r1.projectedMinutes);
          let rounded = Math.round(mixed * 1000) / 1000;
          rounded = applyModelToLastTenSanityBand(rounded, leg.market, leg.line, p.gameLogs, {
            skip: true,
          }).p;
          leg.probability = rounded;
          leg.modelProbability = rounded;
          leg.preBlendModelProbability = rounded;
          leg.projectedMinutes = r1.projectedMinutes;
          r1Touched.push(leg);
        }
        if (r1Touched.length) {
          enforceMonotonicModelProbabilities(r1Touched, { minEdge, syncFair: true });
        }
      }
      const spreadBlowoutNote = blowoutLegReason(spread);
      for (const leg of newLegs) {
        if (spreadBlowoutNote && !leg.reasons.some((r) => r.text.includes("Blowout note"))) {
          leg.reasons.push(spreadBlowoutNote);
        }
        if (retCtx?.minutesDropPct != null) leg.roleMinutesDropPct = retCtx.minutesDropPct;
        if (retCtx?.effects?.length && retCtx.towardWithBlend > 0.3) {
          leg.returningMostlyWithout = retCtx.effects.some((e) => e.shareWithout >= 0.55);
        }
        if (absenceMeta?.absenceAdjusted) {
          leg.absenceAdjusted = true;
          leg.withoutSampleGames = absenceMeta.withoutSampleGames;
          const preP = rawModelProbability(leg.market, leg.line, absenceMeta.preStats, p.gameLogs);
          if (preP != null && preP >= 0.05 && preP <= 0.95) {
            leg.preAbsenceProbability = Math.round(preP * 1000) / 1000;
          }
        }
      }
      picks.push(...newLegs);
      allQ1Exclusions.push(...q1Exclusions);
      sanityInputs.push({
        playerName: p.name,
        gameLogs: p.gameLogs,
        projected: ctxAdj,
      });
    }
  }

  console.log(`starters: ${starterFlagCount} of ${slatePlayerCount} players flagged`);
  if (starterFlagCount === 0 && slatePlayerCount >= 12) {
    console.warn(
      "::warning::starters: completed slate model run flagged zero starters — check game-log-cache started from boxscores"
    );
  }

  const modelSanity = checkModelSanity(sanityInputs);
  logModelSanity(modelSanity);

  if (input.allOddsMap?.size) {
    for (const leg of picks) {
      const oddKey = legOddsLookupKey(leg.playerName, leg.market, leg.line);
      const displayKey = `${leg.playerName}|${leg.market}|${leg.line}`;
      const books =
        input.allOddsMap.get(oddKey) ??
        input.allOddsMap.get(displayKey) ??
        input.allOddsMap.get(
          `${normalizePlayerName(leg.playerName)}|${leg.market}|${leg.line}`
        );
      if (books && Object.keys(books).length) {
        leg.bookiePrices = { ...leg.bookiePrices, ...books };
      }
    }
  }

  applyInjuryStatusLegTags(picks, input.injuries, rosterIndex);

  const slatePicks = picks.filter((leg) => slateGameIds.has(leg.gameId));

  let eligiblePicks = slatePicks.filter((leg) => {
    const p = input.players.find((x) => x.id === leg.playerId);
    if (!p) return false;
    return !isPlayerExcluded({
      playerId: p.id,
      playerName: p.name,
      teamId: p.teamId,
      gameLogs: p.gameLogs,
      injuriesByPlayer: injMap,
      rosterIds: input.rosterIds,
      returningPlayerIds: returning,
    });
  });
  logSupportiveExclusionsByMarket(eligiblePicks, filterPicksWithSupportiveReasons(eligiblePicks));
  eligiblePicks = filterPicksWithSupportiveReasons(eligiblePicks);

  const edgeFraction =
    input.minEdge != null && input.minEdge > 1
      ? input.minEdge - 1
      : input.minEdge != null
        ? input.minEdge
        : 0.08;
  console.log(
    `picks filter: ${picks.length} legs priced → ${eligiblePicks.length} eligible (excluded ${picks.length - eligiblePicks.length})`
  );
  logMarketBlendSample(eligiblePicks);
  logInjuryAngleLegs(eligiblePicks, input.slateTipDate);
  if (input.matchupSignalsEnabled !== false && matchupLog.length) {
    const pos = [...matchupLog]
      .filter((r) => r.deltaPp > 0)
      .sort((a, b) => b.deltaPp - a.deltaPp)
      .slice(0, 5);
    const neg = [...matchupLog]
      .filter((r) => r.deltaPp < 0)
      .sort((a, b) => a.deltaPp - b.deltaPp)
      .slice(0, 5);
    for (const row of pos) {
      console.log(
        `matchup adjust sample (+): ${row.name} ${row.market} ${row.line}+ +${row.deltaPp.toFixed(1)}pp`
      );
    }
    for (const row of neg) {
      console.log(
        `matchup adjust sample (-): ${row.name} ${row.market} ${row.line}+ ${row.deltaPp.toFixed(1)}pp`
      );
    }
  }
  const logsByPlayer = pitLogsByPlayer;
  const formGuardExcludedCount = applyFormGuardExclusions(eligiblePicks, logsByPlayer);
  {
    const flagged = applyCheckPriceFlags(eligiblePicks);
    if (flagged) console.log(`price sanity: Check price flagged ${flagged} legs`);
  }
  if (playbookEngineEnabled()) {
    applyLegRules({
      picks: eligiblePicks,
      injuries: input.injuries,
      logsByPlayer,
      slate: input.slate,
      slateDate: input.slateTipDate ?? "",
      cache: gameLogCacheFile,
    });
    applyPlaybookToPicks({
      picks: eligiblePicks,
      injuries: input.injuries,
      logsByPlayer,
      slate: input.slate,
      rootDir: input.rootDir,
      slateDate: input.slateTipDate,
    });
    enrichAbsencePlaybookReasons(eligiblePicks, absenceMetaByPlayer);
    for (const leg of eligiblePicks) {
      attachAbsencePerMinuteSupportReason(leg, input.injuries, logsByPlayer);
    }
    sanitizePlaybookTagsAfterRules(eligiblePicks, logsByPlayer);
    applyQuestionableUsageRiskRules({
      picks: eligiblePicks,
      injuries: input.injuries,
      logsByPlayer,
      cache: gameLogCacheFile,
    });
    applyTeammateContingentBuildReasons({
      picks: eligiblePicks,
      injuries: input.injuries,
      logsByPlayer,
      cache: gameLogCacheFile,
    });
    applyRankedAbsenceHeadlines(eligiblePicks, absenceMetaByPlayer);
    applySharedBeneficiaryReasonsToPicks({
      picks: eligiblePicks,
      injuries: input.injuries,
      logsByPlayer,
    });
    sanitizeZeroLiftAbsenceAngles(eligiblePicks);
    attachThinWithoutRedistributionReasons({
      picks: eligiblePicks,
      injuries: input.injuries,
      logsByPlayer,
      slate: input.slate,
    });
    refreshLegReasonLinesAfterRules(eligiblePicks);
    applyLegReasonQuality(eligiblePicks, logsByPlayer);
    enrichLegStrengthOnPicks({
      picks: eligiblePicks,
      injuries: input.injuries,
      logsByPlayer,
      ctx: buildAngleFirstContext({ picks: eligiblePicks, injuries: input.injuries, logsByPlayer }),
      slateDate: input.slateTipDate ?? "",
    });
  }
  for (const leg of eligiblePicks) {
    const ramp = rampSentenceByPlayer.get(leg.playerId);
    if (ramp) {
      if (!leg.tags.includes(RAMP_TAG)) leg.tags.push(RAMP_TAG);
      if (!leg.reasons.some((r) => r.text.startsWith("Minutes ramp:"))) {
        leg.reasons.unshift({ type: "min", text: ramp.sentence });
      }
      if (!leg.reasonLine?.includes("Minutes ramp:")) {
        leg.reasonLine = leg.reasonLine ? `${ramp.sentence}. ${leg.reasonLine}` : ramp.sentence;
      }
    }
    if (newsBeneficiaryIds.has(leg.playerId) && !leg.tags.includes("breaking-angle")) {
      leg.tags.push("breaking-angle");
    }
    if (likelyBeneficiaryIds.has(leg.playerId) && !leg.tags.includes("before-the-news")) {
      leg.tags.push("before-the-news");
    }
    const r1 = r1ByPlayer.get(leg.playerId);
    const r1Stat = r1?.stats.find((row) => row.stat === leg.market);
    if (r1 && r1Stat) {
      if (!leg.tags.includes(R1_RATE_TAG)) leg.tags.push(R1_RATE_TAG);
      const sentence = r1.evidence(r1Stat.stat);
      if (sentence && !leg.reasonLine?.includes("Per-minute:")) {
        leg.reasonLine = sentence;
        if (!leg.reasons.some((reason) => reason.text.startsWith("Per-minute:"))) {
          leg.reasons.unshift({ type: "min", text: sentence });
        }
      }
    }
    leadNamedAngleReason(leg);
  }
  for (const leg of eligiblePicks) {
    if (leg.market !== "dd" && leg.market !== "td") continue;
    const meta = absenceMetaByPlayer.get(leg.playerId);
    if (!meta?.absentPlayerId) continue;
    const player = input.players.find((p) => p.id === leg.playerId);
    const logs = logsByPlayer.get(leg.playerId);
    if (!player || !logs) continue;
    attachDoubleDoubleAngleTag(leg, {
      absentId: meta.absentPlayerId,
      absentName: meta.absentLabel,
      beneficiaryLogs: logs,
      logsByPlayer,
      projected: {
        pts: projectedByPlayer.get(leg.playerId)?.pts ?? leg.seasonAvg?.pts ?? 0,
        reb: projectedByPlayer.get(leg.playerId)?.reb ?? leg.seasonAvg?.reb ?? 0,
        ast: projectedByPlayer.get(leg.playerId)?.ast ?? leg.seasonAvg?.ast ?? 0,
      },
      seasonPts: meta.preStats.pts,
      seasonReb: meta.preStats.reb,
    });
  }
  if (confirmedByTeam.size) {
    const alerts = confirmedLineupMisses(eligiblePicks, confirmedByTeam, teamIdByPlayer);
    for (const line of alerts) console.log(`::warning::${line}`);
    applyConfirmedBenchLegTags(eligiblePicks, confirmedByTeam, teamIdByPlayer);
  }
  const formGuardPicks = eligiblePicks.filter(passesFormGuard);
  const smallSlateForCards = input.smallSlate ?? input.slate.length <= 4;
  let multisPicks = formGuardPicks;
  if (playbookEngineEnabled()) {
    const playbook = filterPlaybookPool(formGuardPicks);
    const playbookIds = new Set(playbook.map((p) => p.id));
    const valueFill = formGuardPicks.filter(
      (p) =>
        !playbookIds.has(p.id) &&
        (qualifiesMainPlayEvValueFill(p, p.bestBookie ?? undefined) ||
          qualifiesDoubleUpEvValueFill(p, p.bestBookie ?? undefined))
    );
    multisPicks = [...playbook, ...valueFill];
    if (smallSlateForCards && multisPicks.length < 80) {
      multisPicks = formGuardPicks;
    }
  }
  multisPicks = filterCardLegsToLatestPull(
    multisPicks,
    input.allOddsMap ? new Set(input.allOddsMap.keys()) : undefined
  );

  logHeap("after model pricing");

  const playerMeta = new Map(
    input.players.map((p) => [
      p.id,
      { defendingTeamId: p.opponentTeamId, position: p.position },
    ])
  );
  const angleFirstCtx = buildAngleFirstContext({
    picks: multisPicks,
    injuries: input.injuries,
    logsByPlayer,
    defense: input.defense,
    playerMeta,
  });
  ensureOfferedBookieCacheLoaded(input.rootDir);
  const multiResult = buildMultis(
    multisPicks,
    input.slate.length,
    300,
    edgeFraction,
    allQ1Exclusions,
    logsByPlayer,
    input.slate,
    angleFirstCtx
  );
  applyAngleFirstPickTags(eligiblePicks, {
    ...angleFirstCtx,
    picks: eligiblePicks,
  });
  const picksById = new Map(eligiblePicks.map((p) => [p.id, p]));
  const shownBookie =
    multiResult.bets.find((m) => m.type === "mainPlay")?.bestBookie ??
    eligiblePicks.find((l) => l.bestBookie)?.bestBookie;
  if (shownBookie) {
    attachPriceOutlierAdminNotes(eligiblePicks, shownBookie);
    attachPriceReasons(eligiblePicks, shownBookie);
  }

  logSlatePickReport(eligiblePicks, multiResult.bets, picksById);
  const injuryImpactLog: string[] = [];
  const whatChanged =
    input.whatChanged && input.whatChanged.length
      ? input.whatChanged
      : buildWhatChanged(input.injuries, eligiblePicks, 3, {
          slateGameIds: new Set(input.slate.map((g) => g.id)),
          slateTeamIds: new Set(
            input.slate.flatMap((g) => [g.homeTeamId, g.awayTeamId])
          ),
          playerLogsById: new Map(input.players.map((p) => [p.id, p.gameLogs])),
          onSkip: (inj, detail) => {
            injuryImpactLog.push(`${inj.playerName} (${inj.teamName}): ${detail}`);
            console.log(`whatChanged skip ${inj.playerName} (${inj.teamName}): ${detail}`);
          },
        });

  const meta: MetaJson = {
    lastUpdated: new Date().toISOString(),
    oddsLastPulled: input.oddsPulledAt,
    sources: input.metaSources ?? { espn: "ok", nbaOfficial: "ok", odds: "stale" },
    slateSize: input.slate.length,
    smallSlate: input.smallSlate ?? input.slate.length <= 4,
    ...(injuryImpactLog.length ? { injuryImpactLog } : {}),
    ...(allQ1Exclusions.length ? { q1ExclusionLog: allQ1Exclusions.slice(0, 20) } : {}),
    modelSanityChecked: modelSanity.checked,
    modelSanityFailures: modelSanity.failed,
    formGuardExcludedCount,
  };

  if (input.persistInjuryCombineLog !== false && input.slateTipDate && allCombineLog.length) {
    try {
      appendInjuryCombineLog(input.rootDir, allCombineLog);
    } catch (err) {
      console.warn("injury-combine-log: write skipped", err);
    }
  }

  return {
    picks: eligiblePicks,
    multis: multiResult.bets,
    multisPayload: multiResult,
    meta,
    whatChanged: whatChanged,
    modelSanity,
    speed: {
      newsEvents,
      beneficiaries: newsBeneficiaries,
      rampSentences: [...rampSentenceByPlayer.entries()].map(([playerId, row]) => ({
        playerId,
        playerName: row.playerName,
        sentence: row.sentence,
      })),
      beforeTheNews,
      beforeTheNewsTick,
    },
  };
}

export function oddsMapFromRecord(
  record: Record<string, { price: number; bookie: string }>
): Map<string, { price: number; bookie: string }> {
  return new Map(Object.entries(record));
}

export function oddsMapToRecord(
  map: Map<string, { price: number; bookie: string }>
): Record<string, { price: number; bookie: string }> {
  return Object.fromEntries(map);
}