import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import {
  fillMissingMultisFromCache,
  loadMultisFile,
  writeMultisFile,
  dedupeMultisByType,
} from "../lib/fill-missing-multis.js";
import { loadOfficialCard } from "../lib/official-card.js";
import { appendFillMissingToOfficialCard } from "../lib/fill-missing-official-card.js";
import { logOfficialCard } from "../lib/official-card-log.js";
import type { DataIndexDateEntry } from "../lib/data-index.js";
import { loadDataIndexFile } from "../lib/index-guard.js";
import type { InjuryEntry, MetaJson, PickLeg, SlateGame } from "../lib/types.js";
import { slateFirstTipStarted } from "../lib/slate-started.js";
import type { MultiBet } from "../lib/types.js";
import { officialCardPrimaryBookie } from "../lib/official-leg-snapshot.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const outDir = path.join(rootDir, "public/data");

export function runFillMissingCard(opts?: {
  rootDir?: string;
  outDir?: string;
  slateDate?: string;
  now?: Date;
}): boolean {
  const dataRoot = opts?.outDir ?? outDir;
  const now = opts?.now ?? new Date();
  const index = loadDataIndexFile(dataRoot);
  const tip =
    opts?.slateDate ??
    index?.dates.find((d: DataIndexDateEntry) => d.status === "official")?.date ??
    index?.dates.find((d: DataIndexDateEntry) => d.status === "draft")?.date;
  if (!tip) {
    logOfficialCard("blocked", "fill_missing: no official/draft slate in index");
    return false;
  }
  const slateDir = path.join(dataRoot, tip);
  const slatePath = path.join(slateDir, "slate.json");
  const picksPath = path.join(slateDir, "picks.json");
  const metaPath = path.join(slateDir, "meta.json");
  const injPath = path.join(slateDir, "injuries.json");
  if (!fs.existsSync(slatePath) || !fs.existsSync(picksPath)) {
    logOfficialCard("blocked", `fill_missing: missing slate/picks under ${tip}`);
    return false;
  }
  const existing = loadOfficialCard(slateDir);
  const multisRaw = loadMultisFile(slateDir);
  if (!existing || !multisRaw) {
    logOfficialCard("blocked", `fill_missing: no official card or multis on ${tip}`);
    return false;
  }

  const lockedBets = dedupeMultisByType([...existing.multis]);
  const slate = JSON.parse(fs.readFileSync(slatePath, "utf8")) as SlateGame[];
  if (slateFirstTipStarted(slate, now)) {
    logOfficialCard("blocked", "fill_missing: slate tip already started");
    return false;
  }
  const picks = JSON.parse(fs.readFileSync(picksPath, "utf8")) as PickLeg[];
  const meta = (
    fs.existsSync(metaPath)
      ? JSON.parse(fs.readFileSync(metaPath, "utf8"))
      : { sources: {}, slateSize: slate.length }
  ) as MetaJson;
  const injuries = (
    fs.existsSync(injPath)
      ? JSON.parse(fs.readFileSync(injPath, "utf8"))
      : existing.injuries
  ) as InjuryEntry[];

  const multisBeforeBytes = fs.readFileSync(path.join(slateDir, "multis.json"));
  const officialBeforeBytes = fs.readFileSync(path.join(slateDir, "official-card.json"));

  const filled = fillMissingMultisFromCache({
    slateDir,
    slate,
    picks,
    lockedBets,
    existingNotBuilt: multisRaw.notBuilt,
  });
  if (!filled.addedTypes.length) {
    logOfficialCard("kept", `fill_missing: nothing to add on ${tip}`);
    return false;
  }

  const addedOnly = filled.bets.slice(lockedBets.length) as MultiBet[];
  writeMultisFile(slateDir, filled.bets, filled.notBuilt, lockedBets);

  appendFillMissingToOfficialCard({
    existing,
    slateDir,
    now,
    slate,
    picks,
    addedMultis: addedOnly,
    notBuilt: filled.notBuilt,
    injuries,
    meta,
  });

  const multisAfter = JSON.parse(fs.readFileSync(path.join(slateDir, "multis.json"), "utf8")) as {
    bets: MultiBet[];
  };
  const officialAfter = JSON.parse(
    fs.readFileSync(path.join(slateDir, "official-card.json"), "utf8")
  ) as { multis: MultiBet[]; lockedAt?: string; publishedAt?: string; republishedAt?: string };

  for (let i = 0; i < lockedBets.length; i++) {
    if (JSON.stringify(lockedBets[i]) !== JSON.stringify(multisAfter.bets[i])) {
      fs.writeFileSync(path.join(slateDir, "multis.json"), multisBeforeBytes);
      fs.writeFileSync(path.join(slateDir, "official-card.json"), officialBeforeBytes);
      throw new Error(`fill_missing: multis.json existing bet ${lockedBets[i].type} differed after write`);
    }
    if (JSON.stringify(lockedBets[i]) !== JSON.stringify(officialAfter.multis[i])) {
      fs.writeFileSync(path.join(slateDir, "multis.json"), multisBeforeBytes);
      fs.writeFileSync(path.join(slateDir, "official-card.json"), officialBeforeBytes);
      throw new Error(
        `fill_missing: official-card existing bet ${lockedBets[i].type} differed after write`
      );
    }
  }

  if (officialAfter.lockedAt !== existing.lockedAt) {
    throw new Error("fill_missing: lockedAt changed — abort");
  }
  if (officialAfter.publishedAt !== existing.publishedAt) {
    throw new Error("fill_missing: publishedAt changed — abort");
  }
  if (officialAfter.republishedAt !== existing.republishedAt) {
    throw new Error("fill_missing: republishedAt changed — abort");
  }

  meta.officialCard = {
    lockedAt: existing.lockedAt,
    publishedAt: existing.publishedAt ?? existing.lockedAt,
    republishedAt: existing.republishedAt,
    slateDate: tip,
    bookie: officialCardPrimaryBookie(officialAfter.multis) || existing.bookie,
  };
  fs.writeFileSync(metaPath, JSON.stringify(meta, null, 2));
  logOfficialCard("filled", `fill_missing ${tip} +[${filled.addedTypes.join(", ")}]`);
  return true;
}

if (process.argv[1]?.includes("fill-missing-card")) {
  try {
    const ok = runFillMissingCard();
    if (!ok) process.exit(0);
  } catch (e) {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  }
}