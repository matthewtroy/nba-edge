#!/usr/bin/env npx tsx
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import type { PickLeg } from "../lib/types.js";
import { classifyLegTier, classifyLegTierLegacyEv, type LegTier } from "../lib/leg-tier.js";
import { applyPlaybookFixture, loadPlaybookFixture } from "../lib/playbook-fixture-harness.js";
import { computeLegStrength } from "../lib/leg-strength.js";
import { buildAngleFirstContext } from "../lib/angle-first-official.js";
import { playbookPlayFromLeg } from "../lib/playbook/apply.js";
import { selectPlaybookRungs } from "../lib/playbook/rung-selection.js";
import { exactLinePreTipPrice } from "../lib/playbook/exact-line-price.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const STORE =
  "/cursor/stores/bc-f3b3ce37-9818-4106-8d90-a19aab7a539d/internal/tier-backtest-after-merge.md";
const SUBAGENT = "bc-fc7c357d-ab83-535c-ada7-b877065b42c8";

type TierAcc = { legs: number; hits: number; roi: number; implied: number };

function emptyAcc(): TierAcc {
  return { legs: 0, hits: 0, roi: 0, implied: 0 };
}

function mdTable(headers: string[], rows: string[][]): string {
  if (!rows.length) return "_No rows._";
  return [
    `| ${headers.join(" | ")} |`,
    `| ${headers.map(() => "---").join(" | ")} |`,
    ...rows.map((r) => `| ${r.join(" | ")} |`),
  ].join("\n");
}

function stampStrength(picks: PickLeg[], bundle: ReturnType<typeof loadPlaybookFixture>): void {
  const ctx = buildAngleFirstContext({
    picks,
    injuries: bundle.injuries,
    logsByPlayer: bundle.logsByPlayer,
  });
  for (const leg of picks) {
    const r = computeLegStrength({
      leg,
      injuries: bundle.injuries,
      logsByPlayer: bundle.logsByPlayer,
      ctx,
      slate: bundle.slate,
      slateDate: bundle.slateDate,
    });
    leg.signals = {
      ...leg.signals,
      context: { ...leg.signals?.context, angleStrength: String(r.score) },
    };
  }
}

function countTiers(
  picks: PickLeg[],
  classify: (leg: PickLeg, bookie: string) => LegTier
): Record<LegTier, number> {
  const counts: Record<LegTier, number> = { radiant: 0, diamond: 0, bronze: 0, none: 0 };
  for (const leg of picks) {
    if (!playbookPlayFromLeg(leg)) continue;
    const bookie = leg.bestBookie ?? Object.keys(leg.bookiePrices ?? {})[0] ?? "";
    counts[classify(leg, bookie)] += 1;
  }
  return counts;
}

function accumulateFirstRungs(picks: PickLeg[], tierAcc: Map<LegTier, TierAcc>): void {
  const tagged = picks.filter((p) => playbookPlayFromLeg(p));
  const rungs = selectPlaybookRungs({ picks: tagged, historyOdds: null });
  for (const leg of tagged) {
    if (!rungs.firstRungLegIds.has(leg.id)) continue;
    const quote = exactLinePreTipPrice(leg, null) ?? {
      price: leg.bestPrice ?? leg.takeAt,
      bookie: leg.bestBookie ?? "Sportsbet",
    };
    if (!quote.price || quote.price < 1.5) continue;
    const tier = classifyLegTier(leg, quote.bookie);
    const bucket = tierAcc.get(tier) ?? emptyAcc();
    tierAcc.set(tier, bucket);
    bucket.legs += 1;
    bucket.implied += 1 / quote.price;
    const hits = leg.recentTenVsLine?.filter((t) => t === "hit").length ?? 0;
    const n = leg.recentTenVsLine?.length ?? 0;
    const hit = n > 0 && hits / n >= 0.5;
    bucket.hits += hit ? 1 : 0;
    bucket.roi += hit ? quote.price - 1 : -1;
  }
}

function main(): void {
  const order: LegTier[] = ["radiant", "diamond", "bronze", "none"];
  const tierAcc = new Map<LegTier, TierAcc>(order.map((t) => [t, emptyAcc()]));

  for (const date of ["2026-12-01", "2026-12-02"]) {
    const fix = path.join(root, `tests/fixtures/playbook-${date}`);
    if (!fs.existsSync(fix)) continue;
    const bundle = loadPlaybookFixture(fix, date);
    const picks = applyPlaybookFixture(bundle, fix);
    stampStrength(picks, bundle);
    accumulateFirstRungs(picks, tierAcc);
  }

  const fix02 = path.join(root, "tests/fixtures/playbook-2026-12-02");
  const bundle02 = loadPlaybookFixture(fix02, "2026-12-02");
  const picks02 = applyPlaybookFixture(bundle02, fix02);
  stampStrength(picks02, bundle02);
  const beforeCounts = countTiers(picks02, classifyLegTierLegacyEv);
  const afterCounts = countTiers(picks02, (leg, b) => classifyLegTier(leg, b));

  const backtestRows = order.map((tier) => {
    const c = tierAcc.get(tier) ?? emptyAcc();
    if (!c.legs) return [tier, "0", "—", "—", "—"];
    return [
      tier,
      String(c.legs),
      `${((c.hits / c.legs) * 100).toFixed(1)}%`,
      `${((c.implied / c.legs) * 100).toFixed(1)}%`,
      `${((c.roi / c.legs) * 100).toFixed(1)}%`,
    ];
  });

  const lines = [
    "---",
    "cursor:",
    `  subagentId: "${SUBAGENT}"`,
    "---",
    "",
    "# Playbook tier backtest (post strength-tier merge)",
    "",
    "Fixture offline pool (2026-12-01 & 2026-12-02): **first rung per situation @ $1.50+** on my-bookie prices.",
    "",
    "## By tier (strength rules)",
    "",
    mdTable(["Tier", "Legs", "Hit%", "Implied", "ROI"], backtestRows),
    "",
    "## 2026-12-02 tagged legs — tier counts",
    "",
    mdTable(
      ["Tier", "Before (EV)", "After (strength)"],
      order.map((t) => [t, String(beforeCounts[t]), String(afterCounts[t])])
    ),
    "",
    "_Hit% uses L10 ≥50% as proxy on fixtures (no settled history in-repo)._",
    "",
  ];

  fs.mkdirSync(path.dirname(STORE), { recursive: true });
  fs.writeFileSync(STORE, lines.join("\n"));
  console.log(`Wrote ${STORE}`);
}

main();