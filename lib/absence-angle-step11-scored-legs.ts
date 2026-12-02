import {
  qualifiesPlaybookRungPrice,
  selectPlaybookRungs,
} from "./playbook/rung-selection.js";
import { playbookPlayFromLeg } from "./playbook/apply.js";
import { exactLinePreTipPrice } from "./playbook/exact-line-price.js";
import type { PlaybookPlayId } from "./playbook/types.js";
import { REPORT_PLAYBOOK_IDS } from "./playbook/play-ids.js";
import { computeLegStrength } from "./leg-strength.js";
import { computeVolumeLifts } from "./absence-angle-engine.js";
import { absenceFreshnessFromLeg, type AbsenceFreshness } from "./playbook/new-absence.js";
import { isOutOrDoubtful } from "./injury-match.js";
import type { InjuryEntry, PickLeg, PlayerGameLog } from "./types.js";
import type { SettledAngleRow } from "./angle-history-mapper.js";
import type { HistoryOddsQuote } from "./history-odds-quote.js";

export type Step11ScoredLeg = {
  play: PlaybookPlayId;
  market: string;
  price: number;
  hit: boolean;
  profit: number;
  strength: number;
  withoutN: number | null;
  freshness?: AbsenceFreshness;
};

const ENGINE_PLAYS = new Set<PlaybookPlayId>(["R1", "R2", "R3", "R4"]);
const LEGACY_PLAYS = new Set<PlaybookPlayId>(["R2", "R3", "R4"]);

export function withoutNForLeg(
  leg: PickLeg,
  injuries: InjuryEntry[],
  pitLogs: Map<string, PlayerGameLog[]>,
  slateDate: string
): number | null {
  const outs = injuries.filter(
    (i) =>
      isOutOrDoubtful(i.status) &&
      (i.teamName === leg.team || i.teamId === leg.team) &&
      i.playerId
  );
  let best: number | null = null;
  const beneficiaryLogs = pitLogs.get(leg.playerId) ?? [];
  for (const inj of outs) {
    const lifts = computeVolumeLifts({
      beneficiaryLogs,
      absentId: inj.playerId!,
      logsByPlayer: pitLogs,
      slateDate,
      playerId: leg.playerId,
    });
    if (lifts) best = Math.max(best ?? 0, lifts.withoutN);
  }
  return best;
}

export function scoreFirstRungLegs(input: {
  picks: PickLeg[];
  rows: SettledAngleRow[];
  historyOdds: Map<string, Record<string, HistoryOddsQuote>> | null | undefined;
  injuries: InjuryEntry[];
  pitLogs: Map<string, PlayerGameLog[]>;
  slateDate: string;
  arm: "engine" | "legacy";
}): Step11ScoredLeg[] {
  const playFilter = input.arm === "engine" ? ENGINE_PLAYS : LEGACY_PLAYS;
  const rowById = new Map(input.rows.map((r) => [r.id, r]));
  const rungs = selectPlaybookRungs({ picks: input.picks, historyOdds: input.historyOdds });
  const out: Step11ScoredLeg[] = [];

  const engineOn = input.arm === "engine";
  for (const pick of input.picks) {
      const play = playbookPlayFromLeg(pick);
      if (!play || !REPORT_PLAYBOOK_IDS.includes(play) || !playFilter.has(play)) continue;
      const quote = exactLinePreTipPrice(pick, input.historyOdds);
      if (!quote || !qualifiesPlaybookRungPrice(quote.price)) continue;
      if (!rungs.firstRungLegIds.has(pick.id)) continue;
      const row = rowById.get(pick.id);
      if (!row || row.result === "other") continue;

      const strength = computeLegStrength({
        leg: pick,
        injuries: input.injuries,
        logsByPlayer: input.pitLogs,
        slateDate: input.slateDate,
      }).score;

      const freshness = absenceFreshnessFromLeg(pick.tags);
      const withoutN = engineOn
        ? withoutNForLeg(pick, input.injuries, input.pitLogs, input.slateDate)
        : null;

      out.push({
        play,
        market: pick.market,
        price: quote.price,
        hit: row.result === "hit",
        profit: row.result === "hit" ? quote.price - 1 : -1,
        strength,
        withoutN,
        freshness,
      });
    }
  return out;
}