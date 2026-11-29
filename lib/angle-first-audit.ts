import type { GameLogCacheFile } from "./game-log-cache.js";
import type { InjuryEntry, MultiBet, MultiNotBuilt, PickLeg, SlateGame } from "./types.js";
import { runOfflineSlate, fromDataBranch, historyLegsFromData } from "./model-calibration-offline.js";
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
  type EvidenceBucket,
} from "./angle-history-mapper.js";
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
  spotCheckDetails: Record<string, { detected: boolean; why: string }>;
  rootCauses: string[];
};

function playerMetaFromPicks(picks: PickLeg[]): Map<string, { position?: string }> {
  return new Map(picks.map((p) => [p.playerId, { position: undefined }]));
}

function playersMetaFromOffline(
  picks: PickLeg[],
  slate: SlateGame[]
): {
  logsByPlayer: Map<string, import("./types.js").PlayerGameLog[]>;
  playerMeta: Map<string, { defendingTeamId?: string; position?: string }>;
} {
  let cache: GameLogCacheFile;
  try {
    cache = JSON.parse(fromDataBranch("public/data/game-log-cache.json")) as GameLogCacheFile;
  } catch {
    return { logsByPlayer: new Map(), playerMeta: playerMetaFromPicks(picks) };
  }
  const logsByPlayer = new Map<string, import("./types.js").PlayerGameLog[]>();
  const playerMeta = new Map<string, { defendingTeamId?: string; position?: string }>();
  const seen = new Set<string>();
  for (const leg of picks) {
    if (seen.has(leg.playerId)) continue;
    seen.add(leg.playerId);
    logsByPlayer.set(leg.playerId, cache[leg.playerId]?.logs ?? []);
    const game = slate.find((g) => g.id === leg.gameId);
    const home = game?.homeTeam === leg.team;
    playerMeta.set(leg.playerId, {
      defendingTeamId: home ? game?.awayTeamId : game?.homeTeamId,
      position: undefined,
    });
  }
  return { logsByPlayer, playerMeta };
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

export function runAngleFirstAudit(cache: GameLogCacheFile): AngleAuditResult {
  const { picks, slate } = runOfflineSlate(SLATE, cache);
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

  const { logsByPlayer, playerMeta } = playersMetaFromOffline(picks, slate);
  const ctx = buildAngleFirstContext({
    picks,
    injuries,
    logsByPlayer,
    defense,
    playerMeta,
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
    derik_queen_reb_zion: spotAbsenceDetail(
      picks,
      ctx,
      "Derik Queen",
      "reb",
      "Zion"
    ),
    det_orl_bigs_duren: spotAbsenceDetail(
      picks,
      ctx,
      undefined,
      "reb",
      "Duren",
      /Duren|DET|ORL|Magic|Pistons/i
    ),
    lac_guards_beal: spotAbsenceDetail(
      picks,
      ctx,
      undefined,
      "ast",
      "Beal",
      /Beal|Clippers|LAC/i
    ),
    nyk_hart_wings: spotAbsenceDetail(
      picks,
      ctx,
      undefined,
      "pts",
      "Hart",
      /Hart|Knicks|NYK/i
    ),
  };

  const spotChecks = {
    daniels_reb_pecking: danielsPecking === true,
    grimes_ast_no_role_angle:
      !picks
        .filter((p) => p.playerName === "Quentin Grimes" && p.market === "ast")
        .some((l) =>
          classifyLegAngleFirst(l, ctx).angles.some((a) => a.kind === "ROLE")
        ),
    star_out_beneficiary_absence: spotCheckDetails.derik_queen_reb_zion.detected,
  };

  const acceptancePass =
    allTypesBuildOrExplained &&
    absenceShare >= 0.25 &&
    priceOnlyShareHighEv <= 0.5 &&
    spotChecks.star_out_beneficiary_absence;

  const settled: AngleAuditResult["settled"] = {};
  const evidenceBySlate: AngleAuditResult["evidence"]["bySlate"] = {};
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
      const { picks: dayPicks } = runOfflineSlate(date, cache);
      const rows = settledAngleRows({
        date,
        historyLegs: allHistory,
        picks: dayPicks,
        logsByPlayer: logsFromCache,
      });
      const ev = summarizeEvidenceTable(rows);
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
    rootCauses,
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

function spotAbsenceDetail(
  picks: PickLeg[],
  ctx: ReturnType<typeof buildAngleFirstContext>,
  playerName: string | undefined,
  market: string,
  absentHint: string,
  teamFilter?: RegExp
): { detected: boolean; why: string } {
  const pool = picks.filter((p) => {
    if (p.market !== market) return false;
    if (playerName && p.playerName !== playerName) return false;
    if (teamFilter && !teamFilter.test(`${p.team} ${p.opponent} ${p.playerName}`)) {
      return false;
    }
    return p.bestPrice != null && p.bestPrice > 1;
  });
  if (!pool.length) {
    return { detected: false, why: `no priced ${market} leg for ${playerName ?? absentHint}` };
  }
  const leg = pool.find((p) => p.line >= 5) ?? pool[0]!;
  const cls = classifyLegAngleFirst(leg, ctx);
  const abs = cls.angles.filter((a) => a.kind === "ABSENCE");
  if (abs.length) {
    return {
      detected: true,
      why: `${leg.playerName} ${market} ${leg.line}: ${abs[0]!.evidence ?? abs[0]!.text.slice(0, 60)}`,
    };
  }
  const injNote = leg.reasons.find((r) => new RegExp(absentHint, "i").test(r.text));
  return {
    detected: false,
    why: injNote
      ? `reason present but no angle (${injNote.text.slice(0, 50)})`
      : `no ABSENCE angle; ${absentHint} uplift below threshold or baked in window`,
  };
}

export function formatAuditMarkdown(r: AngleAuditResult): string {
  const lines: string[] = [
    "# Angle-first selection audit",
    "",
    `Slate **${r.slateDate}** · ANGLE_FIRST_OFFICIAL=false for tonight publish`,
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
    lines.push(`- **${k}**: ${v.detected ? "YES" : "NO"} — ${v.why}`);
  }
  lines.push("", "## Root causes", "");
  for (const rc of r.rootCauses.slice(0, 15)) lines.push(`- ${rc}`);
  lines.push("", "## Evidence table (settled 25/26/28 combined)", "");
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
