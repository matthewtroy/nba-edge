/**
 * ESPN-only check of usage-redistribution beneficiaries.
 * Does not call the Odds API.
 *
 *   npx tsx scripts/usage-redistribution-live.ts
 */
import { fetchLeagueInjuries, fetchPlayerGameLog, fetchRoster } from "./fetch/espn.js";
import { parseEspnLeagueInjuries, parseGameLogsFromEspn } from "./espn-parse.js";
import { mapPool } from "./lib/concurrency.js";
import { usageRedistributionForInjury } from "../lib/absence-angle-engine.js";
import type { InjuryEntry, PlayerGameLog } from "../lib/types.js";

const TARGETS = ["Cade Cunningham", "Jaylen Brown", "Damian Lillard"];

type Athlete = {
  id: string;
  name: string;
  position: string;
};

/** ESPN splits one season across month categories. The parser reads the first. */
function flattenRegularSeason(raw: unknown): unknown {
  const data = structuredClone(raw) as {
    seasonTypes?: {
      displayName?: string;
      categories?: { events?: unknown[] }[];
    }[];
  };
  for (const season of data.seasonTypes ?? []) {
    if (!String(season.displayName ?? "").toLowerCase().includes("regular")) continue;
    const categories = season.categories ?? [];
    const events = categories.flatMap((category) => category.events ?? []);
    if (categories[0]) categories[0].events = events;
  }
  return data;
}

function athletesFromRoster(raw: unknown): Athlete[] {
  const data = raw as {
    athletes?: {
      id?: string;
      displayName?: string;
      fullName?: string;
      position?: { abbreviation?: string };
      items?: {
        id?: string;
        displayName?: string;
        fullName?: string;
        position?: { abbreviation?: string };
      }[];
    }[];
  };
  const out: Athlete[] = [];
  for (const group of data.athletes ?? []) {
    const rows = group.items?.length ? group.items : [group];
    for (const row of rows) {
      if (!row.id) continue;
      out.push({
        id: row.id,
        name: row.displayName ?? row.fullName ?? row.id,
        position: row.position?.abbreviation ?? group.position?.abbreviation ?? "",
      });
    }
  }
  return out;
}

async function main(): Promise<void> {
  const rawInj = await fetchLeagueInjuries();
  const injuries = parseEspnLeagueInjuries(rawInj, new Map());
  const byName = new Map(injuries.map((row) => [row.playerName, row]));

  const rosters = await mapPool(
    Array.from({ length: 30 }, (_, index) => String(index + 1)),
    4,
    async (teamId) => {
      try {
        const raw = await fetchRoster(teamId);
        const teamName =
          (raw as { team?: { displayName?: string } }).team?.displayName ?? teamId;
        return { teamId, teamName, athletes: athletesFromRoster(raw) };
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        console.log(`roster ${teamId} failed: ${message}`);
        return { teamId, teamName: teamId, athletes: [] as Athlete[] };
      }
    }
  );

  for (const target of TARGETS) {
    const roster = rosters.find((row) => row.athletes.some((athlete) => athlete.name === target));
    const athlete = roster?.athletes.find((row) => row.name === target);
    if (!roster || !athlete) {
      console.log(`\n${target}: not found on an ESPN roster`);
      continue;
    }
    const listed = byName.get(target);
    console.log(`\n${target} · ${roster.teamName} · ESPN status ${listed?.status ?? "not on the injury list"}`);
    const logsByPlayer = new Map<string, PlayerGameLog[]>();
    const nameByPlayer = new Map<string, string>();
    const positionByPlayer = new Map<string, string>();
    await mapPool(roster.athletes, 6, async (mate) => {
      try {
        const raw = await fetchPlayerGameLog(mate.id);
        const logs = parseGameLogsFromEspn(flattenRegularSeason(raw), "", roster.teamId);
        logsByPlayer.set(mate.id, logs);
        nameByPlayer.set(mate.id, mate.name);
        if (mate.position) positionByPlayer.set(mate.id, mate.position);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        console.log(`  log ${mate.name} failed: ${message}`);
      }
    });
    console.log(`  logs ${logsByPlayer.get(athlete.id)?.length ?? 0} for ${target}`);

    const base: InjuryEntry = {
      ...(listed ?? {
        playerId: athlete.id,
        playerName: target,
        teamId: roster.teamId,
        teamName: roster.teamName,
        gameId: "",
        status: "Available",
        source: "ESPN",
        updatedAt: new Date().toISOString(),
      }),
      playerId: athlete.id,
      playerName: target,
      teamId: roster.teamId,
      teamName: roster.teamName,
    };
    const teamInjuries = injuries
      .filter((row) => row.teamId === roster.teamId)
      .map((row) => {
        const mate = roster.athletes.find((person) => person.name === row.playerName);
        return mate ? { ...row, playerId: mate.id } : row;
      });
    const passes: { label: string; injury: InjuryEntry }[] = [];
    if (base.status === "Out" || base.status === "Doubtful" || base.status === "Questionable") {
      passes.push({ label: "listed", injury: base });
    }
    passes.push({ label: "if out tonight", injury: { ...base, status: "Out" } });

    for (const pass of passes) {
      const result = usageRedistributionForInjury(pass.injury, {
        injuries: teamInjuries.some((row) => row.playerId === athlete.id)
          ? teamInjuries.map((row) => (row.playerId === athlete.id ? pass.injury : row))
          : [...teamInjuries, pass.injury],
        logsByPlayer,
        teamPlayerIds: roster.athletes.map((row) => row.id),
        nameByPlayer,
        positionByPlayer,
      });
      console.log(
        `  ${pass.label}: share ${result ? Math.round(result.usageShare * 100) : "n/a"}%` +
          ` starter ${result?.starter ?? false}` +
          ` missed ${result?.missedGames ?? "n/a"}` +
          ` other high-usage out ${result?.otherHighUsageOut ?? false}`
      );
      if (!result) {
        console.log("  no estimate (thin logs or status skipped)");
        continue;
      }
      if (!result.beneficiaries.length) console.log(`  ${result.emptyLine ?? "no beneficiary"}`);
      for (const row of result.beneficiaries) console.log(`  - ${row.line}`);
      if (result.warning) console.log(result.warning);
    }
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
