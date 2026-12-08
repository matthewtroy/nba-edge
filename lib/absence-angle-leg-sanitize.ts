import type { InjuryEntry, PickLeg, PlayerGameLog, SlateGame } from "./types.js";
import {
  REDISTRIBUTION_FULL_SAMPLE,
  absenceHeadlineIsFlat,
  usageRedistributionForInjury,
} from "./absence-angle-engine.js";
import { playerLastName } from "./player-last-name.js";
import { isOutOrDoubtful } from "./injury-match.js";
import { PLAYBOOK_TAG_PREFIX } from "./playbook/apply.js";
import {
  isQualifyingMainPlayAngleLeg,
  mainPlayAbsenceRuleLeg,
  meaningfulMainPlayAngleLift,
  parseAbsenceStatSample,
} from "./main-play-angle-lift.js";
import { isInjuryRedistributionReason } from "./injury-reason.js";
import type { LegReason } from "./leg-reason-types.js";

const R_ABSENCE_TAG = /^playbook:R[1-4]$/;

function reasonText(r: PickLeg["reasons"][number] | string): string {
  return typeof r === "string" ? r : r.text;
}

/** Flat or sub-threshold "X out → … without him (vs … avg)" copy. */
export function isZeroLiftAbsenceHeadline(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) return false;
  if (!/ out(?: →|:)/i.test(trimmed)) return false;
  if (absenceHeadlineIsFlat(trimmed)) return true;
  const sample = parseAbsenceStatSample(trimmed);
  if (!sample) return false;
  return !meaningfulMainPlayAngleLift(sample);
}

function shouldDropAbsenceReasonText(text: string): boolean {
  if (isZeroLiftAbsenceHeadline(text)) return true;
  if (/ out(?: →|:)/i.test(text) && parseAbsenceStatSample(text)) {
    const sample = parseAbsenceStatSample(text)!;
    return !meaningfulMainPlayAngleLift(sample);
  }
  return false;
}

/** Remove R1–R4 tags and flat absence headlines when lift is below the Main Play gate. */
export function stripZeroLiftAbsenceFromLeg(leg: PickLeg): void {
  if (mainPlayAbsenceRuleLeg(leg) && !isQualifyingMainPlayAngleLeg(leg)) {
    leg.tags = (leg.tags ?? []).filter((t) => !R_ABSENCE_TAG.test(t));
    leg.tags = leg.tags.filter((t) => !t.startsWith("absence-freshness:"));
  }
  const kept: LegReason[] = [];
  for (const r of leg.reasons ?? []) {
    const text = reasonText(r);
    if (shouldDropAbsenceReasonText(text)) continue;
    kept.push(typeof r === "string" ? { type: "form", text: r } : r);
  }
  leg.reasons = kept;
  if (leg.reasonLine && shouldDropAbsenceReasonText(leg.reasonLine)) {
    leg.reasonLine = undefined;
  }
}

export function sanitizeZeroLiftAbsenceAngles(picks: PickLeg[]): void {
  for (const leg of picks) stripZeroLiftAbsenceFromLeg(leg);
}

export function formatThinWithoutRedistributionLine(input: {
  absentName: string;
  beneficiaryName: string;
  ptsLift: number;
  threesLift?: number;
  sampleGames: number;
}): string {
  const absent = playerLastName(input.absentName);
  const ben = playerLastName(input.beneficiaryName);
  const parts: string[] = [];
  if (input.ptsLift >= 0.5) parts.push(`+${input.ptsLift.toFixed(1)} pts`);
  if ((input.threesLift ?? 0) >= 0.3) {
    const v = input.threesLift!;
    parts.push(`+${v.toFixed(1)} 3PM`);
  }
  if (!parts.length) return "";
  const games =
    input.sampleGames === 1 ? "1 game" : `${input.sampleGames} games`;
  return `${absent} out → ${ben} projected ${parts.join(", ")} (${games} + role)`;
}

function threesLiftFromBeneficiary(
  beneficiaryId: string,
  absentId: string,
  logsByPlayer: Map<string, PlayerGameLog[]>
): number {
  const logs = logsByPlayer.get(beneficiaryId) ?? [];
  if (!logs.length) return 0;
  const absentLogs = logsByPlayer.get(absentId) ?? [];
  const absentOut = new Set(
    absentLogs.filter((g) => g.minutes < 1 && g.gameId).map((g) => g.gameId!)
  );
  const without = logs.filter((g) => g.minutes >= 1 && g.gameId && absentOut.has(g.gameId));
  const withG = logs.filter((g) => g.minutes >= 1 && g.gameId && !absentOut.has(g.gameId));
  const baseline = withG.length ? withG : logs.filter((g) => g.minutes >= 1);
  if (!without.length || !baseline.length) return 0;
  const w =
    without.reduce((s, g) => s + (g.threes ?? 0), 0) / without.length;
  const b =
    baseline.reduce((s, g) => s + (g.threes ?? 0), 0) / baseline.length;
  return Math.max(0, w - b);
}

