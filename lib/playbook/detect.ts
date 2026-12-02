import type { InjuryEntry, PickLeg, PlayerGameLog, SlateGame } from "../types.js";
import { isOutOrDoubtful } from "../injury-match.js";
import { logsForModelRates, perMinuteRates, projectedMinutes } from "../baseline.js";
import { detectReturningFromNotes } from "../player-eligibility.js";
import type { PlaybookPlayId, PlaybookSituation } from "./types.js";
import { minutesRampEvidence } from "../returning-minutes-ramp.js";
import { bestPlayForPick } from "./play-priority.js";
import { detectEngineAbsenceSituations } from "../absence-angle-engine.js";
import { absenceAngleEngineEnabled } from "../absence-angle-config.js";
import { legacyAbsencePlaybookSituations } from "./detect-legacy-absence.js";
function shotShare(logs: PlayerGameLog[]): number {
  const played = logsForModelRates(logs);
  if (!played.length) return 0;
  let num = 0;
  let den = 0;
  for (const g of played.slice(0, 12)) {
    const mins = Math.max(g.minutes, 0.5);
    const fga = g.fga ?? 0;
    const fta = g.fta ?? 0;
    num += (fga + 0.44 * fta) * mins;
    den += mins;
  }
  return den ? num / den : 0;
}

function rebPerMin(logs: PlayerGameLog[]): number {
  const r = perMinuteRates(logs);
  return r?.reb ?? 0;
}

function astPerMin(logs: PlayerGameLog[]): number {
  const r = perMinuteRates(logs);
  if (r?.ast != null) return r.ast;
  const played = logsForModelRates(logs);
  if (!played.length) return 0;
  let ast = 0;
  let mins = 0;
  for (const g of played) {
    mins += Math.max(g.minutes, 0.5);
    ast += g.ast ?? 0;
  }
  return mins ? ast / mins : 0;
}

function teamIdsOnSlate(slate: SlateGame[]): Map<string, string> {
  const m = new Map<string, string>();
  for (const g of slate) {
    m.set(g.homeTeam, g.homeTeamId);
    m.set(g.awayTeam, g.awayTeamId);
  }
  return m;
}

export function detectPlaybookSituations(input: {
  injuries: InjuryEntry[];
  picks: PickLeg[];
  logsByPlayer: Map<string, PlayerGameLog[]>;
  slate: SlateGame[];
  /** Slate roster ids by team — fills beneficiary ranks when LIVE picks.json is absent. */
  rosterIdsByTeam?: Map<string, string[]>;
  rootDir?: string;
  slateDate?: string;
}): PlaybookSituation[] {
  const out: PlaybookSituation[] = [];
  const teamNameToId = teamIdsOnSlate(input.slate);
  const outs = input.injuries.filter((i) => isOutOrDoubtful(i.status));
  function teamForInjury(inj: InjuryEntry): string {
    if (inj.teamName?.trim()) return inj.teamName;
    const byId = input.picks.find((p) => p.playerId === inj.playerId);
    if (byId?.team) return byId.team;
    const name = inj.playerName.toLowerCase();
    const byName = input.picks.find((p) => name.includes(p.playerName.split(" ").pop()?.toLowerCase() ?? ""));
    return byName?.team ?? "";
  }
  const picksByTeam = new Map<string, PickLeg[]>();
  for (const p of input.picks) {
    const arr = picksByTeam.get(p.team) ?? [];
    arr.push(p);
    picksByTeam.set(p.team, arr);
  }

  function teamOutsForPick(team: string): InjuryEntry[] {
    return outs.filter((inj) => teamForInjury(inj) === team);
  }

  const engineOn = absenceAngleEngineEnabled();
  if (engineOn) {
    out.push(
      ...detectEngineAbsenceSituations({
        injuries: input.injuries,
        picks: input.picks,
        logsByPlayer: input.logsByPlayer,
        slate: input.slate,
        rosterIdsByTeam: input.rosterIdsByTeam,
        rootDir: input.rootDir,
        slateDate: input.slateDate,
      })
    );
  } else {
    out.push(...legacyAbsencePlaybookSituations(input));
  }

  if (engineOn) {
    return dedupeSituations(out);
  }

  const teamIdByPlayer = new Map<string, string>();
  for (const p of input.picks) teamIdByPlayer.set(p.playerId, teamNameToId.get(p.team) ?? "");
  const returning = detectReturningFromNotes(
    input.injuries,
    input.logsByPlayer,
    teamIdByPlayer
  );
  for (const playerId of returning) {
    const logs = input.logsByPlayer.get(playerId) ?? [];
    const recent = logsForModelRates(logs);
    const gap =
      recent.length >= 2
        ? Math.max(0, daysBetween(recent[0]!.date, recent[1]!.date) - 1)
        : 0;
    if (gap < 5) continue;
    const name = input.picks.find((p) => p.playerId === playerId)?.playerName ?? playerId;
    const ramp = minutesRampEvidence(logs);
    const evidence = ramp ? [ramp.reasonLine] : ["minutes ramp / DD-TD watch"];
    out.push({
      play: "R6",
      team: input.picks.find((p) => p.playerId === playerId)?.team ?? "",
      headline: `${name} return (${gap}+ days between games)`,
      causePlayerIds: [playerId],
      beneficiaryPlayerIds: [playerId],
      evidence,
    });
  }

  for (const g of input.slate) {
    for (const [defTeam, offTeam] of [
      [g.homeTeam, g.awayTeam],
      [g.awayTeam, g.homeTeam],
    ] as const) {
      const oppOutBigs = outs.filter((i) => {
        if (i.teamName !== offTeam) return false;
        const logs = input.logsByPlayer.get(i.playerId) ?? [];
        return rebPerMin(logs) >= 0.12 && projectedMinutes(logsForModelRates(logs)) >= 15;
      }).length;
      if (oppOutBigs < 1) continue;
      const beneficiaries = (picksByTeam.get(defTeam) ?? [])
        .filter((p) => p.market === "reb" || p.market === "pts")
        .slice(0, 4)
        .map((p) => p.playerId);
      const hasPrimary = out.some(
        (s) =>
          (s.play === "R3" || s.play === "R2" || s.play === "R4" || s.play === "R1") &&
          s.beneficiaryPlayerIds.some((id) => beneficiaries.includes(id))
      );
      if (!hasPrimary || !beneficiaries.length) continue;
      out.push({
        play: "R7",
        team: defTeam,
        gameId: g.id,
        headline: `${offTeam} thin up front → ${defTeam} bigs`,
        causePlayerIds: [],
        beneficiaryPlayerIds: beneficiaries,
        evidence: [`opponent out bigs ${oppOutBigs}`],
      });
    }
  }

  return dedupeSituations(out);
}

function daysBetween(a: string, b: string): number {
  const t0 = Date.parse(a.slice(0, 10));
  const t1 = Date.parse(b.slice(0, 10));
  if (!Number.isFinite(t0) || !Number.isFinite(t1)) return 0;
  return Math.abs(Math.round((t0 - t1) / 86400000));
}

function dedupeSituations(rows: PlaybookSituation[]): PlaybookSituation[] {
  const seen = new Set<string>();
  const out: PlaybookSituation[] = [];
  for (const r of rows) {
    const key = `${r.play}|${r.team}|${r.headline}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(r);
  }
  return out;
}

export function playForPick(
  pick: PickLeg,
  situations: PlaybookSituation[]
): PlaybookPlayId | null {
  return bestPlayForPick(pick, situations)?.play ?? null;
}