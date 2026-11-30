import type { GameLogCacheFile } from "./game-log-cache.js";
import type { InjuryEntry, MultiBet, MultiNotBuilt, PickLeg, SlateGame } from "./types.js";
import {
  runOfflineSlate,
  fromDataBranch,
  historyLegsFromData,
} from "./model-calibration-offline.js";
import { buildMultis } from "./multis.js";
import {
  buildAngleFirstContext,
  classifyLegAngleFirst,
  setAngleFirstContext,
} from "./angle-first-official.js";
import { buildLegAngles, type LegAngleKind } from "./leg-angle.js";
import { peckingVerdictForLeg } from "./pecking-order.js";
import { angleFirstOfficialEnabled } from "./angle-first-config.js";
import {
  settledAngleRows,
  summarizeSettledRows,
  summarizeEvidenceTable,
  summarizeValueOnlyEvidence,
  type EvidenceBucket,
} from "./angle-history-mapper.js";
import {
  buildMinutesForecastsForPicks,
  minutesMaeBySituation,
} from "./minutes-forecast-slate.js";
import {
  assertPointInTimeInputs,
  buildPitLogsMap,
} from "./point-in-time-audit.js";
import { anglesWithoutPrices } from "./minutes-forecast-angle.js";
import { matchupCountsAsAngle } from "./angle-first-config.js";
import type { DefenseRatingsBundle } from "./defense-ratings.js";

const SLATE = "2026-11-30";
const SETTLED = ["2026-11-25", "2026-11-26", "2026-11-28"];

export type AngleAuditResult = {
  slateDate: string;
  flagOff: boolean;
  coverage: {
    pricedLegs: number;
    hasAngle: number;
    byKind: Record<LegAngleKind, number>;
    peckingBlocked: number;
    priceOnlyAdmin: number;
    byMarket: Record<string, { priced: number; angled: number; pecking: number; priceOnly: number }>;
  };
  multis: {
    built: string[];
    notBuilt: { type: string; reason: string }[];
  };
  acceptance: {
    allTypesBuildOrExplained: boolean;
    absenceShareOnInjuryTeams: number;
    priceOnlyShareHighEv: number;
    spotChecks: Record<string, boolean>;
    pass: boolean;
  };
  settled: Record<
    string,
    ReturnType<typeof summarizeSettledRows> & { sampleNote: string }
  >;
  evidence: {
    note: string;
    combined: Record<
      EvidenceBucket,
      { legs: number; hits: number; hitRate: number; avgModelP: number; roi: number }
    >;
    bySlate: Record<string, ReturnType<typeof summarizeEvidenceTable>["combined"]>;
  };
  spotCheckDetails: Record<
    string,
    {
      pass: boolean;
      detected: boolean;
      why: string;
      baselineMin?: number;
      forecastMin?: number;
      angleText?: string;
    }
  >;
  valueOnlyEvidence: Record<
    EvidenceBucket,
    { legs: number; hits: number; hitRate: number; avgModelP: number; roi: number }
  >;
  minutesMae: Record<string, { n: number; mae: number }>;
  anglesWithoutPrices: { playerName: string; market: string; angleText: string }[];
  rootCauses: string[];
  minutesSignCause: string;
  pitBySlate: Record<string, { ok: boolean; violations: string[] }>;
  evidencePit: Record<
    EvidenceBucket,
    { legs: number; hits: number; hitRate: number; avgModelP: number; roi: number; clvSamples: number; clvAvg: number }
  >;
  valueOnlyPit: AngleAuditResult["valueOnlyEvidence"];
  evidencePitByMarket: import("./angle-history-mapper.js").EvidenceBucketRow[];
};

function playerMetaFromPicks(picks: PickLeg[]): Map<string, { position?: string }> {
  return new Map(picks.map((p) => [p.playerId, { position: undefined }]));
}

function playersMetaFromOffline(
  picks: PickLeg[],
  slate: SlateGame[],
  cache: GameLogCacheFile
): {
  logsByPlayer: Map<string, import("./types.js").PlayerGameLog[]>;
  playerMeta: Map<string, { defendingTeamId?: string; position?: string }>;
} {
  const logsByPlayer = new Map<string, import("./types.js").PlayerGameLog[]>();
  const playerMeta = new Map<string, { defendingTeamId?: string; position?: string }>();
  for (const [id, row] of Object.entries(cache)) {
    if (row?.logs?.length) logsByPlayer.set(id, row.logs);
  }
  const seen = new Set<string>();
  for (const leg of picks) {
    if (seen.has(leg.playerId)) continue;
    seen.add(leg.playerId);
    if (!logsByPlayer.has(leg.playerId)) {
      logsByPlayer.set(leg.playerId, cache[leg.playerId]?.logs ?? []);
    }
    const game = slate.find((g) => g.id === leg.gameId);
    const home = game?.homeTeam === leg.team;
    playerMeta.set(leg.playerId, {
      defendingTeamId: home ? game?.awayTeamId : game?.homeTeamId,
      position: cache[leg.playerId]?.position,
    });
  }
  return { logsByPlayer, playerMeta };
}

