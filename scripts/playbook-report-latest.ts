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

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dataRoot = path.join(root, "public/data");

const STORE_REPORT =
  "/cursor/stores/bc-f3b3ce37-9818-4106-8d90-a19aab7a539d/internal/playbook-17slate-injury-backfill-report.md";

const SUBAGENT = "bc-07a2cb27-05d4-5c1a-9893-743f60bf824b";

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
  const playCols = ["P1", "P2", "P3", "P4", "P5", "P6", "P7"] as const;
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
    "# Playbook 17-slate injury backfill report",
    "",
    `**Written:** ${new Date().toISOString()}`,
    "",
    `**Slates:** ${t.slates.join(", ")}`,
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
    "## (c) PLAYBOOK by play — exact-line pre-tip (not EV≥8%)",
    "",
    mdTable(
      ["Play", "Tagged", "Priced", "Scored", "Hit%", "Avg p", "Implied", "ROI", "Δ baseline pp", "Note"],
      t.playbookPlays.map((p) => [
        p.play,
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
    "## Probability ladder (p should fall as line rises)",
    "",
    t.probabilityLadder.length
      ? t.probabilityLadder
          .slice(0, 12)
          .map(
            (v) =>
              `- ${v.playerName} ${v.market}: line ${v.lowerLine}→${v.higherLine} p ${fmtPct(v.lowerP)}→${fmtPct(v.higherP)}`
          )
          .join("\n")
      : "_No violations in sample._",
    "",
    "## WHERE TO LOOK",
    "",
    "| What | Path |",
    "|------|------|",
    `| This report | \`${STORE_REPORT}\` |`,
    "| Settlement root | `lib/backtest-official-settlement.ts` (`officialCardSettlementForSlate`) |",
    "| Evidence (data branch) | `public/data/evidence/playbook-report-latest.md`, `playbook-report-latest.json` |",
    "| Results UI | Results → Admin → Backtest view |",
    "| Commands | `npm run backtest:17slate`, `npm run report:playbook-injuries` |",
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
    playbookDetectionAudit: t.playbookDetectionAudit,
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