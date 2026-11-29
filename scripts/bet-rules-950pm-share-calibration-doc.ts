#!/usr/bin/env npx tsx
/**
 * Writes Project doc: bet rules, 9:50pm schedule, share, calibration, Nov 30 replay.
 */
import fs from "fs";
import path from "path";
import { execFileSync } from "child_process";
import {
  EVENING_BACKUP_CRONS,
  EVENING_PRIMARY_WAKE_CRONS,
  EVENING_MISSED_GUARD_CRONS,
  resolveCiRunMode,
} from "../lib/ci-run-mode.js";
import { OFFICIAL_PUBLISH_SYDNEY_LABEL } from "../lib/app-publish-time.js";
import {
  fitAllMarkets,
  plattDemoGrid,
  PLATT_DEMO_P_GRID,
  type MarketPlattFit,
} from "../lib/market-platt-calibration.js";
import { historyLegsFromData } from "../lib/model-calibration-offline.js";
const CAL_STORE =
  "/cursor/stores/bc-f3b3ce37-9818-4106-8d90-a19aab7a539d/docs/model-calibration-main-play-2026-11-29.md";

const OUT =
  process.env.BET_RULES_DOC ??
  "/cursor/stores/bc-f3b3ce37-9818-4106-8d90-a19aab7a539d/docs/bet-rules-950pm-share-calibration-2026-11-29.md";

function mdTable(headers: string[], rows: (string | number)[][]): string {
  const head = `| ${headers.join(" | ")} |`;
  const sep = `| ${headers.map(() => "---").join(" | ")} |`;
  const body = rows.map((r) => `| ${r.map((c) => String(c)).join(" | ")} |`).join("\n");
  return [head, sep, body].join("\n");
}

function cronRows(crons: readonly string[]): (string | number)[][] {
  return crons.map((c) => {
    const m = resolveCiRunMode({ event_name: "schedule", schedule: c });
    return [
      c,
      m.evening_primary === "1" ? "primary wake" : m.evening_backup === "1" ? "backup" : m.evening_missed_guard === "1" ? "missed guard" : m.settle_only === "1" ? "settle" : "refresh/other",
      m.scheduled_950 === "1" ? "yes" : "no",
      m.skip_odds === "1" ? "skip" : "pull",
    ];
  });
}

function plattGridTable(fits: MarketPlattFit[]): string {
  const rows: (string | number)[][] = [];
  for (const block of plattDemoGrid(fits)) {
    for (const row of block.rows) {
      rows.push([block.market, row.p.toFixed(2), row.p.toFixed(3), row.after.toFixed(3)]);
    }
  }
  return mdTable(["Market", "Input p", "Before", "After cal"], rows);
}

function plattTable(fits: MarketPlattFit[]): string {
  return mdTable(
    ["Market", "n", "n_eff", "slope", "intercept", "w"],
    fits.map((f) => [
      f.market,
      f.n,
      f.nEff,
      f.slope.toFixed(3),
      f.intercept.toFixed(3),
      f.shrink.toFixed(2),
    ])
  );
}

function ghEveningRuns(): (string | number)[][] {
  try {
    const raw = execFileSync(
      "gh",
      ["run", "list", "--workflow=pipeline.yml", "--limit", "12", "--json", "databaseId,status,conclusion,createdAt,event"],
      { encoding: "utf8" }
    );
    const rows = JSON.parse(raw) as {
      databaseId: number;
      status: string;
      conclusion: string | null;
      createdAt: string;
      event: string;
    }[];
    const evening = rows
      .filter((r) => r.event === "schedule" || r.event === "workflow_dispatch")
      .slice(0, 5);
    return evening.map((r) => {
      const syd = new Date(r.createdAt).toLocaleString("en-AU", {
        timeZone: "Australia/Sydney",
        dateStyle: "short",
        timeStyle: "short",
      });
      return [syd, r.event, r.conclusion ?? r.status, r.databaseId];
    });
  } catch {
    return [["—", "gh unavailable", "—", "—"]];
  }
}

