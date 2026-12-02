#!/usr/bin/env npx tsx
import { execSync } from "child_process";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import type { GameLogCacheFile } from "../lib/game-log-cache.js";
import type { PickLeg } from "../lib/types.js";
import {
  fromDataBranch,
  historyLegsFromData,
  runOfflineSlate,
} from "../lib/model-calibration-offline.js";
import { setAbsenceProjectionAdjustOverride } from "../lib/absence-projection-config.js";
import { playbookPlayFromLeg } from "../lib/playbook/apply.js";
import { playerLastName } from "../lib/player-last-name.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DATE = "2026-12-03";

function runSlate(on: boolean): { picks: PickLeg[]; multis: import("../lib/types.js").MultiBet[] } {
  setAbsenceProjectionAdjustOverride(on);
  const cache = JSON.parse(fromDataBranch("public/data/game-log-cache.json")) as GameLogCacheFile;
  const { picks, multis } = runOfflineSlate(DATE, cache, { dataRoot: ROOT });
  setAbsenceProjectionAdjustOverride(null);
  return { picks, multis };
}

function moverRows(before: PickLeg[], after: PickLeg[]): { id: string; name: string; market: string; line: number; dPp: number }[] {
  const beforeBy = new Map(before.map((p) => [p.id, p]));
  const rows: { id: string; name: string; market: string; line: number; dPp: number }[] = [];
  for (const leg of after) {
    if (!leg.absenceAdjusted || leg.preAbsenceProbability == null) continue;
    const b = beforeBy.get(leg.id);
    const pre = leg.preAbsenceProbability;
    const post = leg.modelProbability ?? leg.probability;
    const dPp = Math.round((post - pre) * 1000) / 10;
    if (Math.abs(dPp) < 0.5) continue;
    rows.push({ id: leg.id, name: leg.playerName, market: leg.market, line: leg.line, dPp });
  }
  return rows.sort((a, b) => Math.abs(b.dPp) - Math.abs(a.dPp));
}

function wareLeg(picks: PickLeg[], label: string): string {
  const ware = picks.filter((p) => /ware/i.test(p.playerName));
  const reb10 = ware.find((p) => p.market === "reb" && p.line === 10);
  if (!reb10) return `${label}: no Ware reb 10+ leg`;
  return `${label}: reb10+ model ${((reb10.modelProbability ?? reb10.probability) * 100).toFixed(0)}% · ${reb10.projectedMinutes?.toFixed(0) ?? "?"} min · adj=${reb10.absenceAdjusted ? "yes" : "no"}`;
}

function mainPlayBuilt(multis: import("../lib/types.js").MultiBet[]): boolean {
  return multis.some((m) => m.type === "mainPlay" && (m.legs?.length ?? 0) >= 2);
}

function calibrationTable(historyPickProbability: (id: string) => number | undefined): string {
  const legs = historyLegsFromData().filter((l) => l.date.startsWith("2026-11") || l.date.startsWith("2026-12"));
  const buckets = [0.35, 0.45, 0.55, 0.65, 0.75];
  const lines: string[] = ["| bucket | n (adj) | hit% | n (base) | hit% |", "|---|---:|---:|---:|---:|"];
  for (let i = 0; i < buckets.length - 1; i++) {
    const lo = buckets[i]!;
    const hi = buckets[i + 1]!;
    const adj = legs.filter((l) => {
      const p = historyPickProbability(l.id);
      return p != null && p >= lo && p < hi;
    });
    const base = legs.filter((l) => l.probability >= lo && l.probability < hi);
    const hitAdj = adj.filter((l) => l.result === "won").length;
    const hitBase = base.filter((l) => l.result === "won").length;
    lines.push(
      `| ${(lo * 100).toFixed(0)}–${(hi * 100).toFixed(0)}% | ${adj.length} | ${adj.length ? ((100 * hitAdj) / adj.length).toFixed(1) : "—"} | ${base.length} | ${base.length ? ((100 * hitBase) / base.length).toFixed(1) : "—"} |`
    );
  }
  return lines.join("\n");
}

function main() {
  const off = runSlate(false);
  const on = runSlate(true);
  const movers = moverRows(off.picks, on.picks).slice(0, 15);

  const mainBuilt = mainPlayBuilt(on.multis);
  if (!mainBuilt) {
    console.warn("Main Play did not build with adjustment ON — recommend default OFF");
  }

  const wareBefore = wareLeg(off.picks, "Ware before");
  const wareAfter = wareLeg(on.picks, "Ware after");

  const projDoc = [
    "---",
    "cursor:",
    '  subagentId: "bc-8d98c7de-5a64-5e52-b49a-f8da181f071f"',
    "---",
    "",
    `# Absence projection — ${DATE}`,
    "",
    "## Ware (Turner out)",
    "",
    wareBefore,
    wareAfter,
    "",
    "## Top 15 probability movers (adjustment on)",
    "",
    "| player | market | line | Δpp |",
    "|---|---|---:|---:|",
    ...movers.map(
      (r) => `| ${r.name} | ${r.market} | ${r.line}+ | ${r.dPp >= 0 ? "+" : ""}${r.dPp.toFixed(1)} |`
    ),
    "",
    "## Card",
    "",
    mainBuilt
      ? on.multis
          .filter((m) => m.type === "mainPlay")
          .map((m) => `- **Main Play** @ ${m.bestBookie ?? "?"}: ${m.legs?.map((id) => on.picks.find((p) => p.id === id)?.playerName).join(" · ")}`)
          .join("\n")
      : "- Main Play: **did not build**",
    "",
    `SHA: ${execSync("git rev-parse HEAD", { encoding: "utf8" }).trim()}`,
  ].join("\n");

  const beforeMap = new Map(off.picks.map((p) => [p.id, p.probability]));
  const adjLegs = on.picks.filter((p) => p.absenceAdjusted && p.preAbsenceProbability != null);
  const adjHit = adjLegs.filter((p) => {
    const hist = historyLegsFromData().find((h) => h.id === p.id);
    return hist?.result === "won";
  }).length;

  const calDoc = [
    "---",
    "cursor:",
    '  subagentId: "bc-8d98c7de-5a64-5e52-b49a-f8da181f071f"',
    "---",
    "",
    "# Absence projection calibration (step 6)",
    "",
    "Offline repriced slates with adjustment ON vs published probability (history legs).",
    "",
    calibrationTable((id) => on.picks.find((p) => p.id === id && p.absenceAdjusted)?.probability ?? beforeMap.get(id)),
    "",
    `Adjusted legs on ${DATE}: ${adjLegs.length}. Sample R1–R4: ${adjLegs.filter((p) => ["R1", "R2", "R3", "R4"].includes(playbookPlayFromLeg(p) ?? "")).map((p) => playerLastName(p.playerName)).join(", ") || "—"}`,
    "",
    mainBuilt ? "Main Play built with adjustment ON." : "**Worse / blocked:** Main Play failed — set `ABSENCE_PROJECTION_ADJUST_DEFAULT` to false.",
  ].join("\n");

  const store = process.env.ABSENCE_PROJECTION_STORE ?? "/cursor/stores/bc-f3b3ce37-9818-4106-8d90-a19aab7a539d/internal";
  fs.mkdirSync(store, { recursive: true });
  fs.writeFileSync(path.join(store, "absence-projection-2026-12-03.md"), projDoc);
  fs.writeFileSync(path.join(store, "absence-projection-calibration.md"), calDoc);
  console.log("wrote", store);
  console.log(mainBuilt ? "MAIN_OK" : "MAIN_FAIL");
}

main();