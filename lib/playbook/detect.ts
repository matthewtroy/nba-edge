import type { InjuryEntry, PickLeg, PlayerGameLog, SlateGame } from "../types.js";
import { isOutOrDoubtful } from "../injury-match.js";
import { isInjuryRedistributionReason } from "../injury-reason.js";
import { normalizeLegReasons } from "../leg-reason-types.js";
import { logsForModelRates, perMinuteRates, projectedMinutes } from "../baseline.js";
import { detectReturningFromNotes } from "../player-eligibility.js";
import { teammateReturnProbability } from "../role-risk.js";
import type { PlaybookPlayId, PlaybookSituation } from "./types.js";
import { minutesRampEvidence } from "../returning-minutes-ramp.js";
import { qualifiesStarter } from "../starter-eligibility.js";
import { bestPlayForPick } from "./play-priority.js";
import { isNewAbsenceForBeneficiary } from "../absence-baked.js";
import { playbookAbsenceIsNewForBeneficiary } from "./new-absence.js";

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

  function redistributionIsNewForPick(pick: PickLeg): boolean {
    const benLogs = input.logsByPlayer.get(pick.playerId) ?? [];
    return teamOutsForPick(pick.team).some((inj) =>
      playbookAbsenceIsNewForBeneficiary(
        input.logsByPlayer.get(inj.playerId) ?? [],
        benLogs
      )
    );
  }

  for (const pick of input.picks) {
    if (pick.market.startsWith("q1")) continue;
    const reasons = normalizeLegReasons(pick.reasons);
    if (
      !reasons.some((r) =>
        isInjuryRedistributionReason(typeof r === "string" ? r : r.text ?? "")
      )
    ) {
      continue;
    }
    const play =
      pick.market === "reb"
        ? "R2"
        : pick.market === "ast"
          ? "R4"
          : pick.market === "3pm" || pick.market === "pts"
            ? "R3"
            : null;
    if (!play) continue;
    if (!redistributionIsNewForPick(pick)) continue;
    out.push({
      play,
      team: pick.team,
      gameId: pick.gameId,
      headline: pick.reasonLine ?? `${play} angle on ${pick.playerName}`,
      causePlayerIds: [],
      beneficiaryPlayerIds: [pick.playerId],
      evidence: ["injury redistribution reason on leg"],
    });
  }

  for (const inj of outs) {
    const teamName = teamForInjury(inj);
    if (!teamName) continue;
    const logs = input.logsByPlayer.get(inj.playerId) ?? [];
    const mins = projectedMinutes(logsForModelRates(logs));
  const share = shotShare(logs);
    const teamPlayers = [
      ...new Set([
        ...(picksByTeam.get(teamName) ?? []).map((p) => p.playerId),
        ...(input.rosterIdsByTeam?.get(teamName) ?? []),
        inj.playerId,
      ]),
    ];
    const ranked = teamPlayers
      .map((id) => ({
        id,
        share: shotShare(input.logsByPlayer.get(id) ?? []),
        reb: rebPerMin(input.logsByPlayer.get(id) ?? []),
        ast: astPerMin(input.logsByPlayer.get(id) ?? []),
        name:
          input.picks.find((p) => p.playerId === id)?.playerName ??
          inj.playerName,
      }))
      .sort((a, b) => b.share - a.share);
    const rank = ranked.findIndex((r) => r.id === inj.playerId);
    if (rank >= 0 && rank <= 1 && share >= 0.22) {
      const beneficiaries = ranked
        .filter((r) => {
          if (r.id === inj.playerId || r.share < 0.08) return false;
          return isNewAbsenceForBeneficiary(
            logs,
            input.logsByPlayer.get(r.id) ?? []
          );
        })
        .slice(0, 4)
        .map((r) => r.id);
      if (beneficiaries.length) {
        out.push({
          play: "R3",
          team: teamName,
          gameId: inj.gameId,
          headline: `${inj.playerName} out → shot to teammates`,
          causePlayerIds: [inj.playerId],
          beneficiaryPlayerIds: beneficiaries,
          evidence: [`top-${rank + 1} shot share (${share.toFixed(2)}/min)`],
        });
      }
    }
    const reb36 = rebPerMin(logs) * mins;
    const isBig = mins >= 15 && rebPerMin(logs) >= 0.12;
    if (isBig && reb36 >= 4) {
      const beneficiaries = ranked
        .filter((r) => {
          if (r.id === inj.playerId) return false;
          const rebOk = isBig ? r.reb >= 0.125 : r.reb >= 0.1;
          if (!rebOk) return false;
          return isNewAbsenceForBeneficiary(
            logs,
            input.logsByPlayer.get(r.id) ?? []
          );
        })
        .slice(0, 3)
        .map((r) => r.id);
      if (!beneficiaries.length) continue;
      out.push({
        play: "R2",
        team: teamName,
        gameId: inj.gameId,
        headline: `${inj.playerName} out → rebounds to ${beneficiaries.length ? "frontcourt" : "rotation"}`,
        causePlayerIds: [inj.playerId],
        beneficiaryPlayerIds: beneficiaries,
        evidence: [`reb pool ${reb36.toFixed(1)} at ${mins.toFixed(0)} min`],
      });
    }
    const astMin = astPerMin(logs);
    const astBeneficiaries = ranked
      .filter((r) => {
        if (r.id === inj.playerId || r.ast < 0.08) return false;
        return isNewAbsenceForBeneficiary(
          logs,
          input.logsByPlayer.get(r.id) ?? []
        );
      })
      .sort((a, b) => b.ast - a.ast)
      .slice(0, 4)
      .map((r) => r.id);
    if (astMin >= 0.11 && mins >= 18 && astBeneficiaries.length) {
      out.push({
        play: "R4",
        team: teamName,
        gameId: inj.gameId,
        headline: `${inj.playerName} out → create via ${astBeneficiaries.length} guard(s)`,
        causePlayerIds: [inj.playerId],
        beneficiaryPlayerIds: astBeneficiaries,
        evidence: [`primary creator ast/min ${astMin.toFixed(2)}`],
      });
    } else if (isOutOrDoubtful(inj.status) && !isBig && mins < 22 && astBeneficiaries.length) {
      out.push({
        play: "R4",
        team: teamName,
        gameId: inj.gameId,
        headline: `${inj.playerName} out → create via ${astBeneficiaries.length} guard(s)`,
        causePlayerIds: [inj.playerId],
        beneficiaryPlayerIds: astBeneficiaries,
        evidence: ["rotation creator out (sparse logs)"],
      });
    }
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

  for (const inj of input.injuries) {
    const injTeam = teamForInjury(inj);
    if (inj.status === "Probable" || inj.status === "Questionable") {
      const logs = input.logsByPlayer.get(inj.playerId) ?? [];
      const mins = projectedMinutes(logsForModelRates(logs));
      if (qualifiesStarter(logs, mins)) continue;
      const starter = input.picks.find(
        (p) => p.playerId === inj.playerId && p.starterEligible
      );
      if (starter) {
        out.push({
          play: "R1",
          team: injTeam,
          gameId: inj.gameId,
          headline: `${inj.playerName} promoted starter`,
          causePlayerIds: [inj.playerId],
          beneficiaryPlayerIds: [inj.playerId],
          evidence: ["starting tonight"],
        });
      }
    }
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