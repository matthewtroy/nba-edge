import fs from "fs";
import path from "path";
import type {
  InjuryEntry,
  MetaJson,
  MultiBet,
  MultiNotBuilt,
  PickLeg,
  SlateGame,
} from "../lib/types.js";
import type { ModelPlayer } from "./model-engine.js";
import { runModel } from "./model-engine.js";
import { ensureTrackingCacheLoaded } from "../lib/player-tracking-espn.js";
import type { DefenseRatingsBundle } from "../lib/defense-ratings.js";
import type { PlayerPositionRankMap } from "../lib/player-position-rank.js";
import { computeSlateStatus } from "../lib/slate-publication.js";
import type { DataIndexDateEntry } from "../lib/data-index.js";
import { slateDataDir } from "../lib/data-index.js";
import {
  loadOfficialCard,
  shouldPublishOfficialCard,
  writeOfficialCard,
} from "../lib/official-card.js";
import { resolveOddsLastPulled } from "../lib/odds-pull-meta.js";
import { buildOddsCoverage } from "../lib/odds-coverage.js";
import { countPricedLegsByMarket, coverageAttachWarnings } from "../lib/odds-attach.js";
import { slateTipDateFromGames } from "../lib/slate-today.js";
import { buildPicksViewerFiles } from "../lib/picks-viewer-bundle.js";
import {
  Q1_GAME_LOG_DATA_ADMIN_NOTE,
  Q1_PER_QUARTER_GAME_LOGS_TRUSTED,
} from "../lib/q1-game-log-data.js";
import { attachInjuriesToSlate } from "../lib/injury-slate-merge.js";
import { alignInjuryEntriesToSlateRoster } from "../lib/injury-roster-align.js";
import type { OddsCacheFile } from "../lib/odds-cache-file.js";
import { gameOddsLabelsForUnpulled, gameOddsPriceAge } from "../lib/unpulled-odds.js";
import { evaluateOfficialPublishGate } from "../lib/official-card-gate.js";
import { logOfficialCard } from "../lib/official-card-log.js";
import { loadClvStore, writeClvStore } from "../lib/clv-store.js";
import { seedClvStoreFromPicks, stampPickOpenPrices } from "../lib/clv-seed.js";
import { hasAuPropPrices, isEveningSydney } from "../lib/official-card-time.js";
import { applySlateTipFreeze } from "../lib/slate-tip-freeze.js";
import { dedupeQ1Multis } from "../lib/multis-q1-dedupe.js";
import { attachDraftTiersToMultis, attachDraftTiersToPicks } from "../lib/draft-tier.js";
import { pickLegFromSnapshot } from "../lib/official-leg-snapshot.js";
import { countPricedPickLegs } from "../lib/odds-cache-guard.js";
import { freezeInjuriesAtTip, mergeInjuriesReportTime } from "../lib/injury-tip-freeze.js";
import { refreshInjuriesAtTip } from "../lib/injuries-at-tip.js";
import { freezeTippedSlate, gitPreTipLoader } from "../lib/reasons-at-tip-restore.js";
import { attachTeammateEffectsToInjuries } from "../lib/injury-teammate-effects.js";
import {
  INJURY_STATUS_HISTORY_FILE,
  writeInjuryStatusHistoryFile,
} from "../lib/injury-status-history.js";
import { prepareInjuriesForPersist } from "../lib/injury-status-persist.js";
import { mergeNewsEvents, type NewsEvent } from "../lib/news-events.js";
import { bestMyBookiePrice, breakingAnglesFromPicks } from "../lib/breaking-angles.js";
import { notifyBreakingAngles } from "../lib/breaking-notify.js";
import type { ModelSpeed } from "./model-engine.js";
import type { GameLogCacheFile } from "../lib/game-log-cache.js";
import type { RostersFile } from "../lib/rosters-file.js";
import { runSpotChecks, formatSpotCheckLines } from "../lib/spot-check-run.js";
import { writeDraftCardBundle } from "../lib/draft-card-write.js";
import { summarizePricedCoverage, type PricedPlayerDrop } from "../lib/priced-player-coverage.js";
import { publishSlateAlertLines } from "../lib/publish-slate-alerts.js";
import {
  refreshFrozenPickPrices,
  shouldFreezeOfficialSlatePicks,
} from "../lib/official-slate-freeze.js";
import { buildPitLogsMap, playbookLogsByPlayer } from "../lib/point-in-time-audit.js";
import {
  angleCoverageAlertLine,
  angleRotationGapCiLines,
  rotationOutDiagnosticLines,
} from "../lib/angle-coverage-alert.js";
import {
  prePublishAuditBlocksPublish,
  runPrePublishAudit,
  type PrePublishAuditReport,
} from "../lib/pre-publish-audit.js";

