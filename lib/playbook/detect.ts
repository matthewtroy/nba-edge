import type { InjuryEntry, PickLeg, PlayerGameLog, SlateGame } from "../types.js";
import { isOutOrDoubtful } from "../injury-match.js";
import { isInjuryRedistributionReason } from "../injury-reason.js";
import { normalizeLegReasons } from "../leg-reason-types.js";
import { logsForModelRates, perMinuteRates, projectedMinutes } from "../baseline.js";
import { detectReturningFromNotes } from "../player-eligibility.js";
import { teammateReturnProbability } from "../role-risk.js";
import type { PlaybookPlayId, PlaybookSituation } from "./types.js";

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
  return r?.ast ?? 0;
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

  for (const pick of input.picks) {
    const reasons = normalizeLegReasons(pick.reasons);
    if (
      !reasons.some((r) =>
        isInjuryRedistributionReason(typeof r === "string" ? r : r.text ?? "")
      )
    ) {
      continue;
    }
    const play =
      pick.market === "reb" ? "P2" : pick.market === "ast" ? "P3" : pick.market === "3pm" || pick.market === "pts" ? "P1" : "P6";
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
        .filter((r) => r.id !== inj.playerId && r.share >= 0.08)
        .slice(0, 4)
        .map((r) => r.id);
      out.push({
        play: "P1",
        team: teamName,
        gameId: inj.gameId,
        headline: `${inj.playerName} out → shot to teammates`,
        causePlayerIds: [inj.playerId],
        beneficiaryPlayerIds: beneficiaries,
        evidence: [`top-${rank + 1} shot share (${share.toFixed(2)}/min)`],
      });
    }
    const reb36 = rebPerMin(logs) * mins;
    const isBig = mins >= 15 && rebPerMin(logs) >= 0.12;
    if (isBig && reb36 >= 4) {
      const beneficiaries = ranked
        .filter((r) => {
          if (r.id === inj.playerId) return false;
          return isBig ? r.reb >= 0.125 : r.reb >= 0.1;
        })
        .slice(0, 3)
        .map((r) => r.id);
      out.push({
        play: "P2",
        team: teamName,
        gameId: inj.gameId,
        headline: `${inj.playerName} out → rebounds to ${beneficiaries.length ? "frontcourt" : "rotation"}`,
        causePlayerIds: [inj.playerId],
        beneficiaryPlayerIds: beneficiaries,
        evidence: [`reb pool ${reb36.toFixed(1)} at ${mins.toFixed(0)} min`],
      });
    }
    if (astPerMin(logs) >= 0.14 && mins >= 20) {
      const beneficiaries = ranked
        .filter((r) => r.id !== inj.playerId && r.ast >= 0.08)
        .slice(0, 2)
        .map((r) => r.id);
      out.push({
        play: "P3",
        team: teamName,
        gameId: inj.gameId,
        headline: `${inj.playerName} out → create via ${beneficiaries.length} guard(s)`,
        causePlayerIds: [inj.playerId],
        beneficiaryPlayerIds: beneficiaries,
        evidence: [`primary creator ast/min ${astPerMin(logs).toFixed(2)}`],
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
    out.push({
      play: "P4",
      team: input.picks.find((p) => p.playerId === playerId)?.team ?? "",
      headline: `${name} return (${gap}+ days between games)`,
      causePlayerIds: [playerId],
      beneficiaryPlayerIds: [playerId],
      evidence: ["minutes ramp / DD-TD watch"],
    });
  }

  for (const inj of input.injuries) {
    const injTeam = teamForInjury(inj);
    const pBack = teammateReturnProbability(inj.status);
    if (pBack != null && pBack >= 0.65 && inj.status !== "Out") {
      const fillIns = (picksByTeam.get(injTeam) ?? []).filter(
        (p) =>
          p.tags.some((t) => /fill|bench|without/i.test(t)) ||
          (p.reasons ?? []).some((r) => /without|resting/i.test(String(r)))
      );
      if (fillIns.length) {
        out.push({
          play: "P5",
          team: injTeam,
          gameId: inj.gameId,
          headline: `${inj.playerName} back → fade fill-ins`,
          causePlayerIds: [inj.playerId],
          beneficiaryPlayerIds: fillIns.map((p) => p.playerId),
          evidence: [`pPlay ${(1 - pBack).toFixed(2)} for ${inj.status}`],
        });
      }
    }
    if (inj.status === "Probable" || inj.status === "Questionable") {
      const starter = input.picks.find(
        (p) => p.playerId === inj.playerId && p.starterEligible
      );
      if (starter) {
        out.push({
          play: "P6",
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
      const hasP1P6 = out.some(
        (s) =>
          (s.play === "P1" || s.play === "P2" || s.play === "P3" || s.play === "P6") &&
          s.beneficiaryPlayerIds.some((id) => beneficiaries.includes(id))
      );
      if (!hasP1P6 || !beneficiaries.length) continue;
      out.push({
        play: "P7",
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
  for (const s of situations) {
    if (s.gameId && pick.gameId !== s.gameId) continue;
    if (pick.team !== s.team) continue;
    if (s.play === "P5") {
      if (s.beneficiaryPlayerIds.includes(pick.playerId)) return "P5";
      continue;
    }
    if (!s.beneficiaryPlayerIds.includes(pick.playerId)) continue;
    const marketOk = marketMatchesPlay(pick.market, s.play);
    if (!marketOk) continue;
    if (
      s.play === "P7" &&
      !situations.some(
        (x) => x.play !== "P7" && x.beneficiaryPlayerIds.includes(pick.playerId)
      )
    ) {
      continue;
    }
    return s.play;
  }
  return null;
}

function marketMatchesPlay(market: PickLeg["market"], play: PlaybookPlayId): boolean {
  switch (play) {
    case "P1":
      return market === "pts" || market === "3pm";
    case "P2":
      return market === "reb";
    case "P3":
      return market === "ast";
    case "P4":
      return market === "dd" || market === "td" || market === "pts" || market === "reb" || market === "ast";
    case "P5":
      return true;
    case "P6":
      return market !== "q1reb";
    case "P7":
      return market === "reb" || market === "pts";
    default:
      return false;
  }
}