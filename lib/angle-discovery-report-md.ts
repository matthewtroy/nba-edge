import type { AngleDiscoveryReport } from "./angle-discovery-analysis.js";
import type { FamilySplitStats, MultiCardStats } from "./angle-discovery-stats.js";

function pct(x: number): string {
  return `${(x * 100).toFixed(1)}%`;
}

function fmtRow(f: FamilySplitStats): string {
  return (
    `| ${f.family} | ${f.discoveryLegs} | ${pct(f.discoveryHr)} | ${pct(f.discoveryImplied)} | ${pct(f.discoveryRoi)} | ` +
    `${f.holdoutLegs} | ${pct(f.holdoutHr)} | ${pct(f.holdoutImplied)} | ${pct(f.holdoutRoi)} | ${pct(f.bootstrapRoiCiLow)}–${pct(f.bootstrapRoiCiHigh)} |`
  );
}

export function formatAngleDiscoveryMarkdown(report: AngleDiscoveryReport): string {
  const topFamilies = [...report.families]
    .sort((a, b) => b.holdoutRoi - a.holdoutRoi)
    .slice(0, 40);
  const summary = [
    `PIT pool: **${report.slateCount}** slates with \`history/<date>/odds.json\`; split **${report.discoverySlates.length} discovery / ${report.holdoutSlates.length} holdout** (earliest ⅔ vs latest ⅓).`,
    `**${report.totalFamilies}** angle family labels tested (**${report.totalLegRows.toLocaleString()}** leg-family rows); all rungs with AU best price ≥ **$1.50**.`,
    `**${report.candidates.length}** CANDIDATE families (ROI>0 both splits, discovery≥150, holdout≥60, not a sub-slice).`,
    `Holdout ROI leader: **${topFamilies[0]?.family ?? "—"}** (${topFamilies[0] ? pct(topFamilies[0].holdoutRoi) : "n/a"} on ${topFamilies[0]?.holdoutLegs ?? 0} legs).`,
    `Generated ${report.generatedAt} — offline analysis only; live playbook unchanged.`,
  ];

  const pitBlock = report.pitCitations.map((l) => `- ${l}`).join("\n");
  const nearMiss = [...report.families]
    .filter(
      (f) =>
        f.discoveryLegs >= 60 &&
        f.holdoutLegs >= 20 &&
        (f.discoveryRoi > 0 || f.holdoutRoi > 0)
    )
    .sort(
      (a, b) =>
        Math.min(b.discoveryRoi, b.holdoutRoi) -
        Math.min(a.discoveryRoi, a.holdoutRoi)
    )
    .slice(0, 8);

  const candBlock =
    report.candidates.length === 0
      ? [
          "_No families met all CANDIDATE gates on this PIT window._",
          "",
          "**Examples (near-miss):**",
          ...nearMiss.map(
            (c) =>
              `- \`${c.family}\` — discovery ${c.discoveryLegs} legs ROI ${pct(c.discoveryRoi)}; holdout ${c.holdoutLegs} legs ROI ${pct(c.holdoutRoi)} (needs ROI>0 both splits${c.discoveryLegs < 150 ? ", discovery≥150" : ""}${c.holdoutLegs < 60 ? ", holdout≥60" : ""})`
          ),
        ].join("\n")
      : report.candidates
          .slice(0, 15)
          .map(
            (c) =>
              `- **${c.family}** — discovery ${c.discoveryLegs} legs ROI ${pct(c.discoveryRoi)}; holdout ${c.holdoutLegs} legs ROI ${pct(c.holdoutRoi)} (90% CI ${pct(c.bootstrapRoiCiLow)}–${pct(c.bootstrapRoiCiHigh)})`
          )
          .join("\n");

  const multiBlock =
    report.multiCards.length === 0
      ? "_No 2/3-leg same-bookie multi samples for candidates._"
      : report.multiCards
          .slice(0, 20)
          .map(
            (m: MultiCardStats) =>
              `| ${m.family} | ${m.legsPerMulti} | ${m.discoveryMultis} | ${pct(m.discoveryRoi)} | ${m.holdoutMultis} | ${pct(m.holdoutRoi)} |`
          )
          .join("\n");

  return [
    "# Angle discovery (PIT offline)",
    "",
    ...summary.map((l) => `> ${l}`),
    "",
    "## PIT enforcement",
    "",
    pitBlock,
    "",
    "## Time split",
    "",
    `- **Discovery** (${report.discoverySlates.length}): ${report.discoverySlates[0]} … ${report.discoverySlates[report.discoverySlates.length - 1]}`,
    `- **Holdout** (${report.holdoutSlates.length}): ${report.holdoutSlates[0] ?? "—"} … ${report.holdoutSlates[report.holdoutSlates.length - 1] ?? "—"}`,
    "",
    report.pitViolations.length
      ? `PIT audit warnings on **${report.pitViolations.length}** slates (non-fatal; see \`assertPointInTimeInputs\`).`
      : "All scored slates passed `assertPointInTimeInputs`.",
    "",
    "## Families (holdout ROI sort, top 40)",
    "",
    "| Family | Disc legs | Disc HR | Disc impl | Disc ROI | Hold legs | Hold HR | Hold impl | Hold ROI | Hold ROI 90% CI |",
    "|--------|-----------|---------|-----------|----------|-----------|---------|-----------|----------|-----------------|",
    ...topFamilies.map(fmtRow),
    "",
    "## CANDIDATE angles",
    "",
    candBlock,
    "",
    "## Card check (same bookie, different games)",
    "",
    report.multiCards.length
      ? "| Family | Legs | Disc multis | Disc ROI | Hold multis | Hold ROI |\n|--------|------|-------------|----------|-------------|----------|\n" +
        multiBlock
      : multiBlock,
    "",
    "## Angle families exercised",
    "",
    "Absence engine R1–R4 (`abs_engine_*`) and legacy R2–R4 (`abs_legacy_*`), `opp_absence`, `returning_fade`, volume (`volume_*`), `line_gap_model`, `price_*`, `context_*`, `form_hit_rate`, `stat_*`, and `combo_*` pairs/triples.",
    "",
  ].join("\n");
}