export interface SlateBundleInput {
  rootDir: string;
  rootOutDir: string;
  slate: SlateGame[];
  injuriesAll: InjuryEntry[];
  playersAll: ModelPlayer[];
  rosterIds: Set<string>;
  playerSkips?: PricedPlayerDrop[];
  oddsMap: Map<string, { price: number; bookie: string }>;
  allOddsMap: Map<string, Record<string, number>>;
  oddsPulledAt?: string;
  oddsPayloads: unknown[];
  sources: Record<string, string>;
  cache: OddsCacheFile;
  now: Date;
  nbaOfficialUrl?: string;
  nbaOfficialLastTriedUrl?: string;
  officialReport?: import("../lib/types.js").OfficialReportMeta;
  officialReportUnapplied?: string;
  unpulledGameIds?: Set<string>;
  skipOfficialPublish?: boolean;
  publishNow?: boolean;
  explicitPublishDate?: string | null;
  blockOfficialRepublish?: boolean;
  defense?: DefenseRatingsBundle;
  matchupSignalsEnabled?: boolean;
  positionRanks?: PlayerPositionRankMap;
  publishSkipReason?: string;
  probedGames?: import("../lib/types.js").MetaJson["probedGames"];
  publishCheckedAt?: string;
  q1MarketsEnabled?: boolean;
  q1MarketsBookies?: string[];
  q1MarketsNote?: string;
  teamSeasonPpgByTeamId?: Map<string, number>;
  gameLogCache?: GameLogCacheFile;
  rostersFile?: RostersFile | null;
  /** Scout run: write draft-card.json (never official-card.json). */
  scoutDraft?: boolean;
  /** Official Sydney publish build. */
  speedAtPublish?: boolean;
  /** Workflow republish_card / force_republish — remodeled picks, not price-only freeze. */
  republishCard?: boolean;
  missedPublishSafety?: boolean;
  /** This tick is a scout odds pull. */
  speedScoutPull?: boolean;
  scoutLastPullAt?: string;
  picksBeforeIngest?: PickLeg[];
}

/** Drop players not on this slate and pin gameId / opponent to today's slate game (not stale IDs). */
export function alignPlayersToSlate(
  players: ModelPlayer[],
  slate: SlateGame[]
): ModelPlayer[] {
  const gameByTeam = new Map<string, SlateGame>();
  for (const g of slate) {
    gameByTeam.set(g.homeTeamId, g);
    gameByTeam.set(g.awayTeamId, g);
  }
  const slateIds = new Set(slate.map((g) => g.id));
  return players
    .filter((p) => gameByTeam.has(p.teamId))
    .map((p) => {
      const game = gameByTeam.get(p.teamId)!;
      const home = game.homeTeamId === p.teamId;
      return {
        ...p,
        gameId: game.id,
        opponent: home ? game.awayTeam : game.homeTeam,
        opponentTeamId: home ? game.awayTeamId : game.homeTeamId,
      };
    })
    .filter((p) => slateIds.has(p.gameId));
}

/** @deprecated use alignPlayersToSlate */
export function filterPlayersForSlate(
  players: ModelPlayer[],
  slate: SlateGame[]
): ModelPlayer[] {
  return alignPlayersToSlate(players, slate);
}

