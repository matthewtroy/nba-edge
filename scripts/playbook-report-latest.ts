#!/usr/bin/env npx tsx
/**
 * Full 17-slate playbook report → store + data branch evidence (offline, no network fetches).
 */
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { buildBacktest17SlateReport } from "../lib/backtest-17slate-report.js";
import { tryFromDataBranch } from "../lib/backtest-data-read.js";
import { persistPlaybookEvidence } from "./persist-playbook-evidence.js";
import { PLAYBOOK_PLAY_LABELS, REPORT_PLAYBOOK_IDS } from "../lib/playbook/play-ids.js";
import type { PlaybookPlayRow } from "../lib/playbook/backtest-by-play.js";
import type { PlaybookSliceRow } from "../lib/playbook/backtest-report-metrics.js";
import {
  PLAYBOOK_EARLY_LAST,
  PLAYBOOK_LATE_FIRST,
} from "../lib/playbook/backtest-report-metrics.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dataRoot = path.join(root, "public/data");

const STORE_REPORT =
  "/cursor/stores/bc-f3b3ce37-9818-4106-8d90-a19aab7a539d/internal/full-season-playbook-backtest-2026-12-01.md";

const SUBAGENT = "bc-8947a4a1-490d-5675-aacd-9090fa4c3a5a";

function mdTable(headers: string[], rows: string[][]): string {
  if (!rows.length) return "_No rows._";
  return [
    `| ${headers.join(" | ")} |`,
    `| ${headers.map(() => "---").join(" | ")} |`,
    ...rows.map((r) => `| ${r.join(" | ")} |`),
  ].join("\n");
}

function fmtPct(n: number): string {
  return `${(n * 100).toFixed(1)}%`;
}

function fmtRoi(n: number): string {
  return `${(n * 100).toFixed(1)}%`;
}

function playRowsTable(rows: PlaybookPlayRow[]): string[][] {
  return rows.map((p) => [
    `${p.play} ${PLAYBOOK_PLAY_LABELS[p.play]}`,
    String(p.tagged),
    String(p.priced),
    String(p.legs),
    fmtPct(p.hitRate),
    fmtPct(p.avgP),
    fmtPct(p.impliedFromPrice),
    fmtRoi(p.roi),
    p.roiDeltaPp.toFixed(1),
  ]);
}

function sliceRowsTable(rows: PlaybookSliceRow[], sliceHeader: string): string[][] {
  return rows.map((r) => [
    `${r.play} ${PLAYBOOK_PLAY_LABELS[r.play]}`,
    sliceHeader === "Stat" ? r.slice : r.slice,
    String(r.tagged),
    String(r.priced),
    String(r.legs),
    fmtPct(r.hitRate),
    fmtPct(r.impliedFromPrice),
    fmtRoi(r.roi),
    r.roiDeltaPp.toFixed(1),
  ]);
}

type ResultsFile = {
  official?: { last14d?: { date: string; bets: { slateDate: string; result: string; stakeUnits?: number; profitUnits?: number | null }[] }[] };
};

function resultsBySlate(slates: string[]): Map<string, { bets: number; staked: number; profit: number }> {
  const out = new Map<string, { bets: number; staked: number; profit: number }>();
  try {
    const raw = tryFromDataBranch("public/data/results.json");
    if (!raw) return out;
    const file = JSON.parse(raw) as ResultsFile;
    for (const day of file.official?.last14d ?? []) {
      for (const b of day.bets ?? []) {
        if (!slates.includes(b.slateDate) || b.result === "pending") continue;
        const cur = out.get(b.slateDate) ?? { bets: 0, staked: 0, profit: 0 };
        cur.bets += 1;
        cur.staked += b.stakeUnits ?? 0;
        cur.profit += b.profitUnits ?? 0;
        out.set(b.slateDate, cur);
      }
    }
  } catch {
    /* missing */
  }
  return out;
}

