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
import { settledAngleRows, summarizeSettledRows } from "./angle-history-mapper.js";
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

  if (defense?.defense?.length) {
    rootCauses.push(
      `MATCHUP: defence bundle loaded (${defense.defense.length} rows); angles also need rank ≤5 / ≥26 on reasons or defenseRankFor meta`
    );
  } else {
    rootCauses.push("MATCHUP: defense-ratings.json missing — matchup angles from ranks only");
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
  const spotChecks = {
    daniels_reb_pecking: danielsPecking === true,
    grimes_ast_no_role_angle:
      !picks
        .filter((p) => p.playerName === "Quentin Grimes" && p.market === "ast")
        .some((l) =>
          classifyLegAngleFirst(l, ctx).angles.some((a) => a.kind === "ROLE")
        ),
    star_out_beneficiary_absence: priced.some(
      (l) =>
        classifyLegAngleFirst(l, ctx).angles.some((a) => a.kind === "ABSENCE") &&
        l.reasons.some((r) => /out\s*→|questionable\s*→/i.test(r.text))
    ),
  };

  const acceptancePass =
    allTypesBuildOrExplained &&
    absenceShare >= 0.25 &&
    priceOnlyShareHighEv <= 0.5 &&
    spotChecks.star_out_beneficiary_absence;

  const settled: AngleAuditResult["settled"] = {};
  const allHistory = historyLegsFromData();
  for (const date of SETTLED) {
    try {
      const { picks: dayPicks } = runOfflineSlate(date, cache);
      const rows = settledAngleRows({
        date,
        historyLegs: allHistory,
        picks: dayPicks,
        logsByPlayer: new Map(),
      });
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

function hasAbsenceOnPlayer(
  picks: PickLeg[],
  ctx: ReturnType<typeof buildAngleFirstContext>,
  name: string,
  market: string
): boolean {
  return picks
    .filter((p) => p.playerName === name && p.market === market)
    .some((l) =>
      classifyLegAngleFirst(l, ctx).angles.some((a) => a.kind === "ABSENCE")
    );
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
  lines.push("", "## Root causes", "");
  for (const rc of r.rootCauses.slice(0, 15)) lines.push(`- ${rc}`);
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
