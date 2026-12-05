import type { InjuryEntry, PickLeg, PlayerGameLog, SlateGame } from "../types.js";
import { detectPlaybookSituations } from "./detect.js";
import { bestPlayForPick } from "./play-priority.js";
import { playbookGuardrailOk } from "./guardrails.js";
import { isOutOrDoubtful } from "../injury-match.js";
import type { PeckingBuildContext } from "../pecking-order.js";
import { normalizePlaybookPlayId } from "./play-ids.js";
import type { PlaybookPlayId, PlaybookSituation } from "./types.js";
import { freshnessTag, playbookAbsenceFreshnessForCauses } from "./new-absence.js";
import { establishedAbsenceReasonSuffix } from "./established-absence-copy.js";
import { R1_RATE_TAG } from "../r1-rate.js";
import { leadNamedAngleReason } from "../named-angle-reason.js";

export const PLAYBOOK_TAG_PREFIX = "playbook:";

function teamPlayerIdsForTeam(
  team: string,
  picks: PickLeg[],
  rosterIdsByTeam?: Map<string, string[]>
): string[] {
  return [
    ...new Set([
      ...(picks.filter((p) => p.team === team).map((p) => p.playerId)),
      ...(rosterIdsByTeam?.get(team) ?? []),
    ]),
  ];
}

function attachAbsenceFreshness(
  leg: PickLeg,
  play: PlaybookPlayId,
  situation: PlaybookSituation | undefined,
  logsByPlayer: Map<string, PlayerGameLog[]>,
  injuries: InjuryEntry[],
  picks: PickLeg[],
  rosterIdsByTeam?: Map<string, string[]>
): void {
  if (play !== "R2" && play !== "R3" && play !== "R4") return;
  const causes = situation?.causePlayerIds ?? [];
  if (!causes.length) {
    const headline = situation?.headline ?? leg.reasonLine ?? "";
    const absent = injuries.find(
      (i) => isOutOrDoubtful(i.status) && headline.includes(i.playerName)
    );
    if (absent) causes.push(absent.playerId);
  }
  if (!causes.length) return;
  const teamIds = teamPlayerIdsForTeam(leg.team, picks, rosterIdsByTeam);
  const freshness = playbookAbsenceFreshnessForCauses(causes, logsByPlayer, teamIds);
  leg.tags = leg.tags.filter((t) => !t.startsWith("absence-freshness:"));
  leg.tags.push(freshnessTag(freshness));
  if (freshness === "ESTABLISHED") {
    const inj = injuries.find((i) => causes.includes(i.playerId));
    const absentLogs = logsByPlayer.get(causes[0]!) ?? [];
    const benLogs = logsByPlayer.get(leg.playerId) ?? [];
    const suffix = establishedAbsenceReasonSuffix(
      leg,
      injuries,
      inj?.playerName ?? "Absent",
      absentLogs,
      benLogs
    );
  if (situation?.headline) {
      leg.reasonLine = `${situation.headline} · ${suffix}`;
    } else if (leg.reasonLine) {
      leg.reasonLine = `${leg.reasonLine} · ${suffix}`;
    } else {
      leg.reasonLine = suffix;
    }
  }
}

export function applyPlaybookToPicks(input: {
  picks: PickLeg[];
  injuries: InjuryEntry[];
  logsByPlayer: Map<string, PlayerGameLog[]>;
  slate: SlateGame[];
  rosterIdsByTeam?: Map<string, string[]>;
  rootDir?: string;
  slateDate?: string;
}): { situations: ReturnType<typeof detectPlaybookSituations>; playbookPickIds: Set<string> } {
  const situations = detectPlaybookSituations(input);
  const pecking: PeckingBuildContext = {
    picks: input.picks,
    injuries: input.injuries,
    logsByPlayer: input.logsByPlayer,
  };
  const playbookPickIds = new Set<string>();
  for (const leg of input.picks) {
    leg.tags = leg.tags.filter((t) => !t.startsWith(PLAYBOOK_TAG_PREFIX));
    const match = bestPlayForPick(leg, situations);
    if (!match) continue;
    const play = match.play;
    const situation = match.situation;
    const guard = playbookGuardrailOk({
      leg,
      injuries: input.injuries,
      slate: input.slate,
      pecking,
      playRelievesPecking: play === "R3" || play === "R2" || play === "R4",
    });
    if (!guard.ok) continue;
    leg.tags.push(`${PLAYBOOK_TAG_PREFIX}${play}`);
    attachAbsenceFreshness(
      leg,
      play,
      situation,
      input.logsByPlayer,
      input.injuries,
      input.picks,
      input.rosterIdsByTeam
    );
    if (situation && leg.reasonLine == null) {
      leg.reasonLine = situation.headline;
    } else if (situation && !leg.reasonLine?.includes(situation.headline)) {
      leg.reasonLine = situation.headline;
    }
    if (situation?.headline && !(leg.reasons ?? []).some((reason) => reason.text === situation.headline)) {
      leg.reasons = [{ type: "injury", text: situation.headline }, ...(leg.reasons ?? [])];
    }
    leadNamedAngleReason(leg);
    playbookPickIds.add(leg.id);
  }
  return { situations, playbookPickIds };
}

export function filterPlaybookPool(picks: PickLeg[]): PickLeg[] {
  return picks.filter(
    (p) =>
      (p.tags ?? []).some((t) => t.startsWith(PLAYBOOK_TAG_PREFIX)) ||
      (p.tags ?? []).includes(R1_RATE_TAG)
  );
}

export function playbookPlayFromLeg(leg: PickLeg): PlaybookPlayId | null {
  const t = (leg.tags ?? []).find((x) => x.startsWith(PLAYBOOK_TAG_PREFIX));
  if (!t) return null;
  return normalizePlaybookPlayId(t.slice(PLAYBOOK_TAG_PREFIX.length));
}