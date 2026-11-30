import fs from "fs";
import path from "path";
import { atomicWriteJsonSync } from "./atomic-json.js";
import { tryFromDataBranch } from "./backtest-data-read.js";
import { normalizePlayerName } from "./player-names.js";
import type { SlateGame } from "./types.js";

export type SlateRosterPlayer = {
  teamId: string;
  teamName: string;
  playerId: string;
  playerName: string;
};

export type SlateRosterIndexFile = {
  updatedAt: string;
  players: SlateRosterPlayer[];
};

export function rosterIndexRelPath(slateYmd: string): string {
  return path.posix.join("history", slateYmd, "roster-index.json");
}

export function rosterIndexAbsPath(dataRoot: string, slateYmd: string): string {
  return path.join(dataRoot, rosterIndexRelPath(slateYmd));
}

export function writeSlateRosterIndex(
  dataRoot: string,
  slateYmd: string,
  players: SlateRosterPlayer[]
): string {
  const p = rosterIndexAbsPath(dataRoot, slateYmd);
  const file: SlateRosterIndexFile = { updatedAt: new Date().toISOString(), players };
  atomicWriteJsonSync(p, file);
  return p;
}

export function loadSlateRosterIndex(
  dataRoot: string,
  slateYmd: string
): SlateRosterIndexFile | null {
  const p = rosterIndexAbsPath(dataRoot, slateYmd);
  if (fs.existsSync(p)) {
    try {
      return JSON.parse(fs.readFileSync(p, "utf8")) as SlateRosterIndexFile;
    } catch {
      return null;
    }
  }
  const branch = tryFromDataBranch(`public/data/${rosterIndexRelPath(slateYmd)}`);
  if (!branch) return null;
  try {
    return JSON.parse(branch) as SlateRosterIndexFile;
  } catch {
    return null;
  }
}

export function playerTeamLookupFromSlateIndex(
  index: SlateRosterIndexFile | null,
  games: SlateGame[]
): Map<string, { teamId: string; teamName: string; playerId?: string }> {
  const lookup = new Map<string, { teamId: string; teamName: string; playerId?: string }>();
  if (!index?.players?.length) return lookup;
  const teamNames = new Map<string, string>();
  for (const g of games) {
    teamNames.set(g.homeTeamId, g.homeTeam);
    teamNames.set(g.awayTeamId, g.awayTeam);
  }
  for (const row of index.players) {
    const teamName = teamNames.get(row.teamId) ?? row.teamName;
    lookup.set(normalizePlayerName(row.playerName), {
      teamId: row.teamId,
      teamName,
      playerId: row.playerId,
    });
  }
  return lookup;
}