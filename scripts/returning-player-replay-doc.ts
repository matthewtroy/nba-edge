#!/usr/bin/env npx tsx
import fs from "fs";
import path from "path";
import type { GameLogCacheFile } from "../lib/game-log-cache.js";
import type { PickLeg } from "../lib/types.js";
import {
  fromDataBranch,
  runOfflineSlate,
  snapshotMultis,
} from "../lib/model-calibration-offline.js";
import { buildMultis } from "../lib/multis.js";
import { freezeLegTier } from "../lib/leg-tier.js";

const DATE = "2026-11-30";
const OUT =
  process.env.RETURNING_REPLAY_DOC ??
  "/cursor/stores/bc-f3b3ce37-9818-4106-8d90-a19aab7a539d/docs/returning-player-price-outlier-2026-11-30.md";

function main() {
  const cache = JSON.parse(
    fromDataBranch("public/data/game-log-cache.json")
  ) as GameLogCacheFile;
  const beforePicks = JSON.parse(
    fromDataBranch(`public/data/${DATE}/picks.json`)
  ) as PickLeg[];
  const beforeMultis = JSON.parse(
    fromDataBranch(`public/data/${DATE}/multis.json`)
  ) as { bets: import("../lib/types.js").MultiBet[]; notBuilt: import("../lib/types.js").MultiNotBuilt[] };

  const { picks: afterPicks, multis: afterMultisRaw, slate } = runOfflineSlate(DATE, cache);
  const afterPayload = buildMultis(afterPicks, slate.length, 300, 0.08, [], undefined, slate);
  const afterMultis = afterPayload.bets.length ? afterPayload.bets : afterMultisRaw;

  const beforeById = new Map(beforePicks.map((p) => [p.id, p]));
  const afterById = new Map(afterPicks.map((p) => [p.id, p]));

  const legChanges: string[] = [];
  const seen = new Set<string>();
  for (const id of new Set([...beforeById.keys(), ...afterById.keys()])) {
    const b = beforeById.get(id);
    const a = afterById.get(id);
    if (!b || !a) continue;
    const bp = b.probability;
    const ap = a.probability;
    const excluded =
      (b.tags.includes("Value") && !a.tags.includes("Value")) ||
      Math.abs(bp - ap) > 0.02;
  if (!excluded && bp.toFixed(3) === ap.toFixed(3)) continue;
    seen.add(id);
    const reasons = a.reasons?.map((r) => (typeof r === "string" ? r : r.text)).join("; ") ?? "";
    legChanges.push(
      `**${a.playerName}** ${a.market} ${a.line}+ — p ${bp.toFixed(3)}→${ap.toFixed(3)} · ${reasons.slice(0, 120)}`
    );
  }

  const brook = afterPicks.filter((l) => /lopez/i.test(l.playerName));
  const outlierLegs = afterPicks.filter((l) => (l.adminNotes?.length ?? 0) > 0);

  const beforeSnap = snapshotMultis(
    beforeMultis.bets,
    beforeMultis.notBuilt ?? [],
    beforeById
  );
  const afterSnap = snapshotMultis(afterPayload.bets, afterPayload.notBuilt, afterById);

  const multiLine = (type: string) => {
    const b = beforeSnap[type];
    const a = afterSnap[type];
    if (!b || !a) return `| ${type} | — | — |`;
    return `| ${type} | ${b.legsDetail.slice(0, 80)}… | ${a.legsDetail.slice(0, 80)}… | EV ${(b.ev ?? 0).toFixed(3)}→${(a.ev ?? 0).toFixed(3)} |`;
  };

  const md = [
    "# Returning teammate & price outlier — 30 Nov 2026 offline replay",
    "",
    "Offline replay only (no odds pull, no data writes). Applies from **next** publish; tonight's card not republished.",
    "",
    "## Leg changes (sample)",
    "",
    ...legChanges.slice(0, 25).map((l) => `- ${l}`),
    legChanges.length > 25 ? `\n_+${legChanges.length - 25} more legs with p/reason shifts._` : "",
    "",
    "## Brook Lopez",
    "",
    ...(brook.length
      ? brook.map(
          (l) =>
            `- ${l.market} ${l.line}+ p ${l.probability.toFixed(3)} · reasons: ${l.reasons
              ?.map((r) => (typeof r === "string" ? r : r.text))
              .join(" · ")}`
        )
      : ["_No Brook Lopez legs on rebuilt slate._"]),
    "",
    "## Main Play / Booster / Double Up",
    "",
    "| Card | Before | After |",
    "| --- | --- | --- |",
    multiLine("mainPlay"),
    multiLine("booster"),
    multiLine("doubleUp"),
    "",
    "## Price outlier admin notes",
    "",
    ...(outlierLegs.length
      ? outlierLegs.slice(0, 12).map((l) => {
          const tier = freezeLegTier(l, l.bestBookie ?? "");
          return `- ${l.playerName} ${l.market} ${l.line}+ · ${l.adminNotes?.[0]} · tier ${tier} · p ${l.probability}`;
        })
      : ["_None at 1.25× median with ≥3 books._"]),
    "",
  ].join("\n");

  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, md);
  console.log(`wrote ${OUT}`);
}

main();