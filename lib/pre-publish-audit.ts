import type { InjuryEntry, MultiBet, MultiNotBuilt, PickLeg, SlateGame } from "./types.js";
import { injuriesBranchLagVsOfficialReport } from "./injuries-freshness-audit.js";
import type { OddsCoverageJson } from "./odds-coverage.js";
import type { MetaJson } from "./types.js";
import type { PricedLegCounts } from "./odds-attach.js";
import {
  angleCoverageAlertLine,
  angleRotationGapCiLines,
  evaluateAngleRotationGap,
} from "./angle-coverage-alert.js";
import { slateOfficialPublishWindowOpen } from "./publish-slate-target.js";
import { oddsStaleVsPrepublishWindow } from "./publish-odds-freshness.js";
import { nextSydneyPublishIsoBeforeSlate } from "./index-schedule.js";
import { PLAYBOOK_TAG_PREFIX } from "./playbook/apply.js";
import {
  fairLadderViolations,
  modelHitRateGapViolations,
  probabilityLadderViolations,
} from "./model-probability-ladder.js";
import { publishedLegMeetsMinFair } from "./card-published-price-floor.js";
import { edgeFairPrice } from "./leg-edge-fair.js";
import { legPriceAtBookie } from "./single-bookie.js";
import { isQualifyingMainPlayAngleLeg } from "./main-play-angle-lift.js";
import { maxMainPlayAngleTeamsAtAnyBookie } from "./main-play-build-rank.js";
import { builderRungContextFromAngleFirst } from "./playbook/builder-rung-gates.js";
import { CARD_FEED_BOOKIES } from "./card-bookie.js";
import { legLastTenIncludesSuspect } from "./game-log-suspect.js";
import type { Market } from "./types.js";
import { findBeneficiaryReasonMismatches } from "./injury-split-beneficiaries.js";

export type AuditSeverity = "ok" | "warn" | "red";

export interface PrePublishAuditCheck {
  id: string;
  label: string;
  severity: AuditSeverity;
  detail: string;
}

export interface CoverageTableRow {
  market: string;
  legsBefore: number;
  legsAfter: number;
  pricedAfter: number;
}

export interface GenericSlateMetric {
  metric: string;
  current: number;
  medianLast5: number;
}

export interface PrePublishAuditReport {
  slateDate: string;
  generatedAt: string;
  checks: PrePublishAuditCheck[];
  coverageTable: CoverageTableRow[];
  genericVsLast5: GenericSlateMetric[];
  ciLines: string[];
}

export interface PrePublishAuditInput {
  now: Date;
  slateDate: string;
  slate: SlateGame[];
  picks: PickLeg[];
  picksBeforeIngest?: PickLeg[];
  multis: MultiBet[];
  notBuilt: MultiNotBuilt[];
  injuries: InjuryEntry[];
  meta: MetaJson;
  oddsCoverage?: OddsCoverageJson;
  pricedLegCounts?: PricedLegCounts;
  oddsPulledAt?: string;
  scoutLastPullAt?: string;
  publishTick?: boolean;
  officialPublished?: boolean;
  logsByPlayer?: Map<string, import("./types.js").PlayerGameLog[]>;
  last5Slates?: {
    slateDate: string;
    legCount: number;
    pricedLegs: number;
    angleLegs: number;
    mainPlayBuilt: boolean;
  }[];
}

export function playersWithDuplicateGameLogIds(
  logsByPlayer: Map<string, import("./types.js").PlayerGameLog[]>
): { players: number; extraRows: number } {
  let players = 0;
  let extraRows = 0;
  for (const logs of logsByPlayer.values()) {
    const seen = new Set<string>();
    let dup = false;
    for (const g of logs) {
      const id = g.gameId?.trim();
      if (!id) continue;
      if (seen.has(id)) {
        dup = true;
        extraRows += 1;
      }
      seen.add(id);
    }
    if (dup) players += 1;
  }
  return { players, extraRows };
}

export function buildCoverageTable(
  before: PickLeg[],
  after: PickLeg[]
): CoverageTableRow[] {
  const markets = new Set<string>([
    ...before.map((p) => p.market),
    ...after.map((p) => p.market),
  ]);
  const rows: CoverageTableRow[] = [];
  for (const market of [...markets].sort()) {
    const b = before.filter((p) => p.market === market);
    const a = after.filter((p) => p.market === market);
    const pricedAfter = a.filter(
      (p) =>
        (p.bestPrice != null && p.bestPrice > 1) ||
        Object.values(p.bookiePrices ?? {}).some((v) => v > 1)
    ).length;
    rows.push({
      market,
      legsBefore: b.length,
      legsAfter: a.length,
      pricedAfter,
    });
  }
  return rows;
}

