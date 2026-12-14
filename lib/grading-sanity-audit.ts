import type { GradedProjectionLeg } from "./graded-leg.js";
import type { PrePublishAuditCheck } from "./pre-publish-audit.js";
import { isQ1Market, Q1_PER_QUARTER_GAME_LOGS_TRUSTED } from "./q1-game-log-data.js";

const TERMINAL = new Set(["won", "lost", "void"]);

export function gradingSanityChecks(gradedLegs: GradedProjectionLeg[]): PrePublishAuditCheck[] {
  const settled = gradedLegs.filter((g) => TERMINAL.has(g.result));
  if (!settled.length) return [];

  const byMarket = new Map<string, GradedProjectionLeg[]>();
  for (const g of settled) {
    const m = g.market;
    const list = byMarket.get(m) ?? [];
    list.push(g);
    byMarket.set(m, list);
  }

  const checks: PrePublishAuditCheck[] = [];
  for (const [market, legs] of byMarket) {
    if (legs.length < 25) continue;
    if (isQ1Market(market) && !Q1_PER_QUARTER_GAME_LOGS_TRUSTED) continue;
    const wins = legs.filter((l) => l.result === "won").length;
    if (wins === 0) {
      checks.push({
        id: "grading_sanity",
        label: "Grading sanity",
        severity: "warn",
        detail: `${market}: 0 wins over ${legs.length} settled legs — check grading or missing actuals`,
      });
    }
  }

  const missing = settled.filter((g) => g.actualValue == null && g.result !== "void").length;
  const missingPct = missing / settled.length;
  if (missingPct > 0.3) {
    checks.push({
      id: "grading_sanity",
      label: "Grading sanity",
      severity: "warn",
      detail: `${(missingPct * 100).toFixed(0)}% of settled graded legs missing actualValue (${missing}/${settled.length})`,
    });
  }

  return checks;
}

export function logGradingSanityChecks(gradedLegs: GradedProjectionLeg[]): void {
  for (const c of gradingSanityChecks(gradedLegs)) {
    console.warn(`::warning::grading_sanity ${c.detail}`);
  }
}