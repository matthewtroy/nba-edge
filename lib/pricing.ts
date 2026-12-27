import type { PickLeg, Market } from "./types.js";
import { normalizePlayerName } from "./player-names.js";
import { legOddsLookupKey, normalizeLegMarket } from "./odds.js";
import {
  probMarketOver,
  probDoubleDouble,
  probTripleDouble,
} from "./distributions.js";
import { effectiveNbDispersion, effectivePointsSd } from "./observed-dispersion.js";
import { capModelProbability } from "./probability-ceiling.js";
import { PROBABILITY_CAP, shrinkModelProbability } from "./sample-probability.js";
import { logsForModelRates, q1Share } from "./baseline.js";
import type { ProjectedStats } from "./baseline.js";
import type { PlayerGameLog } from "./types.js";
import {
  blendProbability,
  borrowMarketImplied,
  CHECK_NEWS_PP,
  impliedFromDecimalPrice,
  type PricedRung,
} from "./market-blend.js";
import {
  lastFiveVsLine,
  lastTenVsLine,
  lastTenOpponentAbbrevs,
  lastTenGameLogDates,
  statValue,
  q1HitRateLast10,
  q1HitRateLast5,
  q1SeasonHitFraction,
} from "./leg-history.js";
import { stampLegSheetBoxScores } from "./leg-sheet-stats.js";
import { dedupePlayerGameLogsByGameId, normalizeLogsForPlayer } from "./game-log-normalize.js";
import { applyMatchupToModelP, matchupDeltaFromRank } from "./matchup-adjust.js";
import { probabilityWithMatchupShadow } from "./matchup-shadow.js";
import { MATCHUP_ENABLED, MATCHUP_SHADOW_ENABLED } from "./pricing-config.js";
import { formerTeamOpponentTag } from "./former-team.js";
import { buildLegReasons } from "./leg-display.js";
import { gateLegReasons } from "./reason-gate.js";
import { isInjuryRedistributionReason } from "./injury-reason.js";
import { normalizeLegReasons, topReasonLines } from "./leg-reason-types.js";
import type { PlayerTrackingDay } from "./player-tracking-cache.js";
import type { DefenseRatingsBundle } from "./defense-ratings.js";
import { defenseRankFor } from "./defense-ratings.js";
import type { PlayerPositionRankMap } from "./player-position-rank.js";
import {
  reweightedLogsForPlayer,
  type PlayerReturnContext,
} from "./returning-teammate.js";
import {
  applyModelToLastTenSanityBand,
  enforceMonotonicModelProbabilities,
} from "./model-probability-ladder.js";
import { skipL10SanityBandFromPricingCtx } from "./l10-sanity-exempt.js";
import { rebBlendedModelP, ptsFormCorrectedModelP } from "./reb-probability-blend.js";
import { applyMarketPlattCalibration } from "./market-probability-calibrate.js";
import {
  applySettledLegModelCalibration,
  settledLegCalibrationForModel,
} from "./settled-leg-calibration-model.js";
import {
  apiLinesForPlayerMarket,
  unionPricingLines,
} from "./api-rung-ingest.js";
import {
  applyH2hBlendToModelP,
  computeH2hVsOpponent,
  h2hAsOfFromSlateDate,
  h2hPublishSnapshot,
  h2hSheetLineFromSummary,
  type H2hLineupContext,
} from "./h2h-leg.js";
import { milestoneLegPricing } from "./milestone-fair-price.js";

export const Q1_HIT_RATE_GAP_PP = 0.2;

function calibrateModelProbability(
  modelP: number,
  market: Market,
  legCtx: Pick<PickLeg, "market" | "line" | "seasonAvg" | "tags" | "reasons" | "playerId" | "team" | "opponent">
): number {
  const settledCal = settledLegCalibrationForModel();
  if (settledCal?.cells?.length && !settledCal.disabledReason) {
    return applySettledLegModelCalibration(modelP, market, legCtx);
  }
  return applyMarketPlattCalibration(modelP, market);
}