export function genericMetricsVsLast5(
  current: PrePublishAuditInput,
  last5: PrePublishAuditInput["last5Slates"]
): GenericSlateMetric[] {
  const hist = last5 ?? [];
  const median = (vals: number[]) => {
    if (!vals.length) return 0;
    const s = [...vals].sort((a, b) => a - b);
    const mid = Math.floor(s.length / 2);
    return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
  };
  const angleLegs = current.picks.filter((p) =>
    (p.tags ?? []).some((t) => t.startsWith(PLAYBOOK_TAG_PREFIX))
  ).length;
  const priced = current.picks.filter(
    (p) =>
      (p.bestPrice != null && p.bestPrice > 1) ||
      Object.values(p.bookiePrices ?? {}).some((v) => v > 1)
  ).length;
  const mainBuilt = current.multis.some((m) => m.type === "mainPlay");
  return [
    {
      metric: "legCount",
      current: current.picks.length,
      medianLast5: median(hist.map((h) => h.legCount)),
    },
    {
      metric: "pricedLegs",
      current: priced,
      medianLast5: median(hist.map((h) => h.pricedLegs)),
    },
    {
      metric: "angleLegs",
      current: angleLegs,
      medianLast5: median(hist.map((h) => h.angleLegs)),
    },
    {
      metric: "mainPlayBuilt",
      current: mainBuilt ? 1 : 0,
      medianLast5: median(hist.map((h) => (h.mainPlayBuilt ? 1 : 0))),
    },
  ];
}

