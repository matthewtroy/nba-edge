#!/usr/bin/env npx tsx
import fs from "fs";
import path from "path";
import type { GameLogCacheFile } from "../lib/game-log-cache.js";
import type { MultiBet, PickLeg } from "../lib/types.js";
import {
  fromDataBranch,
  runOfflineSlate,
  snapshotMultis,
} from "../lib/model-calibration-offline.js";
import { buildMultis } from "../lib/multis.js";
import { reasonTexts, normalizeLegReasons } from "../lib/leg-reason-types.js";

const DATE = "2026-11-30";
const OUT =
  process.env.RETURNING_LOGS_REPLAY_DOC ??
  "/cursor/stores/bc-f3b3ce37-9818-4106-8d90-a19aab7a539d/docs/returning-teammate-logs-grimes-2026-11-30.md";

const DIAGNOSE =
  "Rule 1 only counted 0-minute rows in the returner's own game log (not log-absent team games), so Austin Reaves had 0 own-log L10 misses and sharePlayedLast5≈1 on sparse rows—returning-teammate EV never fired for Quentin Grimes.";

function legSnap(l: PickLeg) {
  const rs = reasonTexts(normalizeLegReasons(l.reasons)).join(" · ");
  return { p: l.probability, rs };
}

function main() {
  const cache = JSON.parse(
    fromDataBranch("public/data/game-log-cache.json")
  ) as GameLogCacheFile;
  const beforePicks = JSON.parse(
    fromDataBranch(`public/data/${DATE}/picks.json`)
  ) as PickLeg[];
  const beforeMultis = JSON.parse(
    fromDataBranch(`public/data/${DATE}/multis.json`)
  ) as { bets: MultiBet[]; notBuilt: MultiBet[] };

  const { picks: afterPicks, multis: afterMultisRaw, slate } = runOfflineSlate(
    DATE,
    cache
  );
  const afterPayload = buildMultis(afterPicks, slate.length, 300, 0.08, [], undefined, slate);
  const afterMultis = afterPayload.bets.length ? afterPayload.bets : afterMultisRaw;

  const beforeById = new Map(beforePicks.map((p) => [p.id, p]));
  const afterById = new Map(afterPicks.map((p) => [p.id, p]));

  const deltas: { id: string; dp: number; leg: PickLeg }[] = [];
  for (const id of afterById.keys()) {
    const a = afterById.get(id)!;
    const b = beforeById.get(id);
    const bp = b?.probability ?? a.probability;
    const dp = a.probability - bp;
    if (Math.abs(dp) > 0.001) deltas.push({ id, dp, leg: a });
  }
  deltas.sort((x, y) => Math.abs(y.dp) - Math.abs(x.dp));

  const grimesMarkets = ["ast-3", "ast-5", "ast-7", "pts-5", "pts-10", "pts-15"];
  const grimesLines: string[] = [];
  for (const key of grimesMarkets) {
    const id = `4397014-${key}`;
    const b = beforeById.get(id);
    const a = afterById.get(id);
    if (!b && !a) continue;
    const bm = b ? legSnap(b) : null;
    const am = a ? legSnap(a) : null;
    grimesLines.push(
      `- **${key.replace("-", " ")}+** — before p ${(bm?.p ?? 0).toFixed(3)} · after p ${(am?.p ?? 0).toFixed(3)}${am?.rs ? ` · ${am.rs.slice(0, 100)}` : ""}`
    );
  }

  const beforeSnap = snapshotMultis(
    beforeMultis.bets,
    beforeMultis.notBuilt ?? [],
    beforeById
  );
  const afterSnap = snapshotMultis(
    afterPayload.bets,
    afterPayload.notBuilt,
    afterById
  );

  const officialChange = ["mainPlay", "booster", "doubleUp", "q1Multi", "crossSgm"]
    .map((type) => {
      const b = beforeSnap[type];
      const a = afterSnap[type];
      if (!b && !a) return null;
      const same =
        b?.legsDetail === a?.legsDetail && (b?.ev ?? 0).toFixed(3) === (a?.ev ?? 0).toFixed(3);
      return same ? null : `| ${type} | ${b?.legsDetail?.slice(0, 60) ?? "—"} | ${a?.legsDetail?.slice(0, 60) ?? "—"} |`;
    })
    .filter(Boolean);

  const top15 = deltas.slice(0, 15).map((d) => {
    const l = d.leg;
    return `| ${l.playerName} | ${l.market} ${l.line}+ | ${d.dp >= 0 ? "+" : ""}${d.dp.toFixed(3)} |`;
  });

  const md = [
    "# Returning teammate from game logs — 30 Nov 2026 replay",
    "",
    "Offline replay only (no odds pull, no data writes). Applies from **next** publish; tonight's card not republished.",
    "",
    "## 1 Diagnose (rule 1 — Grimes / Reaves)",
    "",
    DIAGNOSE,
    "",
    "## Quentin Grimes (ast + pts)",
    "",
    ...grimesLines,
    "",
    "## Top 15 legs by |Δp|",
    "",
    "| Player | Market | Δp |",
    "| --- | --- | --- |",
    ...top15,
    "",
    "## Official bet changes",
    "",
    officialChange.length
      ? ["| Card | Before | After |", "| --- | --- | --- |", ...officialChange].join("\n")
      : "_No change to Main Play / Booster / Double Up / Q1 / Cross SGM on offline replay._",
    "",
    "## Code (where to look)",
    "",
    "- `lib/teammate-log-absence.ts` — log-absent detection, team L5/L10, shrink <5 with games",
    "- `lib/returning-teammate.ts` — rule 1 EV, negative back copy, with-game reweight",
    "- `lib/injuries-search.ts` + `src/screens/InjuriesScreen.tsx` — injuries search/sort",
    "- `tests/returning-teammate-logs.test.ts` — Grimes/Reaves fixture",
    "",
  ].join("\n");

  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, md);
  console.log(`wrote ${OUT}`);
}

main();