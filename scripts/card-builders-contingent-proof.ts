/**
 * Offline card builder proof (live data branch snapshot).
 * Usage: git fetch origin data && npx tsx scripts/card-builders-contingent-proof.ts [--date 2026-12-08]
 */
import fs from "fs";
import path from "path";
import { execSync } from "child_process";
import { buildMultis } from "../lib/multis.js";
import { buildAngleFirstContext } from "../lib/angle-first-official.js";
import { gateAllMultis } from "../lib/multi-gate.js";
import type { InjuryEntry, PickLeg, PlayerGameLog, SlateGame } from "../lib/types.js";
import type { GameLogCacheFile } from "../lib/game-log-cache.js";

function proofDate(argv: string[]): string {
  const eq = argv.find((a) => a.startsWith("--date="));
  if (eq) return eq.slice("--date=".length);
  const i = argv.indexOf("--date");
  if (i >= 0 && argv[i + 1] && !argv[i + 1]!.startsWith("-")) return argv[i + 1]!;
  return "2026-12-08";
}
const date = proofDate(process.argv);

function fromData(rel: string): string {
  return execSync(`git show origin/data:${rel}`, {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
}

function loadJson<T>(rel: string): T {
  return JSON.parse(fromData(rel)) as T;
}

function logsFromCache(cache: GameLogCacheFile): Map<string, PlayerGameLog[]> {
  const m = new Map<string, PlayerGameLog[]>();
  if (cache.players) {
    for (const [k, v] of Object.entries(cache.players)) {
      m.set(k, v);
    }
  }
  return m;
}

function formatMulti(
  multi: import("../lib/types.js").MultiBet,
  picks: Map<string, PickLeg>
): string {
  const legs = multi.legs
    .map((id) => picks.get(id))
    .filter(Boolean)
    .map((l) => `${l!.playerName} ${l!.market} ${l!.line}+`);
  const book = multi.buildBookie ?? multi.bestBookie ?? "—";
  const total = multi.buildBookieTotal ?? multi.bestBookieTotal ?? 0;
  const variant = multi.variant ? ` (${multi.variant})` : "";
  return `${multi.type}${variant}: ${legs.join(", ")} @ ${book} $${total.toFixed(2)} — ${multi.summary}`;
}

function main(): void {
  execSync("git fetch origin data", { stdio: "pipe" });
  const slate = loadJson<SlateGame[]>(`public/data/${date}/slate.json`);
  const picks = loadJson<PickLeg[]>(`public/data/${date}/picks.json`);
  const injuries = loadJson<InjuryEntry[]>(`public/data/${date}/injuries.json`);
  const cache = loadJson<GameLogCacheFile>("public/data/game-log-cache.json");
  const logs = logsFromCache(cache);
  const ctx = buildAngleFirstContext({ picks, injuries, logsByPlayer: logs });
  const built = buildMultis(picks, slate.length, 300, 0.08, [], logs, slate, ctx);
  const pmap = new Map(picks.map((p) => [p.id, p]));
  const gated = gateAllMultis(built.bets, pmap, picks);

  const lines: string[] = [
    "---",
    'cursor:',
    '  subagentId: "bc-ecd9491e-e274-554b-bd46-f22f7fe53b00"',
    "---",
    "",
    `# Card builders + contingent proof — ${date}`,
    "",
    `Slate: ${slate.length} games · picks ${picks.length}`,
    "",
    "## Built cards",
    "",
  ];

  const types = [
    "mainPlay",
    "doubleUp",
    "booster",
    "crossGameSgm",
    "boostSgm",
    "q1Multi",
    "longshot",
  ] as const;

  for (const t of types) {
    const rows = built.bets.filter((b) => b.type === t);
    if (!rows.length) {
      const nb = built.notBuilt.find((n) => n.type === t && !n.variant);
      const nbVariants = built.notBuilt.filter((n) => n.type === t);
      if (nb) {
        lines.push(`### ${t}`, "", `**Not built:** ${nb.reason}`, "");
      } else if (nbVariants.length) {
        lines.push(`### ${t}`, "");
        for (const n of nbVariants) {
          lines.push(`- **Not built**${n.variant ? ` (${n.variant})` : ""}: ${n.reason}`);
        }
        lines.push("");
      } else {
        lines.push(`### ${t}`, "", "_No card, no notBuilt row_", "");
      }
      continue;
    }
    lines.push(`### ${t}`, "");
    for (const m of rows) {
      lines.push(`- ${formatMulti(m, pmap)}`);
    }
    lines.push("");
  }

  if (gated.dropped.length) {
    lines.push("## Gate drops (post-build)", "");
    for (const m of gated.dropped) {
      lines.push(`- ${m.type}${m.variant ? ` (${m.variant})` : ""}: ${m.legs.length} legs`);
    }
    lines.push("");
  }

  const outPath =
    "/cursor/stores/bc-f3b3ce37-9818-4106-8d90-a19aab7a539d/internal/card-builders-contingent-proof.md";
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, lines.join("\n"));
  console.log(lines.join("\n"));
  console.log(`\nWrote ${outPath}`);
}

main();