export function runPrePublishAudit(input: PrePublishAuditInput): PrePublishAuditReport {
  const checks: PrePublishAuditCheck[] = [];
  const { slateDate, slate, picks, multis, notBuilt, injuries, now } = input;

  checks.push({
    id: "slate",
    label: "Slate",
    severity: slate.length ? "ok" : "red",
    detail: `${slate.length} game(s) on ${slateDate}`,
  });

  const pricedTotal = Object.values(input.pricedLegCounts ?? {}).reduce(
    (n, r) => n + r.priced,
    0
  );
  checks.push({
    id: "odds_coverage",
    label: "Odds coverage",
    severity:
      pricedTotal === 0 && (input.oddsCoverage?.eventsProbed ?? 0) > 0
        ? "red"
        : input.oddsCoverage?.note
          ? "warn"
          : "ok",
    detail:
      input.oddsCoverage?.note ??
      `pricedLegCounts ${pricedTotal} · probed ${input.oddsCoverage?.eventsProbed ?? 0} events`,
  });

  const ladderViolations = probabilityLadderViolations(picks);
  checks.push({
    id: "pricing_ladder_monotonic",
    label: "Pricing ladder (P)",
    severity: ladderViolations.length ? "red" : "ok",
    detail: ladderViolations.length
      ? ladderViolations
          .slice(0, 3)
          .map(
            (v) =>
              `${v.playerName} ${v.market} ${v.lowerLine}+→${v.higherLine}+ (${(v.lowerP * 100).toFixed(0)}% > ${(v.higherP * 100).toFixed(0)}%)`
          )
          .join("; ")
      : "model P non-increasing on every player-market ladder",
  });

  const fairViolations = fairLadderViolations(picks);
  checks.push({
    id: "pricing_fair_ladder",
    label: "Fair ladder",
    severity: fairViolations.length ? "red" : "ok",
    detail: fairViolations.length
      ? fairViolations
          .slice(0, 3)
          .map(
            (v) =>
              `${v.playerName} ${v.market} fair $${v.lowerFair}@${v.lowerLine}+ > $${v.higherFair}@${v.higherLine}+`
          )
          .join("; ")
      : "fair non-decreasing on every player-market ladder",
  });

  const hitGapViolations = modelHitRateGapViolations(picks, input.logsByPlayer);
  checks.push({
    id: "pricing_hit_rate_gap",
    label: "Model vs L10 hit rate",
    severity: hitGapViolations.length ? "red" : "ok",
    detail: hitGapViolations.length
      ? hitGapViolations
          .slice(0, 3)
          .map(
            (v) =>
              `${v.playerName} ${v.market} ${v.line}+ ${(v.probability * 100).toFixed(0)}% vs L10 ${(v.hitRateLast10 * 100).toFixed(0)}% (+${v.gapPp}pp)`
          )
          .join("; ")
      : "no leg >25pp from last-10 hit rate (n≥8, unflagged)",
  });

  const playbookTagged = picks.filter((p) =>
    (p.tags ?? []).some((t) => t.startsWith(PLAYBOOK_TAG_PREFIX))
  ).length;
  checks.push({
    id: "angles",
    label: "Angles",
    severity:
      slate.length >= 3 && playbookTagged === 0 && pricedTotal > 0 ? "red" : "ok",
    detail: `${playbookTagged} playbook-tagged legs`,
  });

  if (input.logsByPlayer) {
    const cov = angleCoverageAlertLine({
      tipDate: slateDate,
      slate,
      picks,
      injuries,
      logsByPlayer: input.logsByPlayer,
    });
    if (cov) {
      checks.push({
        id: "angle_coverage",
        label: "Angle coverage",
        severity: "red",
        detail: cov.replace(/^::error::/, ""),
      });
    }
    const rotGap = evaluateAngleRotationGap({
      tipDate: slateDate,
      slate,
      picks,
      injuries,
      logsByPlayer: input.logsByPlayer,
    });
    if (rotGap) {
      checks.push({
        id: "angle_rotation_gap",
        label: "Rotation outs vs angle tags",
        severity: rotGap.severity === "error" ? "red" : "warn",
        detail: rotGap.detail,
      });
    }
    const logDupes = playersWithDuplicateGameLogIds(input.logsByPlayer);
    if (logDupes.players > 0) {
      checks.push({
        id: "game_log_dedupe",
        label: "Game log dedupe",
        severity: "red",
        detail: `${logDupes.players} player log(s) contain duplicate gameId (${logDupes.extraRows} extra row(s))`,
      });
    }

    const slateGameIds = new Set(slate.map((g) => g.id));
    const suspectWarnings: string[] = [];
    const seenLeg = new Set<string>();
    for (const leg of picks) {
      if (!slateGameIds.has(leg.gameId)) continue;
      const key = `${leg.playerId}|${leg.market}`;
      if (seenLeg.has(key)) continue;
      seenLeg.add(key);
      const logs = input.logsByPlayer.get(leg.playerId);
      if (!logs?.length) continue;
      const hit = legLastTenIncludesSuspect(logs, leg.market as Market);
      if (!hit) continue;
      suspectWarnings.push(
        `${leg.playerName} ${leg.market} L10 includes suspect ${hit.date} (${hit.stats.join(",")})`
      );
    }
    checks.push({
      id: "game_log_suspect",
      label: "Game log suspect",
      severity: suspectWarnings.length ? "warn" : "ok",
      detail: suspectWarnings.length
        ? suspectWarnings.slice(0, 5).join("; ")
        : "no slate leg L10 includes unresolved suspect game log stats",
    });
  }

  const cardLegIds = new Set<string>();
  for (const m of multis) for (const id of m.legs) cardLegIds.add(id);
  const picksById = new Map(picks.map((p) => [p.id, p]));
  const underFairCardLegs: string[] = [];
  for (const multi of multis) {
    const bookie = multi.buildBookie ?? multi.bestBookie;
    for (const id of multi.legs) {
      const leg = picksById.get(id);
      if (!leg) continue;
      const price = bookie ? legPriceAtBookie(leg, bookie) : leg.bestPrice;
      if (price == null || price <= 1) continue;
      const fair = edgeFairPrice(leg);
      if (!publishedLegMeetsMinFair(price, fair)) {
        underFairCardLegs.push(
          `${leg.playerName} ${leg.market} ${leg.line}+ $${(price ?? 0).toFixed(2)} < 90% fair $${fair.toFixed(2)} (${multi.type})`
        );
      }
    }
  }
  checks.push({
    id: "card_leg_price_vs_fair",
    label: "Card leg price vs fair",
    severity: input.publishTick && underFairCardLegs.length ? "red" : "ok",
    detail: underFairCardLegs.length
      ? underFairCardLegs.slice(0, 4).join("; ")
      : "every published card leg ≥ 90% of fair at build bookie",
  });

  const qBlocked = picks.filter(
    (p) => cardLegIds.has(p.id) && p.questionableUsageBlocked
  );
  checks.push({
    id: "injuries_qdeps",
    label: "Injuries Q-deps",
    severity: qBlocked.length ? "warn" : "ok",
    detail:
      qBlocked.length > 0
        ? `${qBlocked.length} card leg(s) flagged for questionable usage`
        : "no Q-usage blocks on card legs",
  });

  const main = multis.find((m) => m.type === "mainPlay");
  const mainMissing = notBuilt.find((n) => n.type === "mainPlay");
  checks.push({
    id: "cards_main_play",
    label: "Main Play",
    severity: main ? "ok" : input.publishTick ? "warn" : "ok",
    detail: main
      ? `${main.legs.length} legs @ ${main.buildBookie ?? main.bestBookie} $${(main.buildBookieTotal ?? main.bestBookieTotal ?? 0).toFixed(2)}`
      : mainMissing?.reason ?? "not built",
  });

  if (main) {
    const mainLegs = main.legs
      .map((id) => picksById.get(id))
      .filter((l): l is PickLeg => l != null);
    const angleOnCard = mainLegs.filter((l) => isQualifyingMainPlayAngleLeg(l)).length;
  const anglePoolCtx = builderRungContextFromAngleFirst({
      injuries: input.injuries,
      logsByPlayer: input.logsByPlayer,
    });
    const { bookie: altBookie, teams: altTeams } = maxMainPlayAngleTeamsAtAnyBookie(
      picks,
      CARD_FEED_BOOKIES,
      anglePoolCtx
    );
    if (angleOnCard === 0 && altTeams >= 3) {
      checks.push({
        id: "main_play_zero_angles",
        label: "Main Play angle-first",
        severity: "warn",
        detail: `Main Play has 0 angle legs but ${altTeams} teams with angle legs @ ${altBookie}`,
      });
    }
  }

  const windowOpen = slateOfficialPublishWindowOpen(slate, now);
  checks.push({
    id: "publish_window",
    label: "Publish window",
    severity: input.publishTick && !windowOpen ? "warn" : "ok",
    detail: windowOpen ? "open" : "closed",
  });

  if (input.publishTick && input.oddsPulledAt) {
    // Bound freshness to this slate's official eve publish — not the next
    // upcoming slot after a late publish_now / missed-publish run.
    const pubAt = new Date(nextSydneyPublishIsoBeforeSlate(slateDate));
    const stale = oddsStaleVsPrepublishWindow({
      oddsPulledAt: input.oddsPulledAt,
      publishAt: pubAt,
      now,
    });
    checks.push({
      id: "odds_freshness",
      label: "Scout / prepublish prices",
      severity: stale ? "red" : "ok",
      detail: `card odds ${input.oddsPulledAt}` +
        (input.scoutLastPullAt ? ` · scout ${input.scoutLastPullAt}` : ""),
    });
  }

  checks.push({
    id: "phone_publish",
    label: "Phone at publish",
    severity: input.officialPublished && input.publishTick ? "ok" : "ok",
    detail:
      "pipeline Web push notify (PIPELINE_EVENING_PRIMARY) sends official card when published",
  });

  if (injuries.length) {
    const lag = injuriesBranchLagVsOfficialReport({ entries: injuries });
    checks.push({
      id: "injuries_branch_vs_official",
      label: "Injuries branch vs NBA report",
      severity: lag.warn ? "warn" : "ok",
      detail: lag.detail,
    });
  }

  if (input.logsByPlayer?.size && injuries.length) {
    const mismatches = findBeneficiaryReasonMismatches({
      picks,
      injuries,
      logsByPlayer: input.logsByPlayer,
    });
    checks.push({
      id: "beneficiary_reason_mismatch",
      label: "Beneficiary reason parity",
      severity: mismatches.length ? "warn" : "ok",
      detail: mismatches.length
        ? mismatches
            .slice(0, 4)
            .map(
              (m) =>
                `${m.beneficiaryName} on Injuries (${m.injuryPlayerName}) but ${m.pricedLegIds.length} priced leg(s) lack injury reason`
            )
            .join("; ")
        : "Injuries-tab beneficiaries have matching injury reasons on priced legs",
    });
  }

  const coverageTable = buildCoverageTable(
    input.picksBeforeIngest ?? picks,
    picks
  );
  const genericVsLast5 = genericMetricsVsLast5(input, input.last5Slates);

  const ciLines: string[] = [];
  for (const c of checks) {
    if (c.severity === "red") {
      ciLines.push(`::error::${slateDate} pre-publish audit ${c.id}: ${c.detail}`);
    } else if (c.severity === "warn") {
      ciLines.push(`::warning::${slateDate} pre-publish audit ${c.id}: ${c.detail}`);
    }
  }
  if (input.logsByPlayer?.size) {
    const coverageLine = angleCoverageAlertLine({
      tipDate: slateDate,
      slate,
      picks,
      injuries,
      logsByPlayer: input.logsByPlayer,
    });
    if (coverageLine) ciLines.push(coverageLine);
    ciLines.push(
      ...angleRotationGapCiLines({
        tipDate: slateDate,
        slate,
        picks,
        injuries,
        logsByPlayer: input.logsByPlayer,
      })
    );
  }

  return {
    slateDate,
    generatedAt: now.toISOString(),
    checks,
    coverageTable,
    genericVsLast5,
    ciLines,
  };
}

export function prePublishAuditBlocksPublish(report: PrePublishAuditReport): boolean {
  return report.checks.some((c) => c.severity === "red");
}