import type { InjuryEntry, PickLeg, SlateGame } from "../types.js";
import type { PlayerGameLog } from "../types.js";
import type { GameLogCacheFile } from "../game-log-cache.js";
import {
  enforceMonotonicModelProbabilities,
  reapplyLastTenSanityOnPickLegs,
} from "../model-probability-ladder.js";
import { applyStarterReplacedRules } from "./starter-replaced.js";
import { applyOpponentSizeRules } from "./opponent-size.js";
import { applyBookieDisagreementRules } from "./bookie-disagreement.js";
import { applyNarrativeRules } from "./narratives.js";
import { applyPeckingDiscountRules } from "./pecking-discount.js";
import {
  applyReturningTeammateExclusions,
  scrubNegativeRuleReasons,
} from "./negative-exclusions.js";
import { PLAYBOOK_TAG_PREFIX, playbookPlayFromLeg } from "../playbook/apply.js";
import { absenceAngleEngineEnabled } from "../absence-angle-config.js";
import { STARTER_REPLACED_TAG } from "./starter-replaced.js";
import { BOOKIE_DISAGREEMENT_TAG } from "./bookie-disagreement.js";
import { OPPONENT_SIZE_TAG } from "./opponent-size.js";
import { logsForModelRates, projectedMinutes } from "../baseline.js";

export type LegRulesInput = {
  picks: PickLeg[];
  injuries: InjuryEntry[];
  logsByPlayer: Map<string, PlayerGameLog[]>;
  slate: SlateGame[];
  slateDate: string;
  cache?: GameLogCacheFile;
  rootDir?: string;
};

export function applyLegRules(input: LegRulesInput): void {
  applyStarterReplacedRules(input);
  applyOpponentSizeRules({
    picks: input.picks,
    logsByPlayer: input.logsByPlayer,
    slate: input.slate,
    injuries: input.injuries,
    cache: input.cache,
  });
  applyNarrativeRules(input.picks, input.slateDate);
  applyPeckingDiscountRules(input);
  applyBookieDisagreementRules(input.picks);
  applyReturningTeammateExclusions(input.picks);
  enforceMonotonicModelProbabilities(input.picks, { syncFair: true });
  reapplyLastTenSanityOnPickLegs(input.picks, input.logsByPlayer);
}

export {
  applyReturningTeammateExclusions,
  legPassesPicksNegativeGate,
  markLegNegativeRuleExcluded,
  scrubNegativeRuleReasons,
} from "./negative-exclusions.js";

function rebPerMinLeg(
  playerId: string,
  logsByPlayer: Map<string, import("../types.js").PlayerGameLog[]>
): number {
  const logs = logsForModelRates(logsByPlayer.get(playerId) ?? []);
  let reb = 0;
  let mins = 0;
  for (const g of logs.slice(0, 12)) {
    reb += g.reb;
    mins += Math.max(g.minutes, 0.5);
  }
  return mins ? reb / mins : 0;
}

/** Post-playbook tag cleanup for R1/R7/R13 interactions. */
export function sanitizePlaybookTagsAfterRules(
  picks: PickLeg[],
  logsByPlayer?: Map<string, import("../types.js").PlayerGameLog[]>
): void {
  for (const leg of picks) {
    if (leg.tags.includes(STARTER_REPLACED_TAG)) {
      const play = playbookPlayFromLeg(leg);
      const keep =
        absenceAngleEngineEnabled() &&
        (play === "R2" || play === "R3" || play === "R4" || play === "R1");
      if (!keep) {
        leg.tags = leg.tags.filter((t) => !t.startsWith(PLAYBOOK_TAG_PREFIX));
      }
    }
    const play = playbookPlayFromLeg(leg);
    const absenceNamed = / out(?: →|:)/i.test(leg.reasonLine ?? "");
    if (absenceNamed) continue;
    if (play !== "R2" || leg.market !== "reb" || !logsByPlayer) continue;
    if (
      !leg.tags.includes(BOOKIE_DISAGREEMENT_TAG) ||
      !leg.tags.includes(OPPONENT_SIZE_TAG)
    ) {
      continue;
    }
    const rpm = rebPerMinLeg(leg.playerId, logsByPlayer);
    if (rpm < 0.14 && projectedMinutes(logsForModelRates(logsByPlayer.get(leg.playerId) ?? [])) >= 18) {
      leg.tags = leg.tags.filter((t) => !t.startsWith(PLAYBOOK_TAG_PREFIX));
    }
  }
}