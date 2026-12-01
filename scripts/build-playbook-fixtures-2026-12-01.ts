/**
 * Offline: copies trimmed slices from origin/data into tests/fixtures/playbook-2026-12-01/.
 * Run: npx tsx scripts/build-playbook-fixtures-2026-12-01.ts
 */
import { execSync } from "child_process";
import fs from "fs";
import path from "path";
import type { GameLogCacheFile, InjuryEntry, PickLeg, SlateGame } from "../lib/types.js";

const OUT = path.join(process.cwd(), "tests/fixtures/playbook-2026-12-01");
const DATE = "2026-12-01";

function gitJson<T>(ref: string): T {
  const raw = execSync(`git show ${ref}`, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  return JSON.parse(raw) as T;
}

function ensureDir(d: string) {
  fs.mkdirSync(d, { recursive: true });
}

function writeJson(p: string, data: unknown) {
  fs.writeFileSync(p, `${JSON.stringify(data, null, 2)}\n`);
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
  };
}

function gameIdsForPlayers(picks: PickLeg[], names: string[]): Set<string> {
  const ids = new Set<string>();
  for (const leg of picks) {
    if (names.some((n) => leg.playerName.includes(n))) ids.add(leg.gameId);
  }
  return ids;
}

function cacheSlice(
  cache: GameLogCacheFile,
  playerIds: Set<string>
): GameLogCacheFile {
  const out: GameLogCacheFile = {};
  for (const id of playerIds) {
    if (cache[id]) out[id] = cache[id];
  }
  return out;
}

function main() {
  const slate = gitJson<SlateGame[]>(`origin/data:public/data/${DATE}/slate.json`);
  const injuries = gitJson<InjuryEntry[]>(`origin/data:public/data/${DATE}/injuries.json`);
  const picks = gitJson<PickLeg[]>(`origin/data:public/data/${DATE}/picks.json`);
  const multis = gitJson(`origin/data:public/data/${DATE}/multis.json`);
  const cache = gitJson<GameLogCacheFile>("origin/data:public/data/game-log-cache.json");

  const focusNames = [
    "Kel'el Ware",
    "Isaiah Hartenstein",
    "Anthony Davis",
    "Walker Kessler",
    "Derik Queen",
    "Trae Young",
    "LeBron James",
    "Jeremiah Fears",
    "Tyler Herro",
    "Domantas Sabonis",
    "Kenrich Williams",
    "Julius Randle",
    "Myles Turner",
    "Moritz Wagner",
  ];
  const gameIds = gameIdsForPlayers(picks, focusNames);
  for (const g of slate) {
    if (/Spurs|Nuggets|Thunder|Clippers/i.test(`${g.homeTeam} ${g.awayTeam}`)) {
      gameIds.add(g.id);
    }
  }

  const slimPicks = picks.filter((p) => gameIds.has(p.gameId)).map(slimPick);
  const playerIds = new Set(slimPicks.map((p) => p.playerId));
  for (const inj of injuries) playerIds.add(inj.playerId);
  const slimInjuries = injuries.filter(
    (i) => gameIds.has(i.gameId ?? "") || playerIds.has(i.playerId)
  );
  const slimSlate = slate.filter((g) => gameIds.has(g.id));

  ensureDir(OUT);
  writeJson(path.join(OUT, "slate.json"), slimSlate);
  writeJson(path.join(OUT, "injuries.json"), slimInjuries);
  writeJson(path.join(OUT, "picks.json"), slimPicks);
  writeJson(path.join(OUT, "multis.json"), multis);
  writeJson(path.join(OUT, "game-log-cache.json"), cacheSlice(cache, playerIds));
  writeJson(path.join(OUT, "meta.json"), {
    source: `origin/data public/data/${DATE} + game-log-cache (trimmed)`,
    slateDate: DATE,
    gameIds: [...gameIds],
  });

  // Earlier slates (case l)
  const earlier = [
    { dir: "dosunmu-sabonis-2026-11-26", dataDir: "2026-11-26", players: ["Ayo Dosunmu", "Domantas Sabonis"] },
    { dir: "coward-2026-11-30", dataRef: "tests/fixtures/best-sgm-nov30/picks.json", players: ["Cedric Coward"] },
  ];
  for (const e of earlier) {
    const outDir = path.join(OUT, e.dir);
    ensureDir(outDir);
    if (e.dataDir) {
      const fullDir = path.join(process.cwd(), "tests/fixtures", e.dataDir);
      writeJson(path.join(outDir, "slate.json"), JSON.parse(fs.readFileSync(path.join(fullDir, "slate.json"), "utf8")));
      writeJson(path.join(outDir, "injuries.json"), JSON.parse(fs.readFileSync(path.join(fullDir, "injuries.json"), "utf8")));
      const all = JSON.parse(fs.readFileSync(path.join(fullDir, "picks.json"), "utf8")) as PickLeg[];
      const gameId = all.find((p) => e.players.some((n) => p.playerName === n))?.gameId;
      const subset = gameId ? all.filter((p) => p.gameId === gameId) : all.filter((p) => e.players.some((n) => p.playerName === n));
      writeJson(path.join(outDir, "picks.json"), subset.map(slimPick));
    }
  }

  console.log(`Wrote ${OUT} (${slimPicks.length} picks, ${slimSlate.length} games)`);
}

main();