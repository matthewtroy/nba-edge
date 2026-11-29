import fs from "fs";
import path from "path";
import { execFileSync } from "child_process";
import type { InjuryEntry, InjuryStatus } from "./types.js";
import { normalizePlayerName } from "./player-names.js";
import { buildRosterIndex, type RosterIndex } from "./injury-match.js";

export interface RosterPlayer {
  playerId: string;
  name: string;
  teamId: string;
  teamName: string;
  position: string;
  status: InjuryStatus | "Active";
}

export interface RostersFile {
  updatedAt: string;
  slateDate?: string;
  players: RosterPlayer[];
}

export const ROSTERS_JSON = "rosters.json";

export type EspnRosterAthlete = {
  id: string;
  displayName?: string;
  fullName?: string;
  position?: { abbreviation?: string };
};

export function playersFromEspnRosters(
  fetched: { teamId: string; teamName: string; athletes: EspnRosterAthlete[] }[],
  injuries?: InjuryEntry[]
): RosterPlayer[] {
  const statusById = new Map<string, InjuryStatus>();
  for (const inj of injuries ?? []) {
    if (inj.playerId) statusById.set(inj.playerId, inj.status);
  }
  const out: RosterPlayer[] = [];
  for (const team of fetched) {
    for (const a of team.athletes) {
      const name = a.displayName ?? a.fullName ?? "";
      if (!name) continue;
      out.push({
        playerId: a.id,
        name,
        teamId: team.teamId,
        teamName: team.teamName,
        position: a.position?.abbreviation ?? "G",
        status: statusById.get(a.id) ?? "Active",
      });
    }
  }
  return out;
}

export function writeRostersFile(outDir: string, file: RostersFile): void {
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, ROSTERS_JSON), JSON.stringify(file, null, 2));
}

export function readRostersFile(outDir: string): RostersFile | null {
  const p = path.join(outDir, ROSTERS_JSON);
  if (!fs.existsSync(p)) return null;
  try {
    return JSON.parse(fs.readFileSync(p, "utf8")) as RostersFile;
  } catch {
    return null;
  }
}

export function readRostersFromDataBranch(rootDir: string): RostersFile | null {
  try {
    const raw = execFileSync("git", ["show", "origin/data:public/data/rosters.json"], {
      cwd: rootDir,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
      maxBuffer: 32 * 1024 * 1024,
    });
    return JSON.parse(raw) as RostersFile;
  } catch {
    return null;
  }
}

export function rosterIndexFromFile(file: RostersFile | null | undefined): RosterIndex {
  if (!file?.players?.length) {
    return buildRosterIndex([]);
  }
  const byTeam = new Map<string, { id: string; name: string }[]>();
  for (const p of file.players) {
    const arr = byTeam.get(p.teamId) ?? [];
    arr.push({ id: p.playerId, name: p.name });
    byTeam.set(p.teamId, arr);
  }
  return buildRosterIndex(
    [...byTeam.entries()].map(([teamId, athletes]) => ({ teamId, athletes }))
  );
}

export function rosterPlayerById(
  file: RostersFile | null | undefined,
  playerId: string
): RosterPlayer | undefined {
  return file?.players.find((p) => p.playerId === playerId);
}

export function rosterPlayersForTeam(
  file: RostersFile | null | undefined,
  teamId: string
): RosterPlayer[] {
  if (!file) return [];
  return file.players.filter((p) => p.teamId === teamId);
}

export function enrichInjuriesWithRoster(
  injuries: InjuryEntry[],
  file: RostersFile | null | undefined,
  unmatchedLog: string[] = []
): InjuryEntry[] {
  if (!file) return injuries;
  const index = rosterIndexFromFile(file);
  return injuries
    .map((inj) => {
      const resolvedId = index.byId.has(inj.playerId)
        ? inj.playerId
        : index.idByTeamName.get(`${inj.teamId}|${normalizePlayerName(inj.playerName)}`) ??
          index.idByName.get(normalizePlayerName(inj.playerName));
      if (!resolvedId) {
        unmatchedLog.push(`injury: roster miss ${inj.playerName} (${inj.teamId})`);
        return inj;
      }
      const row = file.players.find((p) => p.playerId === resolvedId);
      return {
        ...inj,
        playerId: resolvedId,
        teamId: row?.teamId ?? inj.teamId,
        teamName: row?.teamName ?? inj.teamName,
      };
    })
    .filter(Boolean) as InjuryEntry[];
}