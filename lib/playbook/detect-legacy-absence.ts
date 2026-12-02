import type { InjuryEntry, PickLeg, PlayerGameLog, SlateGame } from "../types.js";
import { isOutOrDoubtful } from "../injury-match.js";
import { isInjuryRedistributionReason } from "../injury-reason.js";
import { normalizeLegReasons } from "../leg-reason-types.js";
import { logsForModelRates, perMinuteRates, projectedMinutes } from "../baseline.js";
import { qualifiesStarter } from "../starter-eligibility.js";
import type { PlaybookSituation } from "./types.js";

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

/** Pre-engine R1–R4 heuristics (unchanged) when `absenceAngleEngine` is off. */
export function legacyAbsencePlaybookSituations(input: {
  injuries: InjuryEntry[];
  picks: PickLeg[];
  logsByPlayer: Map<string, PlayerGameLog[]>;
  slate: SlateGame[];
  rosterIdsByTeam?: Map<string, string[]>;
}): PlaybookSituation[] {
  const out: PlaybookSituation[] = [];
  const outs = input.injuries.filter((i) => isOutOrDoubtful(i.status));
  function teamForInjury(inj: InjuryEntry): string {
    if (inj.teamName?.trim()) return inj.teamName;
    const byId = input.picks.find((p) => p.playerId === inj.playerId);
    if (byId?.team) return byId.team;
    const name = inj.playerName.toLowerCase();
    const byName = input.picks.find((p) =>
      name.includes(p.playerName.split(" ").pop()?.toLowerCase() ?? "")
    );
    return byName?.team ?? "";
  }
  const picksByTeam = new Map<string, PickLeg[]>();
  for (const p of input.picks) {
    const arr = picksByTeam.get(p.team) ?? [];
    arr.push(p);
    picksByTeam.set(p.team, arr);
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
      }))
      .sort((a, b) => b.share - a.share);
    const rank = ranked.findIndex((r) => r.id === inj.playerId);
    if (rank >= 0 && rank <= 1 && share >= 0.22) {
      const beneficiaries = ranked
        .filter((r) => r.id !== inj.playerId && r.share >= 0.08)
        .slice(0, 4)
        .map((r) => r.id);
      if (beneficiaries.length) {
        const gameId =
          input.picks.find((p) => beneficiaries.includes(p.playerId))?.gameId ?? inj.gameId;
        out.push({
          play: "R3",
          team: teamName,
          gameId,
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
          return isBig ? r.reb >= 0.125 : r.reb >= 0.1;
        })
        .slice(0, 3)
        .map((r) => r.id);
      if (beneficiaries.length) {
        const gameId =
          input.picks.find((p) => beneficiaries.includes(p.playerId))?.gameId ?? inj.gameId;
        out.push({
          play: "R2",
          team: teamName,
          gameId,
          headline: `${inj.playerName} out → rebounds`,
          causePlayerIds: [inj.playerId],
          beneficiaryPlayerIds: beneficiaries,
          evidence: [`reb pool ${reb36.toFixed(1)} at ${mins.toFixed(0)} min`],
        });
      }
    }
    const astMin = astPerMin(logs);
    const astBeneficiaries = ranked
      .filter((r) => r.id !== inj.playerId && r.ast >= 0.08)
      .sort((a, b) => b.ast - a.ast)
      .slice(0, 4)
      .map((r) => r.id);
    if (astMin >= 0.11 && mins >= 18 && astBeneficiaries.length) {
      const gameId =
        input.picks.find((p) => astBeneficiaries.includes(p.playerId))?.gameId ?? inj.gameId;
      out.push({
        play: "R4",
        team: teamName,
        gameId,
        headline: `${inj.playerName} out → create`,
        causePlayerIds: [inj.playerId],
        beneficiaryPlayerIds: astBeneficiaries,
        evidence: [`primary creator ast/min ${astMin.toFixed(2)}`],
      });
    } else if (isOutOrDoubtful(inj.status) && !isBig && mins < 22 && astBeneficiaries.length) {
      const gameId =
        input.picks.find((p) => astBeneficiaries.includes(p.playerId))?.gameId ?? inj.gameId;
      out.push({
        play: "R4",
        team: teamName,
        gameId,
        headline: `${inj.playerName} out → create via ${astBeneficiaries.length} guard(s)`,
        causePlayerIds: [inj.playerId],
        beneficiaryPlayerIds: astBeneficiaries,
        evidence: ["rotation creator out (sparse logs)"],
      });
    }
  }

  for (const inj of input.injuries) {
    const injTeam = teamForInjury(inj);
    if (inj.status !== "Probable" && inj.status !== "Questionable") continue;
    const logs = input.logsByPlayer.get(inj.playerId) ?? [];
    const mins = projectedMinutes(logsForModelRates(logs));
    if (qualifiesStarter(logs, mins)) continue;
    const starter = input.picks.find((p) => p.playerId === inj.playerId && p.starterEligible);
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

  return out;
}