function main(): void {
  const t = buildBacktest17SlateReport(dataRoot);
  const r = t.report;
  const resultsBy = resultsBySlate(t.slates);

  const settlementRows = (r.live.officialSettlementBySlate ?? []).map((s) => [
    s.slateDate,
    String(s.built),
    String(s.settled),
    String(s.unsettled),
    s.unsettled > 0 ? "UNSETTLED" : s.settled > 0 ? "SETTLED" : "—",
    s.units.toFixed(2),
    s.unsettledReasons[0] ?? "",
  ]);

  const reconRows: string[][] = [];
  let liveSettledUnits = 0;
  let resTotal = 0;
  for (const d of t.slates) {
    const s = (r.live.officialSettlementBySlate ?? []).find((x) => x.slateDate === d);
    const res = resultsBy.get(d);
    const units = s?.units ?? 0;
  if (s && s.unsettled === 0) liveSettledUnits += units;
    if (res) resTotal += res.profit;
    if (!res && !s) continue;
    reconRows.push([
      d,
      String(s?.built ?? 0),
      s?.unsettled ? "UNSETTLED" : (s?.units ?? 0).toFixed(2),
      String(res?.bets ?? 0),
      res ? res.profit.toFixed(2) : "—",
      res ? (units - res.profit).toFixed(2) : "—",
    ]);
  }

  const auditSample = t.playbookDetectionAudit.slice(0, 40).flatMap((row) =>
    row.situations.map((sit) => [
      row.slateDate,
      row.playerName,
      row.status,
      String(row.seasonMin),
      sit.play,
      String(sit.tagged),
      String(sit.beneficiaries),
      sit.reason ?? (sit.tagged > 0 ? "tagged" : "—"),
    ])
  );

  const lines: string[] = [
    "---",
    "cursor:",
    `  subagentId: "${SUBAGENT}"`,
    "---",
    "",
    "# Full-season playbook backtest (Oct 21 – Nov 29, PIT)",
    "",
    `**Written:** ${new Date().toISOString()}`,
    "",
    `**Slates:** ${t.slates.join(", ")}`,
    "",
    "## Per-slate PLAYBOOK coverage (offline history-odds pool)",
    "",
    "Situations = `detectPlaybookSituations` on PIT injuries + history pick pool (`playbook-offline-pool`). **Scored** = first-rung legs only (shortest line per player-stat-situation with pre-tip AU exact-line **≥$1.50**).",
    "",
    `**No $1.50+ rung (groups):** ${t.playbookSlateCoverage.reduce((s, c) => s + c.noQualifyingRungGroups, 0)} across window.`,
    "",
    t.noQualifyingRungExamples.length
      ? [
          "### No $1.50+ rung — sample diagnostics (up to 10)",
          "",
          mdTable(
            ["Slate", "Player", "Stat", "Rule", "Reason", "Detail"],
            t.noQualifyingRungExamples.map((e) => [
              e.slateDate,
              e.playerName,
              e.market,
              e.play,
              e.reason,
              e.detail,
            ])
          ),
          "",
        ].join("\n")
      : "_All tagged player-stat-situation groups have at least one $1.50+ rung._\n",
    mdTable(
      ["Slate", "Situations", "Tagged", "Priced", "Scored (1st rung)", "No $1.50+ grp"],
      t.playbookSlateCoverage.map((c) => [
        c.slateDate,
        String(c.situationsFound),
        String(c.legsTagged),
        String(c.legsPriced),
        String(c.legsScored),
        String(c.noQualifyingRungGroups),
      ])
    ),
    "",
    "## Settlement (LIVE rebuilt official multis)",
    "",
    "Unsettled multis are **not** counted as 0.00u profit; they are **UNSETTLED** (rebuilt leg ids lack history/box settle).",
    "",
    mdTable(
      ["Slate", "Built", "Settled", "Unsettled", "Status", "Settled u", "Reason (first)"],
      settlementRows
    ),
    "",
    `**Totals:** built **${r.live.officialBetsBuilt ?? 0}** · settled **${r.live.officialBetsSettled ?? r.live.officialBets}** · unsettled **${r.live.officialBetsUnsettled ?? 0}** · P&L (settled only) **${r.live.officialPnlUnits.toFixed(2)}u**`,
    "",
    "## (b) Three arms — official bets / units / value ROI",
    "",
    mdTable(
      ["Arm", "Official built", "Settled", "Unsettled", "Settled u", "Tagged priced legs", "Hit%", "ROI"],
      [
        [
          "LIVE",
          String(r.live.officialBetsBuilt ?? r.live.officialBets),
          String(r.live.officialBetsSettled ?? r.live.officialBets),
          String(r.live.officialBetsUnsettled ?? 0),
          r.live.officialPnlUnits.toFixed(2),
          String(r.live.valueLegSample),
          fmtPct(r.live.valueLegHitRate),
          fmtRoi(r.live.valueLegRoi),
        ],
        [
          "EXPERIMENTAL",
          String(r.experimental.officialBetsBuilt ?? r.experimental.officialBets),
          String(r.experimental.officialBetsSettled ?? r.experimental.officialBets),
          String(r.experimental.officialBetsUnsettled ?? 0),
          r.experimental.officialPnlUnits.toFixed(2),
          String(r.experimental.valueLegSample),
          fmtPct(r.experimental.valueLegHitRate),
          fmtRoi(r.experimental.valueLegRoi),
        ],
        [
          "PLAYBOOK",
          String(r.playbook?.officialBetsBuilt ?? 0),
          String(r.playbook?.officialBetsSettled ?? 0),
          String(r.playbook?.officialBetsUnsettled ?? 0),
          (r.playbook?.officialPnlUnits ?? 0).toFixed(2),
          String(r.playbook?.valueLegSample ?? 0),
          fmtPct(r.playbook?.valueLegHitRate ?? 0),
          fmtRoi(r.playbook?.valueLegRoi ?? 0),
        ],
      ]
    ),
    "",
    `**playbookCardAdmin:** false — ${t.playbookGate.reason ?? "gate held off"}`,
    "",
    "## PLAYBOOK scoring — rung rule",
    "",
    "Pre-tip AU **exact-line** prices from `public/data/history/<slate>/odds.json` (`exactLinePreTipPrice`). Only rungs **≥$1.50**. **First-rung** = shortest qualifying line per player-stat-situation (headline views). **All-rungs** = every qualifying rung (price-band table; overlapping legs).",
    "",
    "## (a) Rule × stat (pts, reb, ast, 3pm) — first rung",
    "",
    mdTable(
      ["Rule", "Stat", "Tagged", "Priced", "Scored", "Hit%", "Implied", "ROI", "Δ pp"],
      sliceRowsTable(t.playbookByRuleMarket, "Stat")
    ),
    "",
    "## (b) Rule × price band — all $1.50+ rungs (overlapping legs)",
    "",
    "Bands: `$1.50–2.00`, `$2.00–3.00`, `$3.00–5.00`, `$5.00+` (decimal pre-tip).",
    "",
    mdTable(
      ["Rule", "Band", "Tagged", "Priced", "Scored", "Hit%", "Implied", "ROI", "Δ pp"],
      sliceRowsTable(t.playbookByRulePriceBand, "Band")
    ),
    "",
    "## (c) Early vs late (by slate date) — first rung",
    "",
    `- **Early** through ${PLAYBOOK_EARLY_LAST} (${t.playbookWindowHalves.early.length} slates) · blended PLAYBOOK scored-leg ROI **${fmtRoi(t.earlyLateSplit.early.playbookRoi)}**`,
    "",
    mdTable(
      ["Rule", "Tagged", "Priced", "Scored", "Hit%", "Avg p", "Implied", "ROI", "Δ pp"],
      playRowsTable(t.playbookPlaysEarly)
    ),
    "",
    `- **Late** from ${PLAYBOOK_LATE_FIRST} (${t.playbookWindowHalves.late.length} slates) · blended PLAYBOOK scored-leg ROI **${fmtRoi(t.earlyLateSplit.late.playbookRoi)}**`,
    "",
    mdTable(
      ["Rule", "Tagged", "Priced", "Scored", "Hit%", "Avg p", "Implied", "ROI", "Δ pp"],
      playRowsTable(t.playbookPlaysLate)
    ),
    "",
    "## (d) Full window by rule — first rung",
    "",
    mdTable(
      ["Rule", "Tagged", "Priced", "Scored", "Hit%", "Avg p", "Implied", "ROI", "Δ pp", "Note"],
      t.playbookPlays.map((p) => [
        `${p.play} ${PLAYBOOK_PLAY_LABELS[p.play]}`,
        String(p.tagged),
        String(p.priced),
        String(p.legs),
        fmtPct(p.hitRate),
        fmtPct(p.avgP),
        fmtPct(p.impliedFromPrice),
        fmtRoi(p.roi),
        p.roiDeltaPp.toFixed(1),
        p.legs < 30 ? "too small to judge" : "",
      ])
    ),
    "",
    "## Playbook detection audit (Out/Doubtful, season min≥20)",
    "",
    mdTable(
      ["Slate", "Player", "Status", "Season min", "Play", "Tagged", "Beneficiaries", "Why"],
      auditSample
    ),
    "",
    "## (e) LIVE backtest vs results.json (settled slates only)",
    "",
    mdTable(
      ["Slate", "BT built", "BT settled u / status", "Res bets", "Res profit", "Δ"],
      reconRows
    ),
    "",
    `Sum settled-only LIVE units: **${liveSettledUnits.toFixed(2)}** · results.json profit (excl pending): **${resTotal.toFixed(2)}**`,
    "",
    "## Model sanity (per slate)",
    "",
    ...t.modelSanityBySlate.map(
      (s) =>
        `- ${s.slateDate}: ${s.failed}/${s.checked} failed` +
        (s.examples.length ? ` (e.g. ${s.examples[0]})` : "")
    ),
    "",
    "## Case g — Sion James R4 · Jeremiah Fears R2 (fixture 2026-12-01)",
    "",
    "_Fixture `tests/playbook-fixture-pass-2026-12-01.test.ts`: Dennis Schroder out → Sion James `ast` legs tagged **R4**; Yves Missi out → Jeremiah Fears `reb` **R2**._",
    "",
    "## Ladder violations only (per slate)",
    "",
    t.ladderViolationsBySlate.length
      ? t.ladderViolationsBySlate
          .map(
            (s) =>
              `### ${s.slateDate} (${s.violations.length})\n` +
              s.violations
                .map(
                  (v) =>
                    `- ${v.playerName} ${v.market}: ${v.lowerLine}→${v.higherLine} p ${fmtPct(v.lowerP)}→${fmtPct(v.higherP)}`
                )
                .join("\n")
          )
          .join("\n\n")
      : "_No ladder violations in window._",
    "",
    "## WHERE TO LOOK",
    "",
    "| What | Path |",
    "|------|------|",
    `| This report | \`${STORE_REPORT}\` |`,
    "| Settlement root | `lib/backtest-official-settlement.ts` (`officialCardSettlementForSlate`) |",
    "| Evidence (data branch) | `public/data/evidence/playbook-report-latest.md`, `playbook-report-latest.json` |",
    "| Results UI | Results → Admin → Backtest view |",
    `| Play id map (legacy P→R) | \`lib/playbook/play-ids.ts\` (${REPORT_PLAYBOOK_IDS.join(", ")}, R13 leg rule) |`,
    "| Rung selection ($1.50+) | `lib/playbook/rung-selection.ts` |",
    "| History odds pick pool | `lib/playbook-offline-pool.ts`, `lib/offline-slate-bootstrap.ts` (`picksFromHistoryOddsMap`) |",
    "| Commands | `npm run backtest:17slate`, `npm run report:playbook-injuries`, `npm run history:injuries` |",
  ];

  const md = lines.join("\n");
  const json = {
    writtenAt: new Date().toISOString(),
    slates: t.slates,
    settlement: r.live.officialSettlementBySlate,
    arms: {
      live: r.live,
      experimental: r.experimental,
      playbook: r.playbook,
    },
    playbookPlays: t.playbookPlays,
    playbookByRuleMarket: t.playbookByRuleMarket,
    playbookByRulePriceBand: t.playbookByRulePriceBand,
    playbookPlaysEarly: t.playbookPlaysEarly,
    playbookPlaysLate: t.playbookPlaysLate,
    playbookSlateCoverage: t.playbookSlateCoverage,
    playbookWindowHalves: t.playbookWindowHalves,
    ladderViolationsBySlate: t.ladderViolationsBySlate,
    earlyLateSplit: t.earlyLateSplit,
    playbookDetectionAudit: t.playbookDetectionAudit,
    noQualifyingRungExamples: t.noQualifyingRungExamples,
    modelSanityBySlate: t.modelSanityBySlate,
    probabilityLadder: t.probabilityLadder,
    playbookGate: t.playbookGate,
    conclusion: t.conclusion,
  };

  fs.mkdirSync(path.dirname(STORE_REPORT), { recursive: true });
  fs.writeFileSync(STORE_REPORT, md);

  const tmp = fs.mkdtempSync(path.join("/tmp", "playbook-report-"));
  const mdTmp = path.join(tmp, "playbook-report-latest.md");
  const jsonTmp = path.join(tmp, "playbook-report-latest.json");
  fs.writeFileSync(mdTmp, md);
  fs.writeFileSync(jsonTmp, JSON.stringify(json, null, 2));

  const persist = persistPlaybookEvidence(md, json);
  console.log(`wrote ${STORE_REPORT}`);
  console.log(persist.message);
}

main();