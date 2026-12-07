import type { PrePublishAuditReport } from "./pre-publish-audit.js";

export function adminPrePublishAuditLines(
  report: PrePublishAuditReport | null | undefined
): string[] {
  if (!report) return ["Pre-publish audit: —"];
  const lines: string[] = [
    `Pre-publish audit · ${report.slateDate} · ${report.generatedAt}`,
  ];
  for (const c of report.checks) {
    const mark =
      c.severity === "red" ? "RED" : c.severity === "warn" ? "warn" : "ok";
    lines.push(`  [${mark}] ${c.label}: ${c.detail}`);
  }
  if (report.coverageTable.length) {
    lines.push("Coverage (before → after legs, priced after):");
    for (const row of report.coverageTable.slice(0, 8)) {
      lines.push(
        `  ${row.market}: ${row.legsBefore}→${row.legsAfter} (${row.pricedAfter} priced)`
      );
    }
  }
  for (const g of report.genericVsLast5.slice(0, 4)) {
    lines.push(
      `  vs last 5 · ${g.metric}: ${g.current} (median ${g.medianLast5})`
    );
  }
  return lines;
}