function main() {
  const legs = historyLegsFromData();
  const platt = fitAllMarkets(legs);

  const calPath = path.resolve(CAL_STORE);
  const calBody = fs.existsSync(calPath) ? fs.readFileSync(calPath, "utf8") : "_Run model-calibration-doc first._";

  const lines = [
    "# Bet rules, 9:50pm publish, Share, calibration — 2026-11-29",
    "",
    "## (1) Bet rules",
    "",
    "| Rule | Detail |",
    "| --- | --- |",
    "| Main Play primary | 2–4 legs, Diamond+ per leg @ shown bookie, starters, 1 leg/game, ≤1 leg &lt;$1.50, ≥1 leg $2+ Value, total **$8–$20**, rank **tier → EV → leg count** |",
    "| Fallback 1 | Diamond+ legs, **$5–$8** @ bookie, edge required |",
    "| Fallback 2 | Bronze+ legs, **$8–$20**, edge relaxed |",
    "| Cross SGM | Bookie with most games + qualifying legs (EV tie); **≥8** games (or full slate if &lt;8); muted **Not offered:** lines for gaps |",
    "| Official legs | Bronze+ @ shown bookie; supportive-reason filter before rank; card tier = avg leg points |",
    "| Booster | Unchanged (+1 rung off Main) |",
    "",
    "## (2) Share",
    "",
    "| Item | Detail |",
    "| --- | --- |",
    "| Flash (one line) | Live leg state in the PNG cache key forced idle re-capture and button label switched to “Preparing…”, causing visible flashes. |",
    "| Cache key | Content-only (`multi`, legs, bookie, slate); live state excluded |",
    "| Capture | One pre-render per key; in-flight capture not restarted; idle queue for superseded keys |",
    "| Debounce | **5s** before background prepare |",
    "| Button | Label stays **Share** until user tap |",
    "",
    "## (3) 9:50pm + schedule",
    "",
    `App copy: official publish **${OFFICIAL_PUBLISH_SYDNEY_LABEL}** Sydney (lib/slate-publication.ts, lib/app-publish-time.ts).`,
    "",
    "### Primary + backup crons (`lib/ci-run-mode.ts`)",
    "",
    mdTable(["Cron (UTC)", "Role", "scheduled_950", "Odds"], cronRows(EVENING_PRIMARY_WAKE_CRONS)),
    "",
    mdTable(["Cron (UTC)", "Role", "scheduled_950", "Odds"], cronRows(EVENING_BACKUP_CRONS)),
    "",
    mdTable(["Cron (UTC)", "Role", "scheduled_950", "Odds"], cronRows(EVENING_MISSED_GUARD_CRONS)),
    "",
    "Primary worker: `SETTLE_FIRST` + sleep to **21:45** injury snapshot + **21:50** publish (`lib/evening-wait.ts`). Evening pulls use **ODDS_RESERVE_CREDITS=0**. Concurrency **cancel-in-progress: false**.",
    "",
    "### Last 5 pipeline runs (gh)",
    "",
    mdTable(["Started (Sydney)", "Event", "Conclusion", "Run id"], ghEveningRuns()),
    "",
    "## (4) Per-market Platt (settled legs, data branch)",
    "",
    plattTable(platt),
    "",
    `### Platt demo grid (p → calibrated @ ${PLATT_DEMO_P_GRID.join(", ")})`,
    "",
    plattGridTable(platt),
    "",
    "_Fits refit on settle; store on data branch as `public/data/market-platt.json` (not main)._",
    "",
    "## (5) Replay 30 Nov offline",
    "",
    calBody,
    "",
    "## Republish",
    "",
    "- **`republish_card`**: rebuild `official-card.json` for next slate (no odds unless `force_odds`).",
    "- **`force_republish`**: bypass 30-minute republish lock.",
    "- Do **not** use `force_odds` for evening publish verification.",
    "",
    "## WHERE TO LOOK",
    "",
    "| Area | Path |",
    "| --- | --- |",
    "| Main Play / Cross | `lib/multis.ts`, `lib/main-play-eligibility.ts` |",
    "| CI modes | `lib/ci-run-mode.ts`, `scripts/ci-run-mode.ts`, `.github/workflows/pipeline.yml` |",
    "| 9:50 timing | `lib/evening-wait.ts`, `lib/index-schedule.ts` |",
    "| Share | `src/hooks/useShareMultiPngCache.ts`, `src/lib/share-multi-cache.ts` |",
    "| Platt | `lib/market-platt-calibration.ts`, `scripts/grading-run.ts` |",
    "| Tests | `npm test` (794+) |",
  ];

  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, lines.join("\n"));
  console.log(`Wrote ${OUT}`);
}

main();