function q1BlendedModelP(
  rawModelP: number,
  logs: PlayerGameLog[],
  market: "q1pts" | "q1reb" | "q1ast",
  line: number
): number {
  const l10 = q1HitRateLast10(logs, market, line);
  const l5 = q1HitRateLast5(logs, market, line);
  if (l10 != null && l5 != null) {
    return 0.5 * rawModelP + 0.3 * l10 + 0.2 * l5;
  }
  if (l10 != null) return 0.6 * rawModelP + 0.4 * l10;
  if (l5 != null) return 0.7 * rawModelP + 0.3 * l5;
  return rawModelP;
}

export const RUNGS: Record<string, number[]> = {
  pts: [5, 10, 15, 20, 25, 30, 35, 40, 45, 50],
  reb: [3, 5, 7, 10, 13, 15],
  ast: [3, 5, 7, 10, 13],
  "3pm": [1, 2, 3, 4, 5],
  q1pts: [3, 5, 7, 10],
  q1reb: [1, 3, 5],
  q1ast: [1, 3, 5],
};

export function fairAndTakeAt(p: number, minEdge = 1.08): { fair: number; takeAt: number; oneInX: number } {
  const fair = Math.round((1 / p) * 100) / 100;
  const takeAt = Math.round(fair * minEdge * 100) / 100;
  const oneInX = Math.round(1 / p);
  return { fair, takeAt, oneInX };
}