/** Thin without-sample: usage-redistribution blend on legs (no R1–R4 tag). */
export function attachThinWithoutRedistributionReasons(input: {
  picks: PickLeg[];
  injuries: InjuryEntry[];
  logsByPlayer: Map<string, PlayerGameLog[]>;
  slate: SlateGame[];
  rosterIdsByTeam?: Map<string, string[]>;
}): void {
  const teamNameToId = new Map<string, string>();
  for (const g of input.slate) {
    teamNameToId.set(g.homeTeam, g.homeTeamId);
    teamNameToId.set(g.awayTeam, g.awayTeamId);
  }
  const picksByTeam = new Map<string, PickLeg[]>();
  for (const p of input.picks) {
    const arr = picksByTeam.get(p.team) ?? [];
    arr.push(p);
    picksByTeam.set(p.team, arr);
  }
  const nameByPlayer = new Map<string, string>();
  for (const p of input.picks) nameByPlayer.set(p.playerId, p.playerName);

  for (const [teamName, teamPicks] of picksByTeam) {
    const teamId = teamNameToId.get(teamName) ?? "";
    const rosterIds = [
      ...new Set([
        ...teamPicks.map((p) => p.playerId),
        ...(input.rosterIdsByTeam?.get(teamName) ?? []),
        ...(teamId ? input.rosterIdsByTeam?.get(teamId) ?? [] : []),
      ]),
    ];
    const outs = input.injuries.filter((i) => isOutOrDoubtful(i.status));
    for (const inj of outs) {
      const injTeam =
        inj.teamName ||
        teamPicks.find((p) => p.playerId === inj.playerId)?.team ||
        "";
      if (injTeam && injTeam !== teamName) continue;
      const redist = usageRedistributionForInjury(inj, {
        injuries: input.injuries,
        logsByPlayer: input.logsByPlayer,
        teamPlayerIds: rosterIds,
        nameByPlayer,
      });
      if (!redist) continue;
      for (const ben of redist.beneficiaries) {
        if (ben.sampleGames >= REDISTRIBUTION_FULL_SAMPLE) continue;
        const sampleGames =
          ben.sampleGames > 0
            ? ben.sampleGames
            : redist.missedGames < REDISTRIBUTION_FULL_SAMPLE
              ? redist.missedGames
              : 0;
        if (sampleGames < 1 && ben.sampleWeight > 0) continue;
        const line = formatThinWithoutRedistributionLine({
          absentName: inj.playerName,
          beneficiaryName: ben.playerName,
          ptsLift: ben.ptsLift,
          threesLift: threesLiftFromBeneficiary(
            ben.playerId,
            inj.playerId,
            input.logsByPlayer
          ),
          sampleGames: sampleGames > 0 ? sampleGames : redist.missedGames,
        });
        if (!line) continue;
        const legs = teamPicks.filter((p) => p.playerId === ben.playerId);
        for (const leg of legs) {
          if (leg.market !== "pts" && leg.market !== "3pm") continue;
          if (mainPlayAbsenceRuleLeg(leg) && isQualifyingMainPlayAngleLeg(leg)) continue;
          const already = (leg.reasons ?? []).some((r) => reasonText(r) === line);
          if (already) continue;
          leg.reasons = [
            { type: "injury" as const, text: line },
            ...(leg.reasons ?? []),
          ].slice(0, 5);
          if (!leg.reasonLine || isZeroLiftAbsenceHeadline(leg.reasonLine)) {
            leg.reasonLine = line;
          }
        }
      }
    }
  }
}

/** Injury copy that actually adjusts model (not flat headlines). */
export function reasonSkipsL10SanityBand(text: string): boolean {
  if (/^role risk:/i.test(text)) return true;
  if (/back:\s*fewer/i.test(text)) return true;
  if (/\+\s*[\d.]+\s*(pts|reb|ast|3pm)\b/i.test(text)) return true;
  if (/projected \+/i.test(text)) return true;
  if (isZeroLiftAbsenceHeadline(text)) return false;
  const sample = parseAbsenceStatSample(text);
  if (sample && meaningfulMainPlayAngleLift(sample)) return true;
  if (isInjuryRedistributionReason(text) && !sample) return true;
  return false;
}