import type { AngleDiscoveryReport } from "./angle-discovery-analysis.js";
import type { FamilySplitStats, MultiCardStats } from "./angle-discovery-stats.js";
import { REQUESTED_BASE_FAMILIES } from "./angle-discovery-requested.js";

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
  const causeBlock = report.missingFamilyCauses
    .map((c) => `- **${c.family}:** ${c.cause}`)
    .join("\n");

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

  const perSlateBlock = report.nearMissPerSlate.length
    ? [
        `### Per-slate ROI: \`${report.nearMissFamily}\``,
        "",
        "| Slate | Split | Legs | ROI |",
        "|-------|-------|------|-----|",
        ...report.nearMissPerSlate.map(
          (r) => `| ${r.date} | ${r.split} | ${r.legs} | ${pct(r.roi)} |`
        ),
      ].join("\n")
    : "";

  const rowCountBlock = [
    "| Family | Discovery legs | Holdout legs |",
    "|--------|----------------|--------------|",
    ...REQUESTED_BASE_FAMILIES.map((f) => {
      const c = report.baseFamilyCounts.find((x) => x.family === f);
      return `| ${f} | ${c?.discovery ?? 0} | ${c?.holdout ?? 0} |`;
    }),
  ].join("\n");

  const priceBandBlock = report.priceBandView.length
    ? [
        "| Base family | Band | First rung only | Disc legs | Hold legs |",
        "|-------------|------|-----------------|-----------|-----------|",
        ...report.priceBandView.map(
          (p) =>
            `| ${p.baseFamily} | ${p.band.replace("price_band_", "")} | ${p.firstRungOnly ? "yes" : "all rungs"} | ${p.discoveryLegs} | ${p.holdoutLegs} |`
        ),
      ].join("\n")
    : "_No price-band slices._";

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

  const appendix = [...report.families].sort((a, b) => b.holdoutRoi - a.holdoutRoi);

  return [
    "# Angle discovery (PIT offline)",
    "",
    ...summary.map((l) => `> ${l}`),
    "",
    "## PIT enforcement",
    "",
    pitBlock,
    "",
    "## Prior missing families (root causes)",
    "",
    causeBlock,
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
    "## Requested base family row counts",
    "",
    rowCountBlock,
    "",
    "## Holdout split parity (fix)",
    "",
    "Holdout `abs_engine_*` / `opp_absence` were 0 because history injuries lacked `teamName` while discovery slates without history JSON used PIT snapshots with names. `injuriesForAngleDiscovery` (`lib/angle-discovery-injuries.ts`) merges history+PIT and resolves teams via `injuryTeamName` (same as `lib/playbook/detect.ts` L67–74).",
    "",
    "## Price-band view (selected bases)",
    "",
    priceBandBlock,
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
    perSlateBlock,
    "",
    "# Focus families",
    "",
    report.focusMarkdown,
    "",
    "## Card check (same bookie, different games)",
    "",
    report.multiCards.length
      ? "| Family | Legs | Disc multis | Disc ROI | Hold multis | Hold ROI |\n|--------|------|-------------|----------|-------------|----------|\n" +
        multiBlock
      : multiBlock,
    "",
    "## Appendix — all families (holdout ROI sort)",
    "",
    "| Family | Disc legs | Disc HR | Disc impl | Disc ROI | Hold legs | Hold HR | Hold impl | Hold ROI | Hold ROI 90% CI |",
    "|--------|-----------|---------|-----------|----------|-----------|---------|-----------|----------|-----------------|",
    ...appendix.map(fmtRow),
    "",
    "## Angle families exercised",
    "",
    "Absence engine R1–R4 (`abs_engine_*`) and legacy R1–R4 (`abs_legacy_*`), `opp_absence`, `returning_fade`, volume (`volume_*`), `line_gap_model`, `price_*`, `context_*`, `form_hit_rate`, `stat_*`, and `combo_*` pairs/triples.",
    "",
  ].join("\n");
}