export function buildLegsForPlayer(
  ctx: {
    gameId: string;
    team: string;
    opponent: string;
    playerId: string;
    playerName: string;
    headshotUrl: string;
    stats: ProjectedStats;
    logs: PlayerGameLog[];
    h2hLogs?: PlayerGameLog[];
    reasons: string[];
    tags: string[];
    flags: Partial<PickLeg> & {
      projectedMinutes?: number;
      starter?: boolean;
      starterEligible?: boolean;
    };
    bestOdds?: Map<string, { price: number; bookie: string }>;
    allOdds?: Map<string, Record<string, number>>;
    oddsPulledAt?: string;
    minEdge: number;
    q1Exclusions?: string[];
    defense?: DefenseRatingsBundle;
    defendingTeamId?: string;
    playerTeamId?: string;
    playerPosition?: string;
    seasonMinutes?: number;
    injuryAngle?: boolean;
    matchupSignalsEnabled?: boolean;
    matchupLog?: { name: string; market: string; line: number; deltaPp: number }[];
    tracking?: PlayerTrackingDay;
    positionRanks?: PlayerPositionRankMap;
    returnContext?: PlayerReturnContext;
    slateGame?: import("./types.js").SlateGame;
    slateDate?: string;
    playerHome?: boolean;
    teamSeasonPpg?: number;
    h2hLineup?: H2hLineupContext;
  }
): PickLeg[] {
  const legs: PickLeg[] = [];
  const means = ctx.stats;
  const injurySeeds = normalizeLegReasons(
    ctx.reasons
      .filter(
        (text) =>
          !/^role risk:/i.test(text) && !/back:\s*fewer/i.test(text)
      )
      .map((text) => {
        if (isInjuryRedistributionReason(text)) return { type: "injury" as const, text };
        return { type: "other" as const, text };
      })
  );
  const dedupedLogs = dedupePlayerGameLogsByGameId(normalizeLogsForPlayer(ctx.logs));
  const returningGameIds = ctx.returnContext?.returningPlayedGameIds ?? [];
  const rateLogs =
    ctx.returnContext && ctx.returnContext.towardWithBlend > 0.05
      ? reweightedLogsForPlayer(
          dedupedLogs,
          returningGameIds,
          ctx.returnContext.towardWithBlend
        )
      : dedupedLogs;
  const modelLogs = logsForModelRates(rateLogs);
  /** Hit rates / leg sheet use one row per game; reweight copies are model-only. */
  const displayLogs = dedupedLogs;
  const avgFrom = (slice: PlayerGameLog[]) => {
    const avgCol = (pick: (g: PlayerGameLog) => number | null) => {
      const vals = slice.map(pick).filter((v): v is number => v != null && Number.isFinite(v));
      if (!vals.length) return undefined;
      return vals.reduce((a, b) => a + b,  0) / vals.length;
    };
    const pts = avgCol((g) =>
      g.suspectStats?.includes("pts") || g.pts == null ? null : g.pts
    );
    const reb = avgCol((g) => g.reb);
    const ast = avgCol((g) => g.ast);
    const threes = avgCol((g) => g.threes);
    if (pts === undefined && reb === undefined && ast === undefined && threes === undefined) {
      return undefined;
    }
    return { pts: pts ?? 0, reb: reb ?? 0, ast: ast ?? 0, threes: threes ?? 0 };
  };
  const seasonAvg = avgFrom(modelLogs);
  const lastFiveAvg = avgFrom(modelLogs.slice(0, 5));

  const skipL10Sanity = skipL10SanityBandFromPricingCtx({
    reasons: ctx.reasons,
    returnContext: ctx.returnContext,
  });

  const pricedByMarket = new Map<string, PricedRung[]>();
  if (ctx.bestOdds) {
    for (const [key, val] of ctx.bestOdds) {
      const parts = key.split("|");
      if (parts.length < 3) continue;
      const [name, mkt, lineStr] = parts;
      if (normalizePlayerName(name) !== normalizePlayerName(ctx.playerName)) continue;
      const line = Number(lineStr);
      if (!Number.isFinite(line)) continue;
      const arr = pricedByMarket.get(mkt) ?? [];
      arr.push({ line, price: val.price });
      pricedByMarket.set(mkt, arr);
    }
  }

  const distributionModelP = (market: Market, line: number, rawModelP: number): number => {
    let modelP = rawModelP;
    if (market === "reb") {
      modelP = rebBlendedModelP({
        distributionP: rawModelP,
        logs: displayLogs,
        line,
        projectedMinutes: ctx.flags.projectedMinutes ?? means.minutes,
      });
    } else if (market === "pts") {
      modelP = ptsFormCorrectedModelP({
        distributionP: rawModelP,
        logs: displayLogs,
        line,
      });
    } else if (market === "q1pts" || market === "q1reb" || market === "q1ast") {
      modelP = q1BlendedModelP(rawModelP, displayLogs, market, line);
    }
    const mRank =
      ctx.matchupSignalsEnabled !== false && ctx.defense && ctx.defendingTeamId
        ? defenseRankFor(ctx.defense, ctx.defendingTeamId, ctx.playerPosition, market)
        : undefined;
    const delta =
      MATCHUP_ENABLED && ctx.matchupSignalsEnabled !== false
        ? matchupDeltaFromRank(mRank)
        : 0;
    if (delta !== 0) {
      modelP = applyMatchupToModelP(modelP, delta);
      ctx.matchupLog?.push({
        name: ctx.playerName,
        market,
        line,
        deltaPp: Math.round(delta * 1000) / 10,
      });
    }
    if (ctx.defendingTeamId && ctx.h2hLogs?.length) {
      const h2hSummary = computeH2hVsOpponent({
        logs: ctx.h2hLogs,
        defendingTeamId: ctx.defendingTeamId,
        opponentName: ctx.opponent,
        market,
        line,
        asOf: h2hAsOfFromSlateDate(ctx.slateDate),
        lineup: ctx.h2hLineup,
      });
      modelP = applyH2hBlendToModelP(modelP, h2hSummary);
    }
    return modelP;
  };

  const modelPsForMarketLadder = (
    market: Market,
    rungs: { line: number; distributionP: number }[]
  ): Map<number, number> => {
    const milestone = market === "dd" || market === "td";
    const sorted = [...rungs].sort((a, b) => a.line - b.line);
    const out = new Map<number, number>();
    for (const { line, distributionP } of sorted) {
      let modelP = distributionModelP(market, line, distributionP);
      if (milestone) {
        modelP = applyModelToLastTenSanityBand(modelP, market, line, displayLogs, {
          skip: skipL10Sanity,
        }).p;
        out.set(line, Math.min(PROBABILITY_CAP, Math.max(0, modelP)));
        continue;
      }
      modelP = shrinkModelProbability({
        sampleP: modelP,
        market,
        line,
        position: ctx.playerPosition,
        logs: ctx.logs,
      });
      out.set(line, modelP);
    }
    if (!milestone) {
      let prev = 1;
      for (const { line } of sorted) {
        const fixed = Math.min(out.get(line) ?? 0, prev);
        out.set(line, Math.round(fixed * 1000) / 1000);
        prev = fixed;
      }
      for (const { line } of sorted) {
        out.set(
          line,
          calibrateModelProbability(out.get(line) ?? 0, market, {
            market,
            line,
            seasonAvg,
            tags: ctx.tags ?? [],
            reasons: injurySeeds,
            playerId: ctx.playerId,
            team: ctx.team,
            opponent: ctx.opponent,
          })
        );
      }
      let prevPlatt = 1;
      for (const { line } of sorted) {
        const fixed = Math.min(out.get(line) ?? 0, prevPlatt);
        out.set(line, fixed);
        prevPlatt = fixed;
      }
      for (const { line } of sorted) {
        out.set(
          line,
          applyModelToLastTenSanityBand(out.get(line) ?? 0, market, line, displayLogs, {
            skip: skipL10Sanity,
          }).p
        );
      }
      let prevHit = 1;
      for (const { line } of sorted) {
        const fixed = Math.min(out.get(line) ?? 0, prevHit);
        out.set(line, Math.round(fixed * 1000) / 1000);
        prevHit = fixed;
      }
    }
    return out;
  };

  const addLeg = (
    market: Market,
    line: number,
    _rawModelP: number,
    ladderModelP?: number
  ) => {
    const mRank =
      ctx.matchupSignalsEnabled !== false && ctx.defense && ctx.defendingTeamId
        ? defenseRankFor(ctx.defense, ctx.defendingTeamId, ctx.playerPosition, market)
        : undefined;
    const probabilityMatchupShadow =
      MATCHUP_SHADOW_ENABLED && !MATCHUP_ENABLED
        ? probabilityWithMatchupShadow(ladderModelP ?? _rawModelP, mRank)
        : undefined;
    const delta =
      MATCHUP_ENABLED && ctx.matchupSignalsEnabled !== false
        ? matchupDeltaFromRank(mRank)
        : 0;
    const milestone = market === "dd" || market === "td";
    let modelP =
      ladderModelP ??
      (() => {
        let p = distributionModelP(market, line, _rawModelP);
        if (!milestone) {
          p = shrinkModelProbability({
            sampleP: p,
            market,
            line,
            position: ctx.playerPosition,
            logs: ctx.logs,
          });
          p = calibrateModelProbability(p, market, {
            market,
            line,
            seasonAvg,
            tags: ctx.tags ?? [],
            reasons: injurySeeds,
            playerId: ctx.playerId,
            team: ctx.team,
            opponent: ctx.opponent,
          });
        } else {
          p = Math.min(PROBABILITY_CAP, Math.max(0, p));
        }
        return p;
      })();
    const oddKeyEarly = legOddsLookupKey(ctx.playerName, market, line);
    const bookEarly =
      ctx.bestOdds?.get(oddKeyEarly) ??
      ctx.bestOdds?.get(`${ctx.playerName}|${market}|${line}`) ??
      ctx.bestOdds?.get(`${normalizePlayerName(ctx.playerName)}|${market}|${line}`);
    if (!milestone && modelP < 0.05 && !bookEarly) return;
    if (milestone && modelP < 0.01 && !bookEarly) return;
    if (market.startsWith("q1")) {
      const hr = q1HitRateLast10(
        displayLogs,
        market as "q1pts" | "q1reb" | "q1ast",
        line
      );
      if (hr != null && modelP - hr > Q1_HIT_RATE_GAP_PP) {
        ctx.q1Exclusions?.push(
          `${ctx.playerName} ${market} ${line}+: last-10 Q1 ${(hr * 100).toFixed(0)}% vs model ${(modelP * 100).toFixed(0)}%`
        );
        return;
      }
    }
    const oddKey = legOddsLookupKey(ctx.playerName, market, line);
    const displayKey = `${ctx.playerName}|${market}|${line}`;
    const book =
      bookEarly ??
      ctx.bestOdds?.get(oddKey) ??
      ctx.bestOdds?.get(displayKey) ??
      ctx.bestOdds?.get(`${normalizePlayerName(ctx.playerName)}|${market}|${line}`);

    let marketP: number | undefined;
    if (book) {
      marketP = impliedFromDecimalPrice(book.price);
    } else {
      marketP = borrowMarketImplied(line, pricedByMarket.get(market) ?? []);
    }

    const capProbe: PickLeg = {
      id: `${ctx.playerId}-${market}-${line}`,
      gameId: ctx.gameId,
      team: ctx.team,
      opponent: ctx.opponent,
      playerId: ctx.playerId,
      playerName: ctx.playerName,
      headshotUrl: ctx.headshotUrl,
      market,
      line,
      probability: modelP,
      modelProbability: modelP,
      marketProbability: marketP,
      fairPrice: 1,
      takeAt: 1,
      tags: [],
      reasons: [],
      recentTenVsLine: lastTenVsLine(ctx.logs, market, line),
    };
    const capped = capModelProbability(modelP, capProbe);
    modelP = capped.probability;
    const modelCapped = capped.capped;

    const blended = marketP != null ? blendProbability(modelP, marketP) : modelP;
    let finalP = Math.min(PROBABILITY_CAP, blended);
    let l10BandClampDriven = false;
    if (!milestone) {
      const band = applyModelToLastTenSanityBand(finalP, market, line, displayLogs, {
        skip: skipL10Sanity,
      });
      finalP = band.p;
      l10BandClampDriven = band.clampDriven;
    }
    if (!milestone && finalP < 0.05 && !book) return;
    if (milestone && finalP < 0.01 && !book) return;

    let fair: number;
    let takeAt: number;
    let fairUnavailable = false;
    let milestoneInsufficientReason: string | null = null;
    if (milestone) {
      const mp = milestoneLegPricing(
        finalP,
        displayLogs,
        market as "dd" | "td",
        ctx.minEdge
      );
      fairUnavailable = !mp.sufficient;
      milestoneInsufficientReason = mp.insufficientReason;
      if (!mp.sufficient && !book) return;
      if (mp.sufficient) {
        finalP = mp.probability;
        fair = mp.fair;
        takeAt = mp.takeAt;
      } else {
        fair = 0;
        takeAt = 0;
      }
    } else {
      ({ fair, takeAt } = fairAndTakeAt(finalP, ctx.minEdge));
    }
    const id = `${ctx.playerId}-${market}-${line}`;
    const tags: string[] = [...(ctx.tags ?? [])];
    let h2hVsOpp: PickLeg["h2hVsOpp"];
    let h2hSheetLine: string | undefined;
    let h2hSnapshot: PickLeg["h2hSnapshot"];
    const h2hAsOf = h2hAsOfFromSlateDate(ctx.slateDate);
    if (ctx.defendingTeamId && (ctx.h2hLogs ?? ctx.logs)) {
      const h2hSummary = computeH2hVsOpponent({
        logs: ctx.h2hLogs ?? ctx.logs,
        defendingTeamId: ctx.defendingTeamId,
        opponentName: ctx.opponent,
        market,
        line,
        asOf: h2hAsOf,
        lineup: ctx.h2hLineup,
      });
      if (h2hSummary && h2hSummary.meetings >= 2) {
        h2hVsOpp = {
          meetings: h2hSummary.meetings,
          hits: h2hSummary.hits,
          statAvg: h2hSummary.statAvg,
          minutesAvg: h2hSummary.minutesAvg,
        };
        h2hSheetLine = h2hSheetLineFromSummary(
          h2hSummary,
          market,
          line,
          ctx.opponent,
          ctx.defendingTeamId,
          h2hAsOf
        );
        h2hSnapshot = h2hPublishSnapshot(h2hSummary);
      }
    }
    if (modelCapped) tags.push("Model capped");
    if (finalP >= 0.72) tags.push("High probability");
    if (
      formerTeamOpponentTag({
        logs: ctx.h2hLogs ?? ctx.logs,
        currentTeamId: ctx.playerTeamId ?? "",
        opponentTeamId: ctx.defendingTeamId,
      })
    ) {
      tags.push("former_team");
    }
    if (ctx.flags.boardsShared && market === "reb") tags.push("boards shared");
    if (fairUnavailable) tags.push("Fair N/A");
    if (book && !l10BandClampDriven) {
      // Check price (outlier vs bookie median / lone high rung) applied later in runModel.
      if (book.price >= takeAt) {
        const implied = impliedFromDecimalPrice(book.price);
        if (finalP - implied > CHECK_NEWS_PP) tags.push("Check news");
        else tags.push("Value");
      }
    }

    let bookiePrices =
      ctx.allOdds?.get(oddKey) ?? ctx.allOdds?.get(displayKey);
    if (
      book &&
      (!bookiePrices || !Object.keys(bookiePrices).length)
    ) {
      bookiePrices = { [book.bookie]: book.price };
    }

    const leg: PickLeg = {
      id,
      gameId: ctx.gameId,
      team: ctx.team,
      opponent: ctx.opponent,
      playerId: ctx.playerId,
      playerName: ctx.playerName,
      headshotUrl: ctx.headshotUrl,
      market,
      line,
      probability: Math.round(finalP * 1000) / 1000,
      ...(l10BandClampDriven ? { l10BandClampDriven: true } : {}),
      modelProbability: Math.round(Math.min(PROBABILITY_CAP, modelP) * 1000) / 1000,
      preBlendModelProbability: Math.round(Math.min(PROBABILITY_CAP, modelP) * 1000) / 1000,
      probabilityMatchupShadow,
      matchupDeltaPp: delta !== 0 ? Math.round(delta * 1000) / 10 : undefined,
      marketProbability:
        marketP != null ? Math.round(marketP * 1000) / 1000 : undefined,
      fairPrice: fairUnavailable ? 0 : fair,
      takeAt: fairUnavailable ? 0 : takeAt,
      bestPrice: book?.price,
      bestBookie: book?.bookie,
      bookiePrices,
      oddsPulledAt: ctx.oddsPulledAt,
      tags,
      reasons: [],
      recentVsLine: lastFiveVsLine(displayLogs, market, line),
      recentTenVsLine: lastTenVsLine(displayLogs, market, line),
      lastTenStatValues: [...displayLogs]
        .sort((a, b) => b.date.localeCompare(a.date))
        .slice(0, 10)
        .map((g) => statValue(g, market)),
      lastTenOpponentAbbrevs: lastTenOpponentAbbrevs(displayLogs),
      lastTenGameDates: lastTenGameLogDates(displayLogs),
      lastTenBoxScores: stampLegSheetBoxScores(displayLogs),
      ...(market.startsWith("q1")
        ? {
            q1Last10HitRate: q1HitRateLast10(
              displayLogs,
              market as "q1pts" | "q1reb" | "q1ast",
              line
            ) ?? undefined,
            q1SeasonHitAtLine:
              q1SeasonHitFraction(
                displayLogs,
                market as "q1pts" | "q1reb" | "q1ast",
                line
              ) ?? undefined,
          }
        : {}),
      ...ctx.flags,
      ...(seasonAvg ? { seasonAvg } : {}),
      ...(lastFiveAvg ? { lastFiveAvg } : {}),
      ...(h2hVsOpp ? { h2hVsOpp } : {}),
      ...(h2hSheetLine ? { h2hSheetLine } : {}),
      ...(h2hSnapshot ? { h2hSnapshot } : {}),
    };
    leg.reasons = buildLegReasons({
      leg,
      logs: displayLogs,
      h2hLogs: ctx.h2hLogs ?? ctx.logs,
      h2hLineup: ctx.h2hLineup,
      seasonAvg,
      defense: ctx.defense,
      defendingTeamId: ctx.defendingTeamId,
      playerTeamId: ctx.playerTeamId,
      playerPosition: ctx.playerPosition,
      teamName: ctx.team,
      opponentName: ctx.opponent,
      tracking: ctx.tracking,
      seedReasons: injurySeeds,
      playerId: ctx.playerId,
      positionRanks: ctx.positionRanks,
      slateGame: ctx.slateGame,
      slateDate: ctx.slateDate,
      playerHome: ctx.playerHome,
      teamSeasonPpg: ctx.teamSeasonPpg,
    });
    leg.reasons = gateLegReasons(leg.reasons, leg.market, 3, leg.line);
    if (milestoneInsufficientReason) {
      leg.reasons = [
        { type: "form" as const, text: milestoneInsufficientReason },
        ...leg.reasons,
      ].slice(0, 5);
    }
    leg.reasonLine = topReasonLines(leg.reasons, 3);
    legs.push(leg);
  };

  const ptsSd = effectivePointsSd(means.pts, modelLogs);
  for (const market of ["pts", "reb", "ast", "3pm"] as const) {
    const mean = market === "3pm" ? means.threes : means[market];
    const dispersion =
      market === "pts"
        ? undefined
        : effectiveNbDispersion(
            market === "3pm" ? "3pm" : market,
            modelLogs
          );
    const mkt = market === "3pm" ? "3pm" : market;
    const apiLines = apiLinesForPlayerMarket(ctx.allOdds, ctx.playerName, mkt);
    const lines = unionPricingLines(mkt, apiLines);
    const distRungs = lines.map((line) => ({
      line,
      distributionP: probMarketOver(market, mean, line, {
        pointsSd: market === "pts" ? ptsSd : undefined,
        dispersion,
      }),
    }));
    const legMarket = market === "3pm" ? "3pm" : market;
    const modelMap = modelPsForMarketLadder(legMarket, distRungs);
    for (const { line, distributionP } of distRungs) {
      const ladderP = modelMap.get(line);
      if (ladderP == null) continue;
      addLeg(legMarket, line, distributionP, ladderP);
    }
  }

  const starterQ1 =
    ctx.flags.starterEligible === true &&
    (ctx.flags.projectedMinutes ?? 0) >= 24;

  if (starterQ1) {
    const q1p = means.pts * q1Share(displayLogs, "pts");
    const q1r = means.reb * q1Share(displayLogs, "reb");
    const q1a = means.ast * q1Share(displayLogs, "ast");

    const q1DispPts = effectiveNbDispersion("q1pts", modelLogs);
    const q1DispReb = effectiveNbDispersion("q1reb", modelLogs);
    const q1DispAst = effectiveNbDispersion("q1ast", modelLogs);
    for (const q1Market of ["q1pts", "q1reb", "q1ast"] as const) {
      const mean = q1Market === "q1pts" ? q1p : q1Market === "q1reb" ? q1r : q1a;
      const dispersion =
        q1Market === "q1pts" ? q1DispPts : q1Market === "q1reb" ? q1DispReb : q1DispAst;
      const lines = unionPricingLines(
        q1Market,
        apiLinesForPlayerMarket(ctx.allOdds, ctx.playerName, q1Market)
      );
      const distRungs = lines.map((line) => ({
        line,
        distributionP: probMarketOver(q1Market, mean, line, { dispersion }),
      }));
      const modelMap = modelPsForMarketLadder(q1Market, distRungs);
      for (const { line, distributionP } of distRungs) {
        const ladderP = modelMap.get(line);
        if (ladderP == null) continue;
        addLeg(q1Market, line, distributionP, ladderP);
      }
    }
  }

  const comboMeans = { pts: means.pts, reb: means.reb, ast: means.ast };
  const pDd = applyModelToLastTenSanityBand(
    probDoubleDouble(comboMeans),
    "dd",
    1,
    displayLogs,
    { skip: skipL10Sanity }
  ).p;
  const pTd = applyModelToLastTenSanityBand(
    probTripleDouble(comboMeans),
    "td",
    1,
    displayLogs,
    { skip: skipL10Sanity }
  ).p;
  const ddQuoted =
    ctx.bestOdds?.has(legOddsLookupKey(ctx.playerName, "dd", 1)) ||
    ctx.bestOdds?.has(`${normalizePlayerName(ctx.playerName)}|dd|1`);
  const tdQuoted =
    ctx.bestOdds?.has(legOddsLookupKey(ctx.playerName, "td", 1)) ||
    ctx.bestOdds?.has(`${normalizePlayerName(ctx.playerName)}|td|1`);
  if (pDd >= 0.03 || ddQuoted) addLeg("dd", 1, pDd);
  if (pTd >= 0.03 || tdQuoted) addLeg("td", 1, pTd);

  enforceMonotonicModelProbabilities(legs, {
    minEdge: ctx.minEdge,
    syncFair: true,
  });

  return legs.filter(
    (l) =>
      ((l.market === "dd" || l.market === "td") && (l.bestPrice ?? 0) > 1) ||
      (l.bestPrice != null && l.bestPrice > 1) ||
      (l.reasons?.length ?? 0) > 0 ||
      Boolean(l.reasonLine?.trim())
  );
}