export function writeSlateBundle(input: SlateBundleInput): DataIndexDateEntry | null {
  const tipDate = slateTipDateFromGames(input.slate);
  if (!tipDate || !input.slate.length) return null;

  const outDir = slateDataDir(input.rootOutDir, tipDate);
  fs.mkdirSync(outDir, { recursive: true });

  let injuries = mergeInjuriesReportTime(
    attachInjuriesToSlate(input.injuriesAll, input.slate)
  );
  injuries = alignInjuryEntriesToSlateRoster(
    injuries,
    input.slate,
    input.rostersFile ?? null
  );
  const players = filterPlayersForSlate(input.playersAll, input.slate);
  const rosterIds = new Set([...input.rosterIds].filter((id) => players.some((p) => p.id === id)));

  ensureTrackingCacheLoaded(input.rootDir, tipDate, players);

  const preOfficialCard = loadOfficialCard(outDir);
  const freezeOfficialPicks = shouldFreezeOfficialSlatePicks({
    card: preOfficialCard,
    tipDate,
    scoutDraft: input.scoutDraft,
    publishNow: input.publishNow,
    republishCard: input.republishCard,
    speedAtPublish: input.speedAtPublish,
  });

  const priorForNewsPath = path.join(outDir, "injuries.json");
  const hadPriorInjuries = fs.existsSync(priorForNewsPath);
  const priorForNews = hadPriorInjuries
    ? (JSON.parse(fs.readFileSync(priorForNewsPath, "utf8")) as InjuryEntry[])
    : [];
  const picksPathEarly = path.join(outDir, "picks.json");
  const multisPathEarly = path.join(outDir, "multis.json");
  const priorMetaPath = path.join(outDir, "meta.json");
  const priorPricedLegs = fs.existsSync(picksPathEarly)
    ? countPricedPickLegs(
        JSON.parse(fs.readFileSync(picksPathEarly, "utf8")) as PickLeg[]
      )
    : 0;

  let modelRun: ReturnType<typeof runModel>;
  if (
    freezeOfficialPicks &&
    fs.existsSync(picksPathEarly) &&
    fs.existsSync(multisPathEarly)
  ) {
    const frozenPicks = JSON.parse(
      fs.readFileSync(picksPathEarly, "utf8")
    ) as PickLeg[];
    const frozenMultisRaw = JSON.parse(
      fs.readFileSync(multisPathEarly, "utf8")
    ) as { bets?: MultiBet[]; notBuilt?: MultiNotBuilt[] };
    const pricedPicks = refreshFrozenPickPrices(
      frozenPicks,
      input.oddsMap,
      input.allOddsMap,
      input.oddsPulledAt
    );
    const priorMeta = fs.existsSync(priorMetaPath)
      ? (JSON.parse(fs.readFileSync(priorMetaPath, "utf8")) as MetaJson)
      : undefined;
    console.log(
      `slate bundle: official freeze ${tipDate} — price refresh only (${pricedPicks.length} legs, ${countPricedPickLegs(pricedPicks)} priced)`
    );
    modelRun = {
      picks: pricedPicks,
      multis: frozenMultisRaw.bets ?? [],
      multisPayload: {
        bets: frozenMultisRaw.bets ?? [],
        notBuilt: frozenMultisRaw.notBuilt ?? [],
        gateViolations: [],
      },
      meta: {
        lastUpdated: input.now.toISOString(),
        sources: { ...input.sources },
        whatChanged: priorMeta?.whatChanged ?? [],
        oddsLastPulled: input.oddsPulledAt ?? input.cache.lastPulled,
        slateSize: input.slate.length,
      },
      whatChanged: priorMeta?.whatChanged ?? [],
      modelSanity: {
        checked: 0,
        failed: 0,
        blockRepublish: false,
        examples: [],
      },
      speed: {
        newsEvents: [],
        beneficiaries: [],
        beforeTheNews: [],
        rampSentences: [],
        beforeTheNewsTick: false,
      },
    };
  } else {
    modelRun = runModel({
    rootDir: input.rootDir,
    slate: input.slate,
    injuries,
    players,
    priorInjuries: priorForNews,
    hadPriorInjuries,
    speedTick: { atPublish: input.speedAtPublish, scoutPull: input.speedScoutPull },
    rosterIds,
    oddsMap: input.oddsMap,
    allOddsMap: input.allOddsMap,
    oddsPulledAt: input.oddsPulledAt,
    metaSources: { ...input.sources },
    defense: input.defense,
    matchupSignalsEnabled: input.matchupSignalsEnabled,
    slateTipDate: tipDate,
    positionRanks: input.positionRanks,
    teamSeasonPpgByTeamId: input.teamSeasonPpgByTeamId,
    now: input.now,
  });
  }

  let { picks, multis, multisPayload, meta, whatChanged } = modelRun;
  const coverage = summarizePricedCoverage({
    oddsKeys: input.oddsMap.keys(),
    consideredNames: players,
    picks,
    skips: input.playerSkips ?? [],
  });
  console.log(coverage.line);
  if (coverage.warning) console.log(coverage.warning);
  injuries = attachTeammateEffectsToInjuries(injuries, players);
  const preFreezeOfficial = loadOfficialCard(outDir);
  if (preFreezeOfficial?.legSnapshots && countPricedPickLegs(picks) === 0) {
    const snapLegs = Object.values(preFreezeOfficial.legSnapshots).map(pickLegFromSnapshot);
    const pricedSnaps = snapLegs.filter(
      (p) =>
        (p.bestPrice != null && p.bestPrice > 1) ||
        (p.bookiePrices && Object.values(p.bookiePrices).some((v) => v != null && v > 1))
    );
    if (pricedSnaps.length) {
      console.log(
        `slate bundle: rebuilt ${pricedSnaps.length} priced legs from official snapshots (no live prices)`
      );
      const byId = new Map(picks.map((p) => [p.id, p]));
      for (const leg of pricedSnaps) byId.set(leg.id, leg);
      picks = [...byId.values(), ...picks.filter((p) => !byId.has(p.id))];
    }
  }
  const publishGate = evaluateOfficialPublishGate({
    slateGameCount: input.slate.length,
    pickCount: picks.length,
    players,
    sanity: modelRun.modelSanity,
  });
  const blockOfficialRepublish = publishGate.block;
  for (const warn of publishGate.warnings) {
    console.log(`::warning::official publish gate: ${warn}`);
  }

  const picksPath = path.join(outDir, "picks.json");
  let previousLegCount = 0;
  if (fs.existsSync(picksPath)) {
    try {
      const prev = JSON.parse(fs.readFileSync(picksPath, "utf8")) as unknown[];
      if (Array.isArray(prev)) previousLegCount = prev.length;
    } catch {
      previousLegCount = 0;
    }
  }
  if (picks.length === 0 && input.slate.length > 0 && previousLegCount > 0) {
    console.log(
      `slate bundle blocked: refusing to overwrite ${tipDate} picks (${previousLegCount} legs) with 0 legs`
    );
    return null;
  }
  const unpulledLabels = input.unpulledGameIds?.size
    ? gameOddsLabelsForUnpulled(picks, input.unpulledGameIds)
    : undefined;
  const priceAge = gameOddsPriceAge(
    picks,
    input.slate,
    input.oddsPulledAt ?? input.cache.lastPulled
  );
  if (unpulledLabels || priceAge) {
    meta = {
      ...meta,
      ...(unpulledLabels ? { gameOddsLabels: unpulledLabels } : {}),
      ...(priceAge ? { gameOddsPriceAge: priceAge } : {}),
    };
  }
  const existingOfficial = loadOfficialCard(outDir);
  const oddsCoverage = {
    ...buildOddsCoverage(input.oddsPayloads, input.oddsPulledAt ?? input.now.toISOString()),
    slateTipDate: tipDate,
    slateGameCount: input.slate.length,
  };
  const pricedLegCounts = countPricedLegsByMarket(picks);
  const oddsAttachWarnings = coverageAttachWarnings(oddsCoverage, pricedLegCounts);

  const oddsLastDisplayed =
    countPricedPickLegs(picks) === 0
      ? undefined
      : resolveOddsLastPulled(
          picks,
          input.oddsPulledAt ?? input.cache.lastPulled,
          meta.oddsLastPulled
        );

  const priorMeta = fs.existsSync(path.join(outDir, "meta.json"))
    ? (JSON.parse(fs.readFileSync(path.join(outDir, "meta.json"), "utf8")) as MetaJson)
    : undefined;

  const metaOut: MetaJson = {
    ...meta,
    slateTipDate: tipDate,
    oddsLastPulled: oddsLastDisplayed,
    whatChanged,
    ...(input.nbaOfficialUrl ? { nbaOfficialUrl: input.nbaOfficialUrl } : {}),
    ...(input.nbaOfficialLastTriedUrl ? { nbaOfficialLastTriedUrl: input.nbaOfficialLastTriedUrl } : {}),
    ...(input.officialReport ? { officialReport: input.officialReport } : {}),
    ...(input.officialReportUnapplied
      ? { officialReportUnapplied: input.officialReportUnapplied }
      : {}),
    pricedLegCounts,
    ...(oddsAttachWarnings.length ? { oddsAttachWarnings } : {}),
    ...(multisPayload.gateViolations?.length
      ? { gateViolations: multisPayload.gateViolations }
      : {}),
    ...(meta.gameOddsLabels ? { gameOddsLabels: meta.gameOddsLabels } : {}),
    ...(meta.gameOddsPriceAge ? { gameOddsPriceAge: meta.gameOddsPriceAge } : {}),
    ...(input.publishSkipReason
      ? {
          publishSkipReason: input.publishSkipReason,
          probedGames: input.probedGames,
          publishCheckedAt: input.publishCheckedAt,
        }
      : {}),
    ...(input.q1MarketsNote
      ? {
          q1MarketsEnabled: input.q1MarketsEnabled,
          q1MarketsBookies: input.q1MarketsBookies,
          q1MarketsNote: input.q1MarketsNote,
        }
      : {}),
    ...(!Q1_PER_QUARTER_GAME_LOGS_TRUSTED
      ? { q1GameLogDataNote: Q1_GAME_LOG_DATA_ADMIN_NOTE }
      : {}),
  };

  if (input.gameLogCache && picks.length) {
    const spot = runSpotChecks({
      slateDate: tipDate,
      picks,
      slate: input.slate,
      injuries,
      cache: input.gameLogCache,
      rosters: input.rostersFile,
    });
    metaOut.spotCheck = {
      ranAt: spot.ranAt,
      passCount: spot.passCount,
      failCount: spot.failCount,
      checks: Object.fromEntries(
        Object.entries(spot.checks).map(([k, v]) => [k, { pass: v.pass, why: v.why }])
      ),
    };
    for (const line of formatSpotCheckLines(spot)) {
      console.log(`spot: ${line}`);
    }
  }

  if (input.scoutDraft && hasAuPropPrices(picks)) {
    const logsByPlayer = new Map(players.map((p) => [p.id, p.gameLogs] as const));
    const { draft } = writeDraftCardBundle(outDir, {
      now: input.now,
      slate: input.slate,
      multis,
      notBuilt: multisPayload.notBuilt,
      injuries,
      meta: metaOut,
      picks,
      logsByPlayer,
    });
    metaOut.draftCard = { slateDate: tipDate, scoutedAt: draft.scoutedAt, draft: true };
    console.log(`draft-card: ${tipDate} scouted ${draft.scoutedAt}`);
  } else if (
    !input.skipOfficialPublish &&
    !blockOfficialRepublish &&
    !input.blockOfficialRepublish &&
    shouldPublishOfficialCard(input.now, picks, existingOfficial, tipDate, {
      publishNow: input.publishNow,
      scheduled950: input.speedAtPublish,
      missedPublishSafety: input.missedPublishSafety,
      slate: input.slate,
      explicitPublishDate: input.explicitPublishDate,
    })
  ) {
    const official = writeOfficialCard(outDir, {
      now: input.now,
      slate: input.slate,
      multis,
      notBuilt: multisPayload.notBuilt,
      injuries,
      meta: metaOut,
      picks,
    });
    metaOut.officialCard = {
      lockedAt: official.lockedAt,
      publishedAt: official.publishedAt ?? official.lockedAt,
      slateDate: tipDate,
      bookie: official.bookie,
    };
    logOfficialCard("published", `${tipDate}, ${official.bookie}`);
  } else if (existingOfficial?.slateDate === tipDate) {
    metaOut.officialCard = {
      lockedAt: existingOfficial.lockedAt,
      publishedAt: existingOfficial.publishedAt ?? existingOfficial.lockedAt,
      slateDate: existingOfficial.slateDate,
      bookie: existingOfficial.bookie,
    };
    const pub = existingOfficial.publishedAt ?? existingOfficial.lockedAt;
    logOfficialCard("kept", `published ${pub}`);
  } else {
    const reasons: string[] = [];
    if (input.skipOfficialPublish) reasons.push("skip official publish flag");
    if (blockOfficialRepublish || publishGate.block) {
      reasons.push(...publishGate.reasons);
    }
    if (modelRun.modelSanity.blockRepublish) {
      reasons.push("model sanity degraded (card not blocked)");
    }
    if (existingOfficial?.slateDate === tipDate) reasons.push("already locked");
    if (
      !input.publishNow &&
      !isEveningSydney(input.now) &&
      process.env.OFFICIAL_CARD_LOCK !== "1" &&
      process.env.PIPELINE_PUBLISH_NOW !== "1"
    ) {
      reasons.push("outside evening window");
    }
    if (!hasAuPropPrices(picks)) reasons.push("no AU prop prices");
    logOfficialCard("blocked", reasons.join("; ") || "gate");
  }

  const officialForStatus = loadOfficialCard(outDir);
  const { status, statusLabel } = computeSlateStatus(
    input.slate,
    metaOut,
    officialForStatus,
    input.now
  );
  metaOut.slatePublicationStatus = status;
  metaOut.slateStatusLabel = statusLabel;

  let slateOut = input.slate;
  let picksOut = picks;
  let multisOut = multis;
  const prevSlatePath = path.join(outDir, "slate.json");
  const prevPicksPath = path.join(outDir, "picks.json");
  const prevMultisPath = path.join(outDir, "multis.json");
  if (
    fs.existsSync(prevSlatePath) &&
    fs.existsSync(prevPicksPath) &&
    fs.existsSync(prevMultisPath)
  ) {
    try {
      const previousSlate = JSON.parse(
        fs.readFileSync(prevSlatePath, "utf8")
      ) as SlateGame[];
      const previousPicks = JSON.parse(
        fs.readFileSync(prevPicksPath, "utf8")
      ) as PickLeg[];
      const previousMultisRaw = JSON.parse(
        fs.readFileSync(prevMultisPath, "utf8")
      ) as { bets?: MultiBet[] };
      const previousMultis = previousMultisRaw.bets ?? [];
      const frozen = applySlateTipFreeze({
        previousSlate,
        incomingSlate: input.slate,
        previousPicks,
        incomingPicks: picks,
        previousMultis,
        incomingMultis: multis,
        now: input.now,
      });
      slateOut = frozen.slate;
      picksOut = frozen.picks;
      multisOut = frozen.multis;
      const prevInjuries = JSON.parse(
        fs.readFileSync(path.join(outDir, "injuries.json"), "utf8")
      ) as InjuryEntry[];
      injuries = freezeInjuriesAtTip(
        prevInjuries,
        injuries,
        slateOut,
        input.now
      );
    } catch {
      /* first publish */
    }
  }

  const injuryHistory = [...(priorMeta?.injuriesAtTip ?? []), ...injuries];
  metaOut.injuriesAtTip = refreshInjuriesAtTip(
    priorMeta?.injuriesAtTip,
    injuryHistory,
    slateOut,
    input.now
  );
  const restored = freezeTippedSlate({
    slateDate: tipDate,
    slate: slateOut,
    picks: picksOut,
    meta: priorMeta,
    now: input.now,
    loadPreTip: gitPreTipLoader(input.rootDir),
  });
  picksOut = restored.picks;
  metaOut.reasonsAtTip = restored.reasonsAtTip;
  if (restored.reasonsFrozenFrom) metaOut.reasonsFrozenFrom = restored.reasonsFrozenFrom;

  picksOut = attachDraftTiersToPicks(picksOut);
  const picksByIdOut = new Map(picksOut.map((p) => [p.id, p] as const));
  multisOut = dedupeQ1Multis(multisOut, picksByIdOut);
  multisOut = attachDraftTiersToMultis(multisOut, picksByIdOut);

  fs.writeFileSync(path.join(outDir, "slate.json"), JSON.stringify(slateOut, null, 2));
  const priorInjuriesPath = path.join(outDir, "injuries.json");
  const priorInjuries = fs.existsSync(priorInjuriesPath)
    ? (JSON.parse(fs.readFileSync(priorInjuriesPath, "utf8")) as InjuryEntry[])
    : [];
  const teamPlayerIds = new Map<string, string[]>();
  for (const p of players) {
    const arr = teamPlayerIds.get(p.teamId) ?? [];
    arr.push(p.id);
    teamPlayerIds.set(p.teamId, arr);
  }
  const historyPath = path.join(input.rootOutDir, INJURY_STATUS_HISTORY_FILE);
  const persisted = prepareInjuriesForPersist(
    input.rootOutDir,
    tipDate,
    priorInjuries,
    injuries,
    teamPlayerIds,
    input.now.toISOString()
  );
  injuries = persisted.injuries;
  writeInjuryStatusHistoryFile(historyPath, persisted.history);
  fs.writeFileSync(priorInjuriesPath, JSON.stringify(injuries, null, 2));
  const officialAfterBuild = loadOfficialCard(outDir);
  if (officialAfterBuild?.slateDate === tipDate) {
    stampPickOpenPrices(picksOut);
    const dataRoot = path.dirname(outDir);
    const clvStore = loadClvStore(dataRoot);
    seedClvStoreFromPicks(
      clvStore,
      picksOut,
      officialAfterBuild.multis,
      tipDate,
      input.now,
      officialAfterBuild.gamesSgms
    );
    writeClvStore(dataRoot, clvStore);
  }
  if (input.gameLogCache) {
    const logsByPlayer = playbookLogsByPlayer({
      cache: input.gameLogCache,
      slateDate: tipDate,
      slateGameIds: new Set(input.slate.map((g) => g.id)),
    });
    for (const diag of rotationOutDiagnosticLines({
      slate: input.slate,
      picks: picksOut,
      injuries,
      logsByPlayer,
    })) {
      console.log(diag);
    }
    const coverageLine = angleCoverageAlertLine({
      tipDate,
      slate: input.slate,
      picks: picksOut,
      injuries,
      logsByPlayer,
    });
    if (coverageLine) console.error(coverageLine);
    for (const rotGapLine of angleRotationGapCiLines({
      tipDate,
      slate: input.slate,
      picks: picksOut,
      injuries,
      logsByPlayer,
    })) {
      if (rotGapLine.startsWith("::error::")) console.error(rotGapLine);
      else console.warn(rotGapLine);
    }
  }

  const playbookTagged = picksOut.filter((p) =>
    (p.tags ?? []).some((t) => t.startsWith("playbook:"))
  ).length;
  const pricedLegCount = picksOut.filter(
    (p) =>
      (p.bestPrice != null && p.bestPrice > 1) ||
      (p.bookiePrices && Object.values(p.bookiePrices).some((v) => v > 1))
  ).length;
  if (input.slate.length >= 3 && pricedLegCount > 0 && playbookTagged === 0) {
    const line = `::error::angle engine produced 0 tags for ${tipDate}`;
    console.error(line);
    throw new Error(line);
  }
  fs.writeFileSync(path.join(outDir, "picks.json"), JSON.stringify(picksOut, null, 2));
  const viewer = buildPicksViewerFiles(picksOut);
  fs.writeFileSync(path.join(outDir, "picks-index.json"), JSON.stringify(viewer.index));
  fs.writeFileSync(path.join(outDir, "players.json"), JSON.stringify(viewer.players));
  fs.writeFileSync(
    path.join(outDir, "multis.json"),
    JSON.stringify({ bets: multisOut, notBuilt: multisPayload.notBuilt }, null, 2)
  );
  fs.writeFileSync(
    path.join(outDir, "odds-coverage.json"),
    JSON.stringify(oddsCoverage, null, 2)
  );
  fs.writeFileSync(path.join(outDir, "meta.json"), JSON.stringify(metaOut, null, 2));
  if (!freezeOfficialPicks) {
    writeSpeedFiles(outDir, input.now, modelRun.speed, picksOut);
  }

  const priced = picksOut.filter(
    (p) =>
      (p.bestPrice != null && p.bestPrice > 1) ||
      (p.bookiePrices && Object.values(p.bookiePrices).some((v) => v > 1))
  ).length;
  const officialPublished = Boolean(
    metaOut.officialCard?.publishedAt ?? metaOut.officialCard?.lockedAt
  );
  const publishIntent =
    input.speedAtPublish === true ||
    input.publishNow === true ||
    input.missedPublishSafety === true;

  let prePublishAudit: PrePublishAuditReport | undefined;
  if (publishIntent || input.scoutDraft) {
    const logsByPlayer =
      input.gameLogCache != null
        ? playbookLogsByPlayer({
            cache: input.gameLogCache,
            slateDate: tipDate,
            slateGameIds: new Set(input.slate.map((g) => g.id)),
          })
        : undefined;
    prePublishAudit = runPrePublishAudit({
      now: input.now,
      slateDate: tipDate,
      slate: slateOut,
      picks: picksOut,
      picksBeforeIngest: input.picksBeforeIngest,
      multis: multisOut,
      notBuilt: multisPayload.notBuilt,
      injuries,
      meta: metaOut,
      oddsCoverage,
      pricedLegCounts,
      oddsPulledAt: metaOut.oddsLastPulled ?? input.oddsPulledAt,
      scoutLastPullAt: input.scoutLastPullAt,
      publishTick: publishIntent,
      officialPublished,
      logsByPlayer,
    });
    fs.writeFileSync(
      path.join(outDir, "pre-publish-audit.json"),
      JSON.stringify(prePublishAudit, null, 2)
    );
    for (const line of prePublishAudit.ciLines) {
      if (line.startsWith("::error::")) console.error(line);
      else if (line.startsWith("::warning::")) console.warn(line);
    }
    if (publishIntent && prePublishAuditBlocksPublish(prePublishAudit)) {
      throw new Error(
        prePublishAudit.ciLines.find((l) => l.startsWith("::error::")) ??
          `pre-publish audit failed for ${tipDate}`
      );
    }
  }

  for (const line of publishSlateAlertLines({
    now: input.now,
    tipDate,
    slateGameCount: slateOut.length,
    picks: picksOut,
    meta: metaOut,
    oddsLastPulled:
      metaOut.oddsLastPulled ?? input.oddsPulledAt ?? input.cache.lastPulled,
    pricedLegCounts: metaOut.pricedLegCounts,
    officialPublished,
    publishTick: publishIntent,
    priorPricedLegs: freezeOfficialPicks ? priorPricedLegs : undefined,
  })) {
    console.error(line);
    throw new Error(line);
  }
  console.log(
    `slate ${tipDate}: ${slateOut.length} games, ${picksOut.length} legs, ${multisOut.length} multis, ${priced} priced`
  );

  const firstTipMs = Math.min(
    ...input.slate.map((g) => new Date(g.startTime).getTime()).filter(Number.isFinite)
  );
  const firstTipIso = Number.isFinite(firstTipMs)
    ? new Date(firstTipMs).toISOString()
    : undefined;

  return {
    date: tipDate,
    status,
    statusLabel,
    gameCount: slateOut.length,
    legCount: picksOut.length,
    multiCount: multisOut.length,
    lastUpdated: metaOut.lastUpdated,
    firstTipIso,
  };
}

