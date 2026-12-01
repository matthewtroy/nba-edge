import type { InjuryEntry, PickLeg, PlayerGameLog, SlateGame } from "../types.js";
import { detectPlaybookSituations } from "./detect.js";
import { bestPlayForPick } from "./play-priority.js";
import { playbookGuardrailOk } from "./guardrails.js";
import { isOutOrDoubtful } from "../injury-match.js";
import type { PeckingBuildContext } from "../pecking-order.js";
import { normalizePlaybookPlayId } from "./play-ids.js";
import type { PlaybookPlayId, PlaybookSituation } from "./types.js";
import { playbookAbsenceIsNewForBeneficiary } from "./new-absence.js";

export const PLAYBOOK_TAG_PREFIX = "playbook:";

function usageAbsenceTagOk(
  leg: PickLeg,
  play: PlaybookPlayId,
  situation: PlaybookSituation | undefined,
  logsByPlayer: Map<string, PlayerGameLog[]>,
  injuries: InjuryEntry[]
): boolean {
  if (play !== "R3") return true;
  const benLogs = logsByPlayer.get(leg.playerId) ?? [];
  const causes = situation?.causePlayerIds ?? [];
  for (const id of causes) {
    if (
      !playbookAbsenceIsNewForBeneficiary(logsByPlayer.get(id) ?? [], benLogs)
    ) {
      return false;
    }
  }
  if (causes.length) return true;
  const headline = situation?.headline ?? leg.reasonLine ?? "";
  const absent = injuries.find(
    (i) => isOutOrDoubtful(i.status) && headline.includes(i.playerName)
  );
  if (
    absent &&
    !playbookAbsenceIsNewForBeneficiary(
      logsByPlayer.get(absent.playerId) ?? [],
      benLogs
    )
  ) {
    return false;
  }
  return true;
}

export function applyPlaybookToPicks(input: {
  picks: PickLeg[];
  injuries: InjuryEntry[];
  logsByPlayer: Map<string, PlayerGameLog[]>;
  slate: SlateGame[];
  rosterIdsByTeam?: Map<string, string[]>;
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
    if (
      !usageAbsenceTagOk(leg, play, situation, input.logsByPlayer, input.injuries)
    ) {
      continue;
    }
    leg.tags.push(`${PLAYBOOK_TAG_PREFIX}${play}`);
    if (situation) {
      leg.reasonLine = situation.headline;
    }
    playbookPickIds.add(leg.id);
  }
  return { situations, playbookPickIds };
}

export function filterPlaybookPool(picks: PickLeg[]): PickLeg[] {
  return picks.filter((p) => p.tags.some((t) => t.startsWith(PLAYBOOK_TAG_PREFIX)));
}

export function playbookPlayFromLeg(leg: PickLeg): PlaybookPlayId | null {
  const t = leg.tags.find((x) => x.startsWith(PLAYBOOK_TAG_PREFIX));
  if (!t) return null;
  return normalizePlaybookPlayId(t.slice(PLAYBOOK_TAG_PREFIX.length));
}