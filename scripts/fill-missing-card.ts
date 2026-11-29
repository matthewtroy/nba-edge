import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import {
  fillMissingMultisFromCache,
  loadMultisFile,
  writeMultisFile,
} from "../lib/fill-missing-multis.js";
import { loadOfficialCard, writeOfficialCard } from "../lib/official-card.js";
import { logOfficialCard } from "../lib/official-card-log.js";
import type { DataIndexDateEntry } from "../lib/data-index.js";
import { loadDataIndexFile } from "../lib/index-guard.js";
import type { InjuryEntry, MetaJson, PickLeg, SlateGame } from "../lib/types.js";
import { slateFirstTipStarted } from "../lib/slate-started.js";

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

  const filled = fillMissingMultisFromCache({
    slateDir,
    slate,
    picks,
    existingBets: multisRaw.bets,
    existingNotBuilt: multisRaw.notBuilt,
  });
  if (!filled.addedTypes.length) {
    logOfficialCard("kept", `fill_missing: nothing to add on ${tip}`);
    return false;
  }

  writeMultisFile(slateDir, filled.bets, filled.notBuilt);
  const republishedAt = now.toISOString();
  const official = writeOfficialCard(slateDir, {
    now,
    slate,
    multis: filled.bets,
    notBuilt: filled.notBuilt,
    injuries,
    meta,
    picks,
    republishedAt,
    preservePublishedAt: existing.publishedAt,
  });
  meta.officialCard = {
    lockedAt: official.lockedAt,
    publishedAt: official.publishedAt ?? official.lockedAt,
    republishedAt: official.republishedAt,
    slateDate: tip,
    bookie: official.bookie,
  };
  fs.writeFileSync(metaPath, JSON.stringify(meta, null, 2));
  logOfficialCard(
    "republished",
    `fill_missing ${tip} +[${filled.addedTypes.join(", ")}]`
  );
  return true;
}

if (process.argv[1]?.includes("fill-missing-card")) {
  const ok = runFillMissingCard();
  if (!ok) process.exit(0);
}