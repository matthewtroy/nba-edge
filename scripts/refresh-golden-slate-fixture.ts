#!/usr/bin/env npx tsx
/**
 * DELIBERATE REFRESH ONLY — rebuild tests/fixtures/golden/2026-12-11 from origin/data.
 *
 * Run manually when a published green pipeline slate should become the new golden baseline
 * (e.g. after verifying Actions metrics on a full 13-game publish). Never run from CI.
 *
 *   git fetch origin data
 *   npx tsx scripts/refresh-golden-slate-fixture.ts
 */
import { execSync } from "child_process";
import fs from "fs";
import path from "path";
import type { GameLogCacheFile, InjuryEntry, PickLeg, SlateGame } from "../lib/types.js";
import type { RostersFile } from "../lib/rosters-file.js";
import {
  GOLDEN_FIXTURE_SUBDIR,
  GOLDEN_SLATE_DATE,
  GOLDEN_SOURCE_ACTIONS_RUN,
  goldenDataRoot,
} from "../lib/golden-slate-paths.js";

const DATA_REF = "origin/data";

function gitJson<T>(rel: string): T {
  const raw = execSync(`git show ${DATA_REF}:public/data/${rel}`, {
    encoding: "utf8",
    maxBuffer: 96 * 1024 * 1024,
  });
  return JSON.parse(raw) as T;
}

function gitRaw(rel: string): string {
  return execSync(`git show ${DATA_REF}:public/data/${rel}`, {
    encoding: "utf8",
    maxBuffer: 96 * 1024 * 1024,
  });
}

function writeJson(p: string, data: unknown): void {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, `${JSON.stringify(data)}\n`);
}

function slimPick(leg: PickLeg): PickLeg {
  const {
    id,
    gameId,
    team,
    opponent,
    playerId,
    playerName,
    market,
    line,
    probability,
    modelProbability,
    fairPrice,
    takeAt,
    bestPrice,
    bestBookie,
    tags,
    reasons,
    reasonLine,
    adminNotes,
    starterEligible,
    blowoutRisk,
    bookiePrices,
    oddsPulledAt,
    l10BandClampDriven,
    formGuardExcluded,
  } = leg;
  return {
    id,
    gameId,
    team,
    opponent,
    playerId,
    playerName,
    headshotUrl: "",
    market,
    line,
    probability,
    modelProbability,
    fairPrice,
    takeAt,
    bestPrice,
    bestBookie,
    bookiePrices,
    tags,
    reasons,
    reasonLine,
    adminNotes,
    starterEligible,
    blowoutRisk,
    oddsPulledAt,
    ...(l10BandClampDriven ? { l10BandClampDriven: true } : {}),
    ...(formGuardExcluded ? { formGuardExcluded: true } : {}),
  };
}

function rosterPlayerIdsForSlate(
  slate: SlateGame[],
  rosters: RostersFile,
  picks: PickLeg[],
  injuries: InjuryEntry[]
): Set<string> {
  const teamNames = new Set(slate.flatMap((g) => [g.homeTeam, g.awayTeam]));
  const ids = new Set<string>();
  for (const p of rosters.players) {
    if (teamNames.has(p.teamName)) ids.add(p.playerId);
  }
  for (const p of picks) ids.add(p.playerId);
  for (const inj of injuries) {
    if (inj.playerId) ids.add(inj.playerId);
  }
  return ids;
}

function cacheSlice(cache: GameLogCacheFile, playerIds: Set<string>): GameLogCacheFile {
  const out: GameLogCacheFile = {};
  for (const id of playerIds) {
    if (cache[id]) out[id] = cache[id];
  }
  return out;
}

function slimRosters(slate: SlateGame[], rosters: RostersFile): RostersFile {
  const teamNames = new Set(slate.flatMap((g) => [g.homeTeam, g.awayTeam]));
  return {
    updatedAt: rosters.updatedAt,
    slateDate: GOLDEN_SLATE_DATE,
    players: rosters.players.filter((p) => teamNames.has(p.teamName)),
  };
}

function main(): void {
  try {
    execSync("git fetch origin data", { stdio: "inherit" });
  } catch {
    console.warn("refresh-golden: fetch origin data failed — using local ref");
  }

  const slate = gitJson<SlateGame[]>(`${GOLDEN_SLATE_DATE}/slate.json`);
  const injuries = gitJson<InjuryEntry[]>(`${GOLDEN_SLATE_DATE}/injuries.json`);
  const picks = gitJson<PickLeg[]>(`${GOLDEN_SLATE_DATE}/picks.json`).map(slimPick);
  const cache = gitJson<GameLogCacheFile>("game-log-cache.json");
  const rosters = gitJson<RostersFile>("rosters.json");
  const playerIds = rosterPlayerIdsForSlate(slate, rosters, picks, injuries);
  const dataRoot = goldenDataRoot(GOLDEN_FIXTURE_SUBDIR);

  const slateDir = path.join(dataRoot, GOLDEN_SLATE_DATE);
  writeJson(path.join(slateDir, "slate.json"), slate);
  writeJson(path.join(slateDir, "injuries.json"), injuries);
  writeJson(path.join(slateDir, "picks.json"), picks);
  writeJson(path.join(dataRoot, "game-log-cache.json"), cacheSlice(cache, playerIds));
  writeJson(path.join(dataRoot, "rosters.json"), slimRosters(slate, rosters));

  try {
    const tracking = gitRaw(`tracking/${GOLDEN_SLATE_DATE}.json`);
    const trackingDir = path.join(dataRoot, "tracking");
    fs.mkdirSync(trackingDir, { recursive: true });
    fs.writeFileSync(path.join(trackingDir, `${GOLDEN_SLATE_DATE}.json`), tracking);
  } catch {
    console.warn(`refresh-golden: no tracking/${GOLDEN_SLATE_DATE}.json on data branch`);
  }

  const readme = `# Golden slate fixture (${GOLDEN_SLATE_DATE})

Offline regression snapshot from \`${DATA_REF}\` (green Actions run ${GOLDEN_SOURCE_ACTIONS_RUN}, 13 games).

**Do not auto-refresh.** Regenerate only with:

\`\`\`bash
npx tsx scripts/refresh-golden-slate-fixture.ts
\`\`\`

Run \`npx tsx scripts/golden-slate.ts\` or \`npm test\` (golden-slate test) against this folder.
`;
  fs.mkdirSync(GOLDEN_FIXTURE_SUBDIR, { recursive: true });
  fs.writeFileSync(path.join(GOLDEN_FIXTURE_SUBDIR, "README.md"), readme);

  writeJson(path.join(GOLDEN_FIXTURE_SUBDIR, "meta.json"), {
    slateDate: GOLDEN_SLATE_DATE,
    games: slate.length,
    picks: picks.length,
    cachePlayers: playerIds.size,
    source: `${DATA_REF} @ refresh time`,
    actionsRun: GOLDEN_SOURCE_ACTIONS_RUN,
    refreshedAt: new Date().toISOString(),
  });

  console.log(
    `refresh-golden OK: ${GOLDEN_FIXTURE_SUBDIR} (${slate.length} games, ${picks.length} picks, ${playerIds.size} cache players)`
  );
}

main();