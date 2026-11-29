/**
 * Restore specific multi types on the official card from a data-branch commit.
 * Keeps types not named in --types (e.g. longshot added later). Dedupes by type.
 */
import fs from "fs";
import path from "path";
import { execFileSync } from "child_process";
import { fileURLToPath } from "url";
import type { MultiBet, MultiType, PickLeg } from "../lib/types.js";
import type { OfficialCardFile } from "../lib/official-card-time.js";
import { dedupeMultisByType } from "../lib/fill-missing-multis.js";
import { loadDataIndexFile } from "../lib/index-guard.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const GIT_MAX = 64 * 1024 * 1024;

function gitShow(commit: string, rel: string): string {
  return execFileSync("git", ["show", `${commit}:${rel}`], {
    cwd: rootDir,
    encoding: "utf8",
    maxBuffer: GIT_MAX,
  });
}

function parseTypes(argv: string[]): MultiType[] {
  const i = argv.indexOf("--types");
  if (i < 0) return [];
  return argv[i + 1]?.split(",").map((s) => s.trim()) as MultiType[];
}

function parseCommit(argv: string[]): string {
  const fromEnv = process.env.RESTORE_CARD_FROM?.trim();
  if (fromEnv) return fromEnv;
  const i = argv.indexOf("--from");
  return i >= 0 ? (argv[i + 1] ?? "").trim() : "";
}

export function restoreCardBetsFromRef(opts: {
  commit: string;
  slateDate?: string;
  restoreTypes: MultiType[];
  rootDir?: string;
}): boolean {
  const root = opts.rootDir ?? rootDir;
  const dataRoot = path.join(root, "public/data");
  const index = loadDataIndexFile(dataRoot);
  const tip =
    opts.slateDate ??
    index?.dates.find((d) => d.status === "official")?.date ??
    index?.dates.find((d) => d.status === "draft")?.date;
  if (!tip) {
    console.error("restore-card: no official/draft slate in index");
    return false;
  }
  if (!opts.commit || opts.restoreTypes.length === 0) {
    console.error("restore-card: need commit and --types");
    return false;
  }

  const relOfficial = `public/data/${tip}/official-card.json`;
  const relMultis = `public/data/${tip}/multis.json`;
  const slateDir = path.join(dataRoot, tip);

  let sourceOfficial: OfficialCardFile;
  let sourceMultis: { bets: MultiBet[]; notBuilt: import("../lib/types.js").MultiNotBuilt[] };
  try {
    sourceOfficial = JSON.parse(gitShow(opts.commit, relOfficial)) as OfficialCardFile;
    sourceMultis = JSON.parse(gitShow(opts.commit, relMultis)) as typeof sourceMultis;
  } catch (e) {
    console.error(
      `restore-card: cannot read ${opts.commit} (${e instanceof Error ? e.message : e})`
    );
    return false;
  }

  const currentOfficial = JSON.parse(
    fs.readFileSync(path.join(slateDir, "official-card.json"), "utf8")
  ) as OfficialCardFile;
  const currentMultis = JSON.parse(
    fs.readFileSync(path.join(slateDir, "multis.json"), "utf8")
  ) as typeof sourceMultis;

  const restoreSet = new Set(opts.restoreTypes);
  const fromSource = (bets: MultiBet[]) =>
    dedupeMultisByType(bets.filter((b) => restoreSet.has(b.type)));
  const keepOther = (bets: MultiBet[]) => bets.filter((b) => !restoreSet.has(b.type));

  const mergedOfficialMultis = dedupeMultisByType([
    ...keepOther(currentOfficial.multis),
    ...fromSource(sourceOfficial.multis),
  ]);
  const mergedMultisBets = dedupeMultisByType([
    ...keepOther(currentMultis.bets),
    ...fromSource(sourceMultis.bets),
  ]);

  const restoredLabels = mergedOfficialMultis
    .filter((b) => restoreSet.has(b.type))
    .map((b) => b.type);
  console.log(
    `restore-card ${tip}: from ${opts.commit.slice(0, 7)} types [${opts.restoreTypes.join(", ")}] → restored [${restoredLabels.join(", ")}]`
  );
  console.log(
    `restore-card before official types: ${currentOfficial.multis.map((m) => m.type).join(", ")}`
  );
  console.log(
    `restore-card after official types: ${mergedOfficialMultis.map((m) => m.type).join(", ")}`
  );

  const notBuilt = currentMultis.notBuilt.filter((n) => !restoreSet.has(n.type));
  for (const n of sourceMultis.notBuilt) {
    if (restoreSet.has(n.type) && !mergedMultisBets.some((b) => b.type === n.type)) {
      notBuilt.push(n);
    }
  }

  const nextOfficial: OfficialCardFile = {
    ...currentOfficial,
    multis: mergedOfficialMultis,
    notBuilt,
  };
  fs.writeFileSync(path.join(slateDir, "official-card.json"), JSON.stringify(nextOfficial, null, 2));
  fs.writeFileSync(
    path.join(slateDir, "multis.json"),
    JSON.stringify({ bets: mergedMultisBets, notBuilt }, null, 2)
  );

  const picks = JSON.parse(
    fs.readFileSync(path.join(slateDir, "picks.json"), "utf8")
  ) as PickLeg[];
  console.log(`restore-card: ${mergedOfficialMultis.length} multis, ${picks.length} picks on disk`);
  return true;
}

if (process.argv[1]?.includes("restore-card-bets")) {
  execFileSync("git", ["fetch", "origin", "data:data"], { cwd: rootDir, stdio: "inherit" });
  const commit = parseCommit(process.argv);
  const types = parseTypes(process.argv);
  const slateI = process.argv.indexOf("--slate");
  const slateDate = slateI >= 0 ? process.argv[slateI + 1] : undefined;
  const ok = restoreCardBetsFromRef({ commit, restoreTypes: types, slateDate });
  if (!ok) process.exit(1);
  if (process.env.RESTORE_SETTLE === "1") {
    execFileSync("npx", ["tsx", "scripts/settle.ts"], {
      cwd: rootDir,
      stdio: "inherit",
      env: { ...process.env, SETTLE_DATA_RESTORED: "1" },
    });
  }
}