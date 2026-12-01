import type { InjuryEntry, PickLeg, PlayerGameLog, SlateGame } from "../types.js";
import { detectPlaybookSituations, playForPick } from "./detect.js";
import { playbookGuardrailOk } from "./guardrails.js";
import type { PeckingBuildContext } from "../pecking-order.js";
import { normalizePlaybookPlayId } from "./play-ids.js";
import type { PlaybookPlayId } from "./types.js";

export const PLAYBOOK_TAG_PREFIX = "playbook:";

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
    const play = playForPick(leg, situations);
    if (!play) continue;
    const situation = situations.find(
      (s) => s.play === play && s.beneficiaryPlayerIds.includes(leg.playerId)
    );
    const guard = playbookGuardrailOk({
      leg,
      injuries: input.injuries,
      slate: input.slate,
      pecking,
      playRelievesPecking: play === "R3" || play === "R2" || play === "R4",
    });
    if (!guard.ok) continue;
    leg.tags = leg.tags.filter((t) => !t.startsWith(PLAYBOOK_TAG_PREFIX));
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