/**
 * Data-branch repair: restore 2026-12-06 picks/multis/prices from the ~12:10am Sydney publish
 * snapshot; keep official-card.json exactly as on origin/data.
 */
import fs from "fs";
import path from "path";
import { execFileSync } from "child_process";
import { fileURLToPath } from "url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SLATE = "2026-12-06";
/** `origin/data` commit with 382 priced legs at publish (~12:10am Sydney). */
const GOOD_STATE_COMMIT = "6d3896fb";
const OFFICIAL_REL = `public/data/${SLATE}/official-card.json`;
const GIT_MAX_BUFFER = 64 * 1024 * 1024;

function gitShow(commit: string, rel: string): Buffer {
  return execFileSync("git", ["show", `${commit}:${rel}`], {
    cwd: ROOT,
    stdio: ["ignore", "pipe", "pipe"],
    maxBuffer: GIT_MAX_BUFFER,
  });
}

function writeFromRef(commit: string, rel: string, out: string): void {
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, gitShow(commit, rel));
}

function countPriced(picksPath: string): number {
  const picks = JSON.parse(fs.readFileSync(picksPath, "utf8")) as {
    bestPrice?: number;
    bookiePrices?: Record<string, number>;
  }[];
  return picks.filter(
    (p) =>
      (p.bestPrice ?? 0) > 1 ||
      (p.bookiePrices && Object.values(p.bookiePrices).some((v) => (v ?? 0) > 1))
  ).length;
}

execFileSync("git", ["fetch", "origin", "data:data"], { cwd: ROOT, stdio: "inherit" });

const officialBefore = gitShow("origin/data", OFFICIAL_REL);
const slateDir = path.join(ROOT, "public/data", SLATE);
fs.mkdirSync(slateDir, { recursive: true });
fs.writeFileSync(path.join(ROOT, OFFICIAL_REL), officialBefore);

for (const name of [
  "picks.json",
  "multis.json",
  "meta.json",
  "injuries.json",
  "odds-coverage.json",
  "slate.json",
] as const) {
  writeFromRef(
    GOOD_STATE_COMMIT,
    `public/data/${SLATE}/${name}`,
    path.join(slateDir, name)
  );
}

writeFromRef(GOOD_STATE_COMMIT, "public/data/odds-cache.json", path.join(ROOT, "public/data/odds-cache.json"));

const officialAfterRestore = fs.readFileSync(path.join(ROOT, OFFICIAL_REL));
if (!officialAfterRestore.equals(officialBefore)) {
  console.error("repair: official-card.json mutated during restore");
  process.exit(1);
}

const priced = countPriced(path.join(slateDir, "picks.json"));
const cache = JSON.parse(
  fs.readFileSync(path.join(ROOT, "public/data/odds-cache.json"), "utf8")
) as { oddsMap?: Record<string, unknown> };
const cacheKeys = Object.keys(cache.oddsMap ?? {}).length;
console.log(
  `repair: ${SLATE} from ${GOOD_STATE_COMMIT} · ${priced} priced legs · oddsMap ${cacheKeys} keys · official pinned`
);

if (priced < 200 || cacheKeys < 1000) {
  console.error(`repair: sanity failed — priced=${priced} cacheKeys=${cacheKeys}`);
  process.exit(1);
}

const persistOut = execFileSync("bash", ["scripts/persist-data-branch.sh"], {
  cwd: ROOT,
  encoding: "utf8",
  env: { ...process.env, PIPELINE_FORCE_ODDS: "0" },
});
console.log(persistOut.trim());
if (!/persist data branch: pushed/.test(persistOut)) {
  console.error("repair: persist did not push — aborting");
  process.exit(1);
}
console.log("repair: pushed origin/data");