function writeSpeedFiles(
  outDir: string,
  now: Date,
  speed: ModelSpeed,
  picks: PickLeg[]
): void {
  const eventsPath = path.join(outDir, "news-events.json");
  let existing: NewsEvent[] = [];
  if (fs.existsSync(eventsPath)) {
    try {
      existing = JSON.parse(fs.readFileSync(eventsPath, "utf8")) as NewsEvent[];
    } catch {
      existing = [];
    }
  }
  const events = mergeNewsEvents(existing, speed.newsEvents);
  fs.writeFileSync(eventsPath, `${JSON.stringify(events, null, 2)}\n`);
  const angles = breakingAnglesFromPicks({
    at: now.toISOString(),
    events,
    beneficiaries: speed.beneficiaries,
    picks,
  });
  fs.writeFileSync(path.join(outDir, "breaking-angles.json"), `${JSON.stringify(angles, null, 2)}\n`);
  const before = speed.beforeTheNews.map((row) => ({
    ...row,
    beneficiaries: row.beneficiaries.map((b) => {
      const leg = picks.find((p) => p.playerId === b.playerId && p.market === "pts");
      const quote = leg ? bestMyBookiePrice(leg) : null;
      return {
        ...b,
        rung: leg ? `${leg.market} ${leg.line}+` : b.rung,
        bookie: quote?.bookie,
        price: quote?.price,
        fair: leg?.fairPrice,
      };
    }),
  }));
  fs.writeFileSync(
    path.join(outDir, "before-the-news.json"),
    `${JSON.stringify(before, null, 2)}\n`
  );
  const ramps = speed.rampSentences.flatMap((row) => {
    const leg = picks.find((p) => p.playerId === row.playerId && p.tags.includes("R1-ramp"));
    if (!leg) return [];
    const quote = bestMyBookiePrice(leg);
    return [
      {
        playerName: row.playerName,
        sentence: row.sentence,
        market: leg.market,
        line: leg.line,
        bookie: quote?.bookie ?? leg.bestBookie ?? "",
        price: quote?.price ?? leg.bestPrice ?? leg.fairPrice,
        fair: leg.fairPrice,
      },
    ];
  });
  fs.writeFileSync(path.join(outDir, "ramp-angles.json"), `${JSON.stringify(ramps, null, 2)}\n`);
  const r1Rates = picks
    .filter((leg) => leg.tags.includes("R1-rate") && (leg.reasonLine ?? "").includes("Per-minute:"))
    .map((leg) => {
      const quote = bestMyBookiePrice(leg);
      return {
        playerName: leg.playerName,
        sentence: (leg.reasonLine ?? "").split(" · ")[0] ?? "",
        market: leg.market,
        line: leg.line,
        bookie: quote?.bookie ?? leg.bestBookie ?? "",
        price: quote?.price ?? leg.bestPrice ?? leg.fairPrice,
        fair: leg.fairPrice,
      };
    });
  fs.writeFileSync(path.join(outDir, "r1-rate-angles.json"), `${JSON.stringify(r1Rates, null, 2)}\n`);
  void notifyBreakingAngles(angles);
}