function loadPublishedPicks(date: string): PickLeg[] | null {
  try {
    return JSON.parse(fromDataBranch(`public/data/${date}/picks.json`)) as PickLeg[];
  } catch {
    return null;
  }
}

function loadSlate(date: string): SlateGame[] {
  try {
    return JSON.parse(fromDataBranch(`public/data/${date}/slate.json`)) as SlateGame[];
  } catch {
    return [];
  }
}

function teamHasSignificantAbsence(
  team: string,
  gameId: string,
  injuries: InjuryEntry[]
): boolean {
  return injuries.some(
    (i) =>
      i.teamName === team &&
      (!i.gameId || i.gameId === gameId) &&
      (i.status === "Out" || i.status === "Doubtful" || i.status === "Questionable")
  );
}

export const MINUTES_SIGN_BUG_CAUSE =
  "15-man roster + wrong gameId on team outs + proportional 240 scaling shrank absence beneficiaries below their gain.";

export function runAngleFirstAudit(cache: GameLogCacheFile): AngleAuditResult {
  const { picks: modelPicks, slate } = runOfflineSlate(SLATE, cache);
  const publishedPicks = loadPublishedPicks(SLATE) ?? modelPicks;
  const picks = publishedPicks;
  let injuries: InjuryEntry[] = [];
  try {
    injuries = JSON.parse(fromDataBranch(`public/data/${SLATE}/injuries.json`)) as InjuryEntry[];
  } catch {
    injuries = [];
  }
  let defense: DefenseRatingsBundle | undefined;
  try {
    defense = JSON.parse(fromDataBranch("public/data/defense-ratings.json")) as DefenseRatingsBundle;
  } catch {
    defense = undefined;
  }

  const { logsByPlayer, playerMeta } = playersMetaFromOffline(picks, slate, cache);
  const minutesForecasts = buildMinutesForecastsForPicks(picks, injuries, logsByPlayer, {
    cache,
    slate,
  });
  const ctx = buildAngleFirstContext({
    picks,
    injuries,
    logsByPlayer,
    defense,
    playerMeta,
    minutesForecasts,
  });

  const byMarket: AngleAuditResult["coverage"]["byMarket"] = {};
  const byKind: Record<LegAngleKind, number> = { ABSENCE: 0, ROLE: 0, MATCHUP: 0 };
  let hasAngle = 0;
  let peckingBlocked = 0;
  let priceOnlyAdmin = 0;
  const priced = picks.filter((p) => p.bestPrice != null && p.bestPrice > 1);

  const rootCauses: string[] = [];

  for (const leg of priced) {
    const m = leg.market;
    byMarket[m] = byMarket[m] ?? { priced: 0, angled: 0, pecking: 0, priceOnly: 0 };
    byMarket[m].priced += 1;
    const cls = classifyLegAngleFirst(leg, ctx);
    if (cls.angles.length) {
      hasAngle += 1;
      byMarket[m].angled += 1;
      for (const a of cls.angles) byKind[a.kind] += 1;
    } else if (leg.reasons.some((r) => isInjuryReasonUnchecked(r.text))) {
      rootCauses.push(
        `${leg.id}: injury copy present but no ABSENCE angle (stat mapping or combine failed)`
      );
    }
    if (cls.peckingBlocked) {
      peckingBlocked += 1;
      byMarket[m].pecking += 1;
    }
    if (cls.priceOnly) {
      priceOnlyAdmin += 1;
      byMarket[m].priceOnly += 1;
    }
  }

  if (!matchupCountsAsAngle()) {
    rootCauses.push("MATCHUP: MATCHUP_COUNTS_AS_ANGLE=false — rank copy is supportive only");
  } else if (defense?.defense?.length) {
    rootCauses.push(
      `MATCHUP: defence bundle loaded (${defense.defense.length} rows); angles need rank ≤5 / ≥26`
    );
  } else {
    rootCauses.push("MATCHUP: defense-ratings.json missing");
  }

  setAngleFirstContext(ctx);
  const { bets, notBuilt } = buildMultis(
    picks,
    slate.length,
    300,
    0.08,
    [],
    logsByPlayer,
    slate,
    ctx
  );
  setAngleFirstContext(undefined);

  const absenceTeams = new Set<string>();
  let absenceTeamLegs = 0;
  let absenceTeamLegsWithAngle = 0;
  for (const leg of priced) {
    if (!teamHasSignificantAbsence(leg.team, leg.gameId, injuries)) continue;
    absenceTeamLegs += 1;
    absenceTeams.add(`${leg.team}|${leg.gameId}`);
    if (classifyLegAngleFirst(leg, ctx).angles.some((a) => a.kind === "ABSENCE")) {
      absenceTeamLegsWithAngle += 1;
    }
  }
  const absenceShare =
    absenceTeamLegs > 0 ? absenceTeamLegsWithAngle / absenceTeamLegs : 0;

  let highEv = 0;
  let highEvPriceOnly = 0;
  for (const leg of priced) {
    const ev =
      leg.bestPrice != null && leg.bestPrice > 1
        ? leg.probability * leg.bestPrice - 1
        : 0;
    if (ev >= 0.08) {
      highEv += 1;
      if (classifyLegAngleFirst(leg, ctx).priceOnly) highEvPriceOnly += 1;
    }
  }
  const priceOnlyShareHighEv = highEv > 0 ? highEvPriceOnly / highEv : 0;

  const builtTypes = bets.map((b) => b.type);
  const allTypes = [
    "mainPlay",
    "doubleUp",
    "booster",
    "boostSgm",
    "crossGameSgm",
    "q1Multi",
    "longshot",
  ] as const;
  const allTypesBuildOrExplained = allTypes.every((t) => {
    if (builtTypes.includes(t)) return true;
    const nb = notBuilt.find((n) => n.type === t);
    return Boolean(nb?.reason?.trim());
  });

  const danielsPecking = spotPeckingBlocked(picks, ctx, "Dyson Daniels", "reb", 10);
  const spotCheckDetails = {
    derik_queen_reb_zion: spotForecastCheck(
      picks,
      ctx,
      minutesForecasts,
      "Derik Queen",
      "reb",
      "Zion",
      "ABSENCE",
      undefined,
      "up"
    ),
    det_orl_bigs_duren: spotForecastCheck(
      picks,
      ctx,
      minutesForecasts,
      undefined,
      "reb",
      "Duren",
      "ABSENCE",
      /Duren|DET|ORL|Magic|Pistons/i,
      "up"
    ),
    lac_guards_beal: spotForecastCheck(
      picks,
      ctx,
      minutesForecasts,
      undefined,
      "ast",
      "Beal",
      "ABSENCE",
      /Beal|Clippers|LAC/i,
      "up"
    ),
    nyk_hart_wings: spotForecastCheck(
      picks,
      ctx,
      minutesForecasts,
      undefined,
      "pts",
      "Hart",
      "ABSENCE",
      /Hart|Knicks|NYK/i,
      "up"
    ),
    grimes_ast_reaves_return: spotForecastCheck(
      picks,
      ctx,
      minutesForecasts,
      "Quentin Grimes",
      "ast",
      "Reaves",
      "ROLE",
      /Grimes|76ers|Philly/i,
      "down"
    ),
    nurkic_return_hub: spotNurkicNotInFeed(picks),
    coward_reb_edey_boozer: spotCowardRebPool(picks, ctx, minutesForecasts),
    daniels_reb_no_spurious: spotDanielsNoAngle(picks, ctx, minutesForecasts),
  };

  const spotChecks = {
    daniels_reb_pecking: danielsPecking === true,
    grimes_ast_no_role_angle:
      !picks
        .filter((p) => p.playerName === "Quentin Grimes" && p.market === "ast")
        .some((l) =>
          classifyLegAngleFirst(l, ctx).angles.some((a) => a.kind === "ROLE")
        ),
    star_out_beneficiary_absence: spotCheckDetails.derik_queen_reb_zion.pass,
  };

  const adminUnpriced = anglesWithoutPrices(picks, minutesForecasts, (leg) =>
    classifyLegAngleFirst(leg, ctx)
  );

  const acceptancePass =
    allTypesBuildOrExplained &&
    absenceShare >= 0.25 &&
    priceOnlyShareHighEv <= 0.5 &&
    spotChecks.star_out_beneficiary_absence;

  const settled: AngleAuditResult["settled"] = {};
  const evidenceBySlate: AngleAuditResult["evidence"]["bySlate"] = {};
  let valueOnlyCombined: AngleAuditResult["valueOnlyEvidence"] = {
    ABSENCE: { legs: 0, hits: 0, hitRate: 0, avgModelP: 0, roi: 0 },
    ROLE: { legs: 0, hits: 0, hitRate: 0, avgModelP: 0, roi: 0 },
    MATCHUP_ONLY: { legs: 0, hits: 0, hitRate: 0, avgModelP: 0, roi: 0 },
    PRICE_ONLY: { legs: 0, hits: 0, hitRate: 0, avgModelP: 0, roi: 0 },
  };
  const pitBySlate: AngleAuditResult["pitBySlate"] = {};
  const evidencePitByMarket: AngleAuditResult["evidencePitByMarket"] = [];
  const minutesMaeAcc: Record<string, { n: number; sum: number }> = {
    normal: { n: 0, sum: 0 },
    absence_beneficiary: { n: 0, sum: 0 },
    return_ramp: { n: 0, sum: 0 },
  };
  let evidencePitCombined: AngleAuditResult["evidencePit"] = {
    ABSENCE: { legs: 0, hits: 0, hitRate: 0, avgModelP: 0, roi: 0, clvSamples: 0, clvAvg: 0 },
    ROLE: { legs: 0, hits: 0, hitRate: 0, avgModelP: 0, roi: 0, clvSamples: 0, clvAvg: 0 },
    MATCHUP_ONLY: {
      legs: 0,
      hits: 0,
      hitRate: 0,
      avgModelP: 0,
      roi: 0,
      clvSamples: 0,
      clvAvg: 0,
    },
    PRICE_ONLY: {
      legs: 0,
      hits: 0,
      hitRate: 0,
      avgModelP: 0,
      roi: 0,
      clvSamples: 0,
      clvAvg: 0,
    },
  };
  let valueOnlyPit: AngleAuditResult["valueOnlyPit"] = {
    ABSENCE: { legs: 0, hits: 0, hitRate: 0, avgModelP: 0, roi: 0 },
    ROLE: { legs: 0, hits: 0, hitRate: 0, avgModelP: 0, roi: 0 },
    MATCHUP_ONLY: { legs: 0, hits: 0, hitRate: 0, avgModelP: 0, roi: 0 },
    PRICE_ONLY: { legs: 0, hits: 0, hitRate: 0, avgModelP: 0, roi: 0 },
  };
  let evidenceCombined: ReturnType<typeof summarizeEvidenceTable>["combined"] = {
    ABSENCE: { legs: 0, hits: 0, hitRate: 0, avgModelP: 0, roi: 0, clvSamples: 0, clvAvg: 0 },
    ROLE: { legs: 0, hits: 0, hitRate: 0, avgModelP: 0, roi: 0, clvSamples: 0, clvAvg: 0 },
    MATCHUP_ONLY: {
      legs: 0,
      hits: 0,
      hitRate: 0,
      avgModelP: 0,
      roi: 0,
      clvSamples: 0,
      clvAvg: 0,
    },
    PRICE_ONLY: {
      legs: 0,
      hits: 0,
      hitRate: 0,
      avgModelP: 0,
      roi: 0,
      clvSamples: 0,
      clvAvg: 0,
    },
  };
  const allHistory = historyLegsFromData();
  const logsFromCache = new Map<string, import("./types.js").PlayerGameLog[]>();
  for (const [id, row] of Object.entries(cache)) {
    if (row?.logs?.length) logsFromCache.set(id, row.logs);
  }
  for (const date of SETTLED) {
    try {
      const daySlate = loadSlate(date);
      const dayPicks = loadPublishedPicks(date) ?? runOfflineSlate(date, cache).picks;
      let dayInjuries: InjuryEntry[] = [];
      try {
        dayInjuries = JSON.parse(
          fromDataBranch(`public/data/${date}/injuries.json`)
        ) as InjuryEntry[];
      } catch {
        dayInjuries = [];
      }
      const pitLogs = buildPitLogsMap(logsFromCache, date);
      const pitCheck = assertPointInTimeInputs({
        slateDate: date,
        slate: daySlate,
        logsByPlayer: pitLogs,
        injuries: dayInjuries,
        picks: dayPicks,
      });
      pitBySlate[date] = pitCheck;
      const dayForecasts = buildMinutesForecastsForPicks(
        dayPicks,
        dayInjuries,
        pitLogs,
        { cache, slate: daySlate }
      );
      const actualMinutes = new Map<string, number>();
      for (const p of dayPicks) {
        const log = (logsFromCache.get(p.playerId) ?? []).find((g) => g.date.startsWith(date));
        if (log) actualMinutes.set(p.playerId, log.minutes);
      }
      const mae = minutesMaeBySituation(dayForecasts, actualMinutes);
      for (const [sit, row] of Object.entries(mae)) {
        const acc = minutesMaeAcc[sit];
        if (!acc || row.n === 0) continue;
        acc.n += row.n;
        acc.sum += row.mae * row.n;
      }
      const rows = settledAngleRows({
        date,
        historyLegs: allHistory,
        picks: dayPicks,
        logsByPlayer: pitLogs,
        injuries: dayInjuries,
        playerMeta: playersMetaFromOffline(dayPicks, daySlate, cache).playerMeta,
      });
      const ev = summarizeEvidenceTable(rows);
      const vo = summarizeValueOnlyEvidence(dayPicks, rows);
      for (const row of ev.byMarket) evidencePitByMarket.push(row);
      for (const b of Object.keys(evidencePitCombined) as EvidenceBucket[]) {
        evidencePitCombined[b].legs += ev.combined[b].legs;
        evidencePitCombined[b].hits += ev.combined[b].hits;
        evidencePitCombined[b].roi += ev.combined[b].roi;
        evidencePitCombined[b].avgModelP += ev.combined[b].avgModelP * ev.combined[b].legs;
        evidencePitCombined[b].clvSamples += ev.combined[b].clvSamples;
        evidencePitCombined[b].clvAvg += ev.combined[b].clvAvg * ev.combined[b].clvSamples;
      }
      for (const b of Object.keys(valueOnlyPit) as EvidenceBucket[]) {
        valueOnlyPit[b].legs += vo[b].legs;
        valueOnlyPit[b].hits += vo[b].hits;
        valueOnlyPit[b].roi += vo[b].roi;
        valueOnlyPit[b].avgModelP += vo[b].avgModelP * vo[b].legs;
      }
      for (const b of Object.keys(valueOnlyCombined) as EvidenceBucket[]) {
        valueOnlyCombined[b].legs += vo[b].legs;
        valueOnlyCombined[b].hits += vo[b].hits;
        valueOnlyCombined[b].roi += vo[b].roi;
        valueOnlyCombined[b].avgModelP += vo[b].avgModelP * vo[b].legs;
      }
      evidenceBySlate[date] = ev.combined;
      for (const b of Object.keys(evidenceCombined) as EvidenceBucket[]) {
        evidenceCombined[b].legs += ev.combined[b].legs;
        evidenceCombined[b].hits += ev.combined[b].hits;
        evidenceCombined[b].roi += ev.combined[b].roi;
        evidenceCombined[b].avgModelP += ev.combined[b].avgModelP * ev.combined[b].legs;
      }
      const matched = rows.filter((r) => r.matchedPick).length;
      settled[date] = {
        ...summarizeSettledRows(rows),
        sampleNote:
          matched < rows.length * 0.2
            ? `low pick match ${matched}/${rows.length} (history id vs slate picks)`
            : `${matched}/${rows.length} history legs matched picks`,
      };
    } catch (e) {
      settled[date] = {
        angle: { n: 0, hits: 0, roi: 0 },
        priceOnly: { n: 0, hits: 0, roi: 0 },
        byMarket: {},
        sampleNote: String(e).slice(0, 80),
      };
    }
  }
  for (const b of Object.keys(evidenceCombined) as EvidenceBucket[]) {
    const c = evidenceCombined[b];
    c.hitRate = c.legs ? c.hits / c.legs : 0;
    c.avgModelP = c.legs ? c.avgModelP / c.legs : 0;
  }
  for (const b of Object.keys(valueOnlyCombined) as EvidenceBucket[]) {
    const c = valueOnlyCombined[b];
    c.hitRate = c.legs ? c.hits / c.legs : 0;
    c.avgModelP = c.legs ? c.avgModelP / c.legs : 0;
  }
  const minutesMae: AngleAuditResult["minutesMae"] = {};
  for (const [sit, acc] of Object.entries(minutesMaeAcc)) {
    minutesMae[sit] = { n: acc.n, mae: acc.n ? acc.sum / acc.n : 0 };
  }
  for (const b of Object.keys(evidencePitCombined) as EvidenceBucket[]) {
    const c = evidencePitCombined[b];
    c.hitRate = c.legs ? c.hits / c.legs : 0;
    c.avgModelP = c.legs ? c.avgModelP / c.legs : 0;
    c.clvAvg = c.clvSamples ? c.clvAvg / c.clvSamples : 0;
  }
  for (const b of Object.keys(valueOnlyPit) as EvidenceBucket[]) {
    const c = valueOnlyPit[b];
    c.hitRate = c.legs ? c.hits / c.legs : 0;
    c.avgModelP = c.legs ? c.avgModelP / c.legs : 0;
  }

  return {
    slateDate: SLATE,
    flagOff: !angleFirstOfficialEnabled(),
    coverage: {
      pricedLegs: priced.length,
      hasAngle,
      byKind,
      peckingBlocked,
      priceOnlyAdmin,
      byMarket,
    },
    multis: {
      built: builtTypes,
      notBuilt: notBuilt.map((n) => ({ type: n.type, reason: n.reason })),
    },
    acceptance: {
      allTypesBuildOrExplained,
      absenceShareOnInjuryTeams: absenceShare,
      priceOnlyShareHighEv,
      spotChecks,
      pass: acceptancePass,
    },
    settled,
    evidence: {
      note: "CLV not on history legs; ROI 1u at best price.",
      combined: evidenceCombined,
      bySlate: evidenceBySlate,
    },
    spotCheckDetails,
    valueOnlyEvidence: valueOnlyCombined,
    minutesMae,
    anglesWithoutPrices: adminUnpriced.slice(0, 25),
    rootCauses,
    minutesSignCause: MINUTES_SIGN_BUG_CAUSE,
    pitBySlate,
    evidencePit: evidencePitCombined,
    valueOnlyPit,
    evidencePitByMarket,
  };
}

function isInjuryReasonUnchecked(text: string): boolean {
  return /out\s*→|only big|without .+ →/i.test(text);
}

function spotPeckingBlocked(
  picks: PickLeg[],
  ctx: ReturnType<typeof buildAngleFirstContext>,
  name: string,
  market: string,
  line: number
): boolean | null {
  const leg = picks.find(
    (p) => p.playerName === name && p.market === market && p.line === line
  );
  if (!leg) return null;
  return peckingVerdictForLeg(leg, ctx).blocked;
}

function spotForecastCheck(
  picks: PickLeg[],
  ctx: ReturnType<typeof buildAngleFirstContext>,
  forecasts: ReturnType<typeof buildMinutesForecastsForPicks>,
  playerName: string | RegExp | undefined,
  market: string,
  absentHint: string,
  wantKind: "ABSENCE" | "ROLE",
  teamFilter?: RegExp,
  wantDelta?: "up" | "down"
): AngleAuditResult["spotCheckDetails"][string] {
  const pool = picks.filter((p) => {
    if (p.market !== market) return false;
    if (playerName instanceof RegExp) {
      if (!playerName.test(p.playerName)) return false;
    } else if (playerName && p.playerName !== playerName) return false;
    if (teamFilter && !teamFilter.test(`${p.team} ${p.opponent} ${p.playerName}`)) {
      return false;
    }
    return true;
  });
  if (!pool.length) {
    return {
      pass: false,
      detected: false,
      why: `no ${market} leg for ${String(playerName ?? absentHint)}`,
    };
  }
  const leg = pool.find((p) => p.bestPrice != null && p.bestPrice > 1) ?? pool[0]!;
  const fc = forecasts.get(leg.playerId);
  const cls = classifyLegAngleFirst(leg, ctx);
  const kindHit = cls.angles.some((a) => a.kind === wantKind);
  const delta = fc?.delta ?? 0;
  const deltaOk =
    wantDelta === "up"
      ? delta > 0.3
      : wantDelta === "down"
        ? delta < -0.3
        : true;
  const hit = kindHit && deltaOk;
  const angleText = cls.angles[0]?.text;
  return {
    pass: hit,
    detected: hit,
    baselineMin: fc?.baselineMinutes,
    forecastMin: fc?.forecastMinutes,
    angleText,
    why: hit
      ? `${leg.playerName}: ${fc?.baselineMinutes?.toFixed(0) ?? "?"}→${fc?.forecastMinutes?.toFixed(0) ?? "?"} min (Δ${delta >= 0 ? "+" : ""}${delta.toFixed(1)}) · ${angleText?.slice(0, 70)}`
      : `want ${wantKind}${wantDelta ? ` Δ${wantDelta}` : ""}; got Δ=${delta.toFixed(1)}, angles=${cls.angles.map((a) => a.kind).join(",") || "none"}`,
  };
}

function spotNurkicNotInFeed(picks: PickLeg[]): AngleAuditResult["spotCheckDetails"][string] {
  const legs = picks.filter((p) => /Nurkic|Nurkić/i.test(p.playerName));
  if (!legs.length) {
    return { pass: true, detected: false, why: "not in feed (no Nurkic legs)" };
  }
  return {
    pass: false,
    detected: true,
    why: `${legs.length} Nurkic leg(s) on slate`,
  };
}

function spotCowardRebPool(
  picks: PickLeg[],
  ctx: ReturnType<typeof buildAngleFirstContext>,
  forecasts: ReturnType<typeof buildMinutesForecastsForPicks>
): AngleAuditResult["spotCheckDetails"][string] {
  const leg = picks.find(
    (p) => p.playerName === "Cedric Coward" && p.market === "reb" && (p.line === 7 || p.line === 10)
  );
  if (!leg) {
    return { pass: false, detected: false, why: "no Coward reb leg" };
  }
  const fc = forecasts.get(leg.playerId);
  const cls = classifyLegAngleFirst(leg, ctx);
  const poolAngle = cls.angles.some(
    (a) => /Edey|Boozer|redistribute/i.test(a.text) || /redistribute/i.test(a.text)
  );
  const p = leg.probability ?? 0;
  const pOk = p >= 0.31 && p <= 0.55;
  const deltaOk = (fc?.delta ?? 0) > 0.3;
  const hit = poolAngle && deltaOk && pOk;
  return {
    pass: hit,
    detected: hit,
    baselineMin: fc?.baselineMinutes,
    forecastMin: fc?.forecastMinutes,
    angleText: cls.angles[0]?.text,
    why: hit
      ? `p=${p.toFixed(2)} model vs market; ${fc?.baselineMinutes?.toFixed(0)}→${fc?.forecastMinutes?.toFixed(0)} min · ${cls.angles[0]?.text?.slice(0, 60)}`
      : `pool angle=${poolAngle} Δ=${fc?.delta?.toFixed(1)} p=${p.toFixed(2)}`,
  };
}

function spotDanielsNoAngle(
  picks: PickLeg[],
  ctx: ReturnType<typeof buildAngleFirstContext>,
  forecasts: ReturnType<typeof buildMinutesForecastsForPicks>
): AngleAuditResult["spotCheckDetails"][string] {
  const leg = picks.find(
    (p) => p.playerName === "Dyson Daniels" && p.market === "reb" && p.line === 10
  );
  if (!leg) {
    return { pass: true, detected: false, why: "no Daniels 10+ reb leg on slate" };
  }
  const fc = forecasts.get(leg.playerId);
  const cls = classifyLegAngleFirst(leg, ctx);
  const spurious = cls.angles.some((a) => a.kind === "ABSENCE");
  const ok = !spurious && Math.abs(fc?.delta ?? 0) < 4;
  return {
    pass: ok,
    detected: !ok,
    baselineMin: fc?.baselineMinutes,
    forecastMin: fc?.forecastMinutes,
    angleText: cls.angles[0]?.text,
    why: ok
      ? `Δ=${fc?.delta?.toFixed(1) ?? "0"} min, no spurious ABSENCE`
      : `unexpected angle: ${cls.angles.map((a) => a.kind).join(",")}`,
  };
}

export function formatAuditMarkdown(r: AngleAuditResult): string {
  const lines: string[] = [
    "# Angle-first selection audit",
    "",
    `Slate **${r.slateDate}** · ANGLE_FIRST_OFFICIAL=false for tonight publish`,
    "",
    "## Minutes sign bug (fixed)",
    "",
    r.minutesSignCause,
    "",
    "## Coverage (priced legs)",
    "",
    `| Metric | Count |`,
    `| --- | --- |`,
    `| Priced legs | ${r.coverage.pricedLegs} |`,
    `| ≥1 angle | ${r.coverage.hasAngle} (${pct(r.coverage.hasAngle, r.coverage.pricedLegs)}) |`,
    `| ABSENCE / ROLE / MATCHUP | ${r.coverage.byKind.ABSENCE} / ${r.coverage.byKind.ROLE} / ${r.coverage.byKind.MATCHUP} |`,
    `| Pecking blocked (admin) | ${r.coverage.peckingBlocked} |`,
    `| Price-only (admin) | ${r.coverage.priceOnlyAdmin} |`,
    "",
    "### By market",
    "",
    "| Market | Priced | Angled | Pecking | Price-only |",
    "| --- | --- | --- | --- | --- |",
  ];
  for (const [m, row] of Object.entries(r.coverage.byMarket).sort()) {
    lines.push(`| ${m} | ${row.priced} | ${row.angled} | ${row.pecking} | ${row.priceOnly} |`);
  }
  lines.push("", "## Spot checks (30 Nov)", "");
  for (const [k, v] of Object.entries(r.spotCheckDetails)) {
    const mins =
      v.baselineMin != null && v.forecastMin != null
        ? ` [${v.baselineMin.toFixed(0)}→${v.forecastMin.toFixed(0)} min]`
        : "";
    lines.push(
      `- **${k}**: ${v.pass ? "PASS" : "FAIL"}${mins} — ${v.why}${v.angleText ? ` · ${v.angleText.slice(0, 50)}` : ""}`
    );
  }
  if (r.anglesWithoutPrices.length) {
    lines.push("", "### Angles without prices (admin sample)", "");
    for (const row of r.anglesWithoutPrices.slice(0, 12)) {
      lines.push(`- ${row.playerName} ${row.market}: ${row.angleText.slice(0, 60)}`);
    }
  }
  lines.push("", "## Root causes", "");
  for (const rc of r.rootCauses.slice(0, 15)) lines.push(`- ${rc}`);
  lines.push("", "## Evidence table — leaked (invalid)", "");
  lines.push(
    "Pre-PIT tables used full game-log cache including same-night results; do not use for decisions."
  );
  lines.push(r.evidence.note);
  lines.push(
    "",
    "| Bucket | Legs | Hit% | Avg model p | ROI (1u) |",
    "| --- | --- | --- | --- | --- |"
  );
  for (const bucket of ["ABSENCE", "ROLE", "MATCHUP_ONLY", "PRICE_ONLY"] as const) {
    const row = r.evidence.combined[bucket];
    const sample = row.legs < 25 ? " (small n)" : "";
    lines.push(
      `| ${bucket}${sample} | ${row.legs} | ${pct100(row.hitRate)} | ${(row.avgModelP * 100).toFixed(1)}% | ${row.roi.toFixed(2)}u |`
    );
  }
  const beatsPrice = (["ABSENCE", "ROLE", "MATCHUP_ONLY"] as const).filter(
    (b) =>
      r.evidence.combined[b].legs >= 25 &&
      r.evidence.combined[b].roi > r.evidence.combined.PRICE_ONLY.roi
  );
  lines.push(
    "",
    beatsPrice.length
      ? `Buckets beating price-only ROI (n≥25): ${beatsPrice.join(", ")}`
      : "No angle bucket beats price-only ROI at n≥25 (or sample too small)."
  );
  lines.push("", "## Point-in-time evidence (settled 25/26/28)", "");
  for (const [d, pit] of Object.entries(r.pitBySlate)) {
    lines.push(`- **${d}** PIT: ${pit.ok ? "PASS" : "FAIL"}${pit.violations.length ? ` — ${pit.violations.slice(0, 2).join("; ")}` : ""}`);
  }
  lines.push(
    "",
    "| Bucket | Legs | Hit% | Avg model p | ROI (1u) | CLV |",
    "| --- | --- | --- | --- | --- | --- |"
  );
  for (const bucket of ["ABSENCE", "ROLE", "MATCHUP_ONLY", "PRICE_ONLY"] as const) {
    const row = r.evidencePit[bucket];
    lines.push(
      `| ${bucket} | ${row.legs} | ${pct100(row.hitRate)} | ${(row.avgModelP * 100).toFixed(1)}% | ${row.roi.toFixed(2)}u | ${row.clvSamples ? row.clvAvg.toFixed(3) : "—"} |`
    );
  }
  if (r.evidencePitByMarket.length) {
    lines.push("", "### PIT by bucket × market (sample)", "");
    lines.push("| Bucket | Market | Legs | Hit% | ROI |", "| --- | --- | --- | --- | --- |");
    for (const row of r.evidencePitByMarket.slice(0, 24).sort((a, b) => b.legs - a.legs)) {
      lines.push(
        `| ${row.bucket} | ${row.market} | ${row.legs} | ${pct100(row.hitRate)} | ${row.roi.toFixed(2)}u |`
      );
    }
  }
  lines.push("", "## Value legs only — PIT (EV≥8%, settled combined)", "");
  lines.push(
    "| Bucket | Legs | Hit% | Avg model p | ROI |",
    "| --- | --- | --- | --- | --- |"
  );
  for (const bucket of ["ABSENCE", "ROLE", "MATCHUP_ONLY", "PRICE_ONLY"] as const) {
    const row = r.valueOnlyPit[bucket];
    lines.push(
      `| ${bucket} | ${row.legs} | ${pct100(row.hitRate)} | ${(row.avgModelP * 100).toFixed(1)}% | ${row.roi.toFixed(2)}u |`
    );
  }
  lines.push("", "## Value legs only — leaked (invalid)", "");
  lines.push(
    "| Bucket | Legs | Hit% | Avg model p | ROI |",
    "| --- | --- | --- | --- | --- |"
  );
  for (const bucket of ["ABSENCE", "ROLE", "MATCHUP_ONLY", "PRICE_ONLY"] as const) {
    const row = r.valueOnlyEvidence[bucket];
    lines.push(
      `| ${bucket} | ${row.legs} | ${pct100(row.hitRate)} | ${(row.avgModelP * 100).toFixed(1)}% | ${row.roi.toFixed(2)}u |`
    );
  }
  lines.push("", "## Minutes forecast MAE (settled slates)", "");
  for (const [sit, row] of Object.entries(r.minutesMae)) {
    lines.push(`- **${sit}**: n=${row.n} MAE=${row.mae.toFixed(1)} min`);
  }
  lines.push("", "## 30 Nov multis (angle gates evaluated; official flag off)", "");
  lines.push(`Built: ${r.multis.built.join(", ") || "none"}`);
  for (const nb of r.multis.notBuilt) {
    lines.push(`- **${nb.type}** not built: ${nb.reason.slice(0, 120)}`);
  }
  lines.push("", "## Acceptance (recommend flag ON only if pass)", "");
  const a = r.acceptance;
  lines.push(
    `| Check | Result |`,
    `| --- | --- |`,
    `| All types build or explained | ${a.allTypesBuildOrExplained ? "PASS" : "FAIL"} |`,
    `| ≥25% absence angles on injury teams | ${pct100(a.absenceShareOnInjuryTeams)} (${a.absenceShareOnInjuryTeams >= 0.25 ? "PASS" : "FAIL"}) |`,
    `| Price-only minority among EV≥8% | ${pct100(a.priceOnlyShareHighEv)} high-EV price-only (${a.priceOnlyShareHighEv <= 0.5 ? "PASS" : "FAIL"}) |`,
    `| Star-out beneficiary has ABSENCE | ${a.spotChecks.star_out_beneficiary_absence ? "PASS" : "FAIL"} |`,
    `| **Overall** | **${a.pass ? "PASS" : "FAIL"}** |`
  );
  lines.push(
    "",
    "## Recommendation",
    "",
    a.pass
      ? "**Recommend** Matthew consider `ANGLE_FIRST_OFFICIAL = true` after spot-checking tonight's card."
      : "**Do not** enable flag yet — fix detection/absence coverage and acceptance failures first."
  );
  lines.push("", "## Settled slates angle vs price-only", "");
  for (const [date, s] of Object.entries(r.settled)) {
    lines.push(
      `### ${date}`,
      `- ${s.sampleNote}`,
      `- Angle legs: ${s.angle.n}, hits ${s.angle.hits}, ROI ${s.angle.roi.toFixed(2)}u`,
      `- Price-only: ${s.priceOnly.n}, hits ${s.priceOnly.hits}, ROI ${s.priceOnly.roi.toFixed(2)}u`,
      ""
    );
  }
  return lines.join("\n");
}

function pct(n: number, d: number): string {
  if (!d) return "—";
  return `${((n / d) * 100).toFixed(1)}%`;
}

function pct100(n: number): string {
  return `${(n * 100).toFixed(1)}%`;
}
