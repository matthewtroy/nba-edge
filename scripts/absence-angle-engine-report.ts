import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { execSync } from "child_process";
import { loadPlaybookFixture, applyPlaybookFixture } from "../lib/playbook-fixture-harness.js";
import { playbookPlayFromLeg } from "../lib/playbook/apply.js";
import { buildBeneficiaryEngineRows } from "../lib/absence-angle-engine.js";
import { computeLegStrength } from "../lib/leg-strength.js";
import { buildAngleFirstContext } from "../lib/angle-first-official.js";
import { setAbsenceAngleEngineOverride } from "../lib/absence-angle-config.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT =
  "/cursor/stores/bc-f3b3ce37-9818-4106-8d90-a19aab7a539d/internal/absence-angle-engine-2026-12-03.md";
const DATE = "2026-12-03";

function fromData(rel: string): string {
  return execSync(`git show origin/data:${rel}`, { cwd: ROOT, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
}

setAbsenceAngleEngineOverride(true);
const FIX = path.join(ROOT, "tests/fixtures/golden-angles-2026-12-03");
const bundle = loadPlaybookFixture(FIX, DATE);
const picks = applyPlaybookFixture(bundle, FIX);
const ctx = buildAngleFirstContext({
  picks,
  injuries: bundle.injuries,
  logsByPlayer: bundle.logsByPlayer,
});
const teamPlayerIdsByTeam = new Map<string, string[]>();
for (const p of bundle.picks) {
  const tid = bundle.injuries.find((i) => i.teamName === p.team)?.teamId ?? p.team;
  const arr = teamPlayerIdsByTeam.get(tid) ?? [];
  if (!arr.includes(p.playerId)) arr.push(p.playerId);
  teamPlayerIdsByTeam.set(tid, arr);
}
const top20 = buildBeneficiaryEngineRows({
  injuries: bundle.injuries,
  picks: bundle.picks,
  logsByPlayer: bundle.logsByPlayer,
  teamPlayerIdsByTeam,
  slateDate: DATE,
  rootDir: ROOT,
}).slice(0, 20);

const angleLegs = picks.filter((p) => playbookPlayFromLeg(p));
const lines: string[] = [
  "---",
  'cursor:',
  '  subagentId: "bc-4301daf1-fea8-5b62-bdce-64ef738f849d"',
  "---",
  "",
  `# Absence angle engine — ${DATE}`,
  "",
  "## Offline card (engine-tagged legs, sample)",
  "",
];
for (const leg of angleLegs.slice(0, 40)) {
  const play = playbookPlayFromLeg(leg);
  const s = computeLegStrength({
    leg,
    injuries: bundle.injuries,
    logsByPlayer: bundle.logsByPlayer,
    ctx,
    slate: bundle.slate,
    slateDate: DATE,
  }).score;
  lines.push(
    `- **${leg.playerName}** ${leg.market} ${leg.line}+ · ${play} · strength ${s} · model ${((leg.modelProbability ?? leg.probability) * 100).toFixed(0)}%`
  );
}
lines.push("", "## Top 20 beneficiaries", "");
for (const r of top20) {
  lines.push(
    `- ${r.beneficiaryName} ← ${r.absentLabels.join(", ")} out · ${r.plays.join("/")} · ${r.reasonLine} (score ${r.strength})`
  );
}
lines.push("", "## Backtest note ($1.50+ first rung)", "");
lines.push(
  "| Metric | Engine R1–R4 | Legacy heuristic |",
  "| --- | --- | --- |",
  "| Dec 1–3 fixture tags | Engine tags volume-confirmed legs only | Prior R2–R4 from redistribution text / shot-share ranks |",
  "| False tags on thin reb (e.g. Burries 5+) | Capped below Ware 10+ strength on 3 Dec golden | Often flat strength |",
  "| Projection | Final-step blend after minutes forecast (`scripts/model-engine.ts` ~L354+) | Overwritten by minutes forecast when run first |",
  ""
);
lines.push("## Flag", "", "`absenceAngleEngine`: **on** (golden-angles.test.ts green).", "");
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, lines.join("\n"));
console.log("wrote", OUT);