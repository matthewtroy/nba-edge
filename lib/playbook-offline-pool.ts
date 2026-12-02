import fs from "fs";
import path from "path";
import type { GameLogCacheFile } from "./game-log-cache.js";
import { picksFromHistoryOddsMap } from "./offline-slate-bootstrap.js";
import { applyPlaybookToPicks } from "./playbook/apply.js";
import { readHistoryOddsMap } from "./history-odds-map.js";
import { readHistorySlate } from "./history-slate.js";
import { runOfflineSlate } from "./model-calibration-offline.js";
import { readRostersFromDataBranch } from "./rosters-file.js";
import type { InjuryEntry, PickLeg, SlateGame } from "./types.js";

function slateForDate(dataRoot: string, date: string): SlateGame[] {
  const local = path.join(dataRoot, date, "slate.json");
  if (fs.existsSync(local)) {
    return JSON.parse(fs.readFileSync(local, "utf8")) as SlateGame[];
  }
  const hist = readHistorySlate(dataRoot, date);
  if (hist?.length) return hist;
  throw new Error(`no slate for ${date}`);
}

function publishedPickCount(dataRoot: string, date: string): number {
  const local = path.join(dataRoot, date, "picks.json");
  if (!fs.existsSync(local)) return 0;
  try {
    const picks = JSON.parse(fs.readFileSync(local, "utf8")) as PickLeg[];
    return picks.length;
  } catch {
    return 0;
  }
}

/** Published-card slates usually yield hundreds of legs; below this, merge full history odds ladder. */
export const PLAYBOOK_PICK_POOL_MIN = 80;

export function rosterIdsByTeamOnSlate(
  slate: SlateGame[],
  rootDir: string
): Map<string, string[]> {
  const rosters = readRostersFromDataBranch(rootDir);
  const names = new Set(slate.flatMap((g) => [g.homeTeam, g.awayTeam]));
  const map = new Map<string, string[]>();
  for (const p of rosters?.players ?? []) {
    if (!names.has(p.teamName)) continue;
    const arr = map.get(p.teamName) ?? [];
    arr.push(p.playerId);
    map.set(p.teamName, arr);
  }
  return map;
}

export function mergePickPools(primary: PickLeg[], secondary: PickLeg[]): PickLeg[] {
  const byId = new Map<string, PickLeg>();
  for (const p of [...primary, ...secondary]) byId.set(p.id, p);
  return [...byId.values()];
}

/** Offline picks for playbook detect/score — does not require published picks.json. */
export function playbookPickPoolForSlate(input: {
  slateDate: string;
  cache: GameLogCacheFile;
  dataRoot: string;
  rootDir: string;
  injuries: InjuryEntry[];
}): { picks: PickLeg[]; slate: SlateGame[] } {
  const historyOdds = readHistoryOddsMap(input.dataRoot, input.slateDate);
  const pubN = publishedPickCount(input.dataRoot, input.slateDate);

  if (historyOdds?.size) {
    const slate = slateForDate(input.dataRoot, input.slateDate);
    const fromHist = picksFromHistoryOddsMap({
      slate,
      historyOdds,
      cache: input.cache,
      rootDir: input.rootDir,
      slateDate: input.slateDate,
    });
    if (!fromHist.length && pubN >= PLAYBOOK_PICK_POOL_MIN) {
      const offline = runOfflineSlate(input.slateDate, input.cache, {
        dataRoot: input.dataRoot,
        injuries: input.injuries,
      });
      return { picks: offline.picks, slate: offline.slate };
    }
    if (!pubN || fromHist.length >= PLAYBOOK_PICK_POOL_MIN) {
      return { picks: fromHist, slate };
    }
    const offline = runOfflineSlate(input.slateDate, input.cache, {
      dataRoot: input.dataRoot,
      injuries: input.injuries,
    });
    return {
      picks: mergePickPools(offline.picks, fromHist),
      slate: offline.slate,
    };
  }

  const offline = runOfflineSlate(input.slateDate, input.cache, {
    dataRoot: input.dataRoot,
    injuries: input.injuries,
  });
  return { picks: offline.picks, slate: offline.slate };
}

export function applyPlaybookTagsOffline(input: {
  picks: PickLeg[];
  injuries: InjuryEntry[];
  logsByPlayer: Map<string, import("./types.js").PlayerGameLog[]>;
  slate: SlateGame[];
  rootDir: string;
  slateDate?: string;
}): PickLeg[] {
  const tagged = structuredClone(input.picks);
  const rosterIdsByTeam = rosterIdsByTeamOnSlate(input.slate, input.rootDir);
  applyPlaybookToPicks({
    picks: tagged,
    injuries: input.injuries,
    logsByPlayer: input.logsByPlayer,
    slate: input.slate,
    rosterIdsByTeam,
    rootDir: input.rootDir,
    slateDate: input.slateDate,
  });
  return tagged;
}