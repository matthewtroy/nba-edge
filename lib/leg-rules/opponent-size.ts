import type { PickLeg, SlateGame } from "../types.js";
import { logsForModelRates, projectedMinutes } from "../baseline.js";
import type { PlayerGameLog } from "../types.js";
import { positionGroup } from "../minutes-position.js";

export const OPPONENT_SIZE_TAG = "Opponent size";

function rebPerMin(logs: PlayerGameLog[]): number {
  const played = logsForModelRates(logs);
  if (!played.length) return 0;
  let reb = 0;
  let mins = 0;
  for (const g of played.slice(0, 12)) {
    reb += g.reb;
    mins += Math.max(g.minutes, 0.5);
  }
  return mins ? reb / mins : 0;
}

/** R7 — discount rebound props when opponent still fields a primary big. */
export function applyOpponentSizeRules(input: {
  picks: PickLeg[];
  logsByPlayer: Map<string, PlayerGameLog[]>;
  slate: SlateGame[];
}): void {
  const byGame = new Map<string, PickLeg[]>();
  for (const p of input.picks) {
    const arr = byGame.get(p.gameId) ?? [];
    arr.push(p);
    byGame.set(p.gameId, arr);
  }

  for (const legs of byGame.values()) {
    const teams = [...new Set(legs.map((l) => l.team))];
    if (teams.length < 2) continue;
    for (const team of teams) {
      const opp = teams.find((t) => t !== team);
      if (!opp) continue;
      const oppLegs = legs.filter((l) => l.team === opp);
      let anchor: { name: string; reb: number; big: boolean } | null = null;
      for (const o of oppLegs) {
        const logs = input.logsByPlayer.get(o.playerId) ?? [];
        const rpm = rebPerMin(logs);
        const mins = projectedMinutes(logsForModelRates(logs));
        const pos = positionGroup((o as { playerPosition?: string }).playerPosition ?? "F");
        const big = pos === "big" || (mins >= 18 && rpm >= 0.18);
        if (!big || rpm < 0.12) continue;
        const score = rpm * mins;
        if (!anchor || score > anchor.reb) {
          anchor = { name: o.playerName.split(" ").pop() ?? o.playerName, reb: score, big };
        }
      }
      if (!anchor) continue;
      const reason = `Opponent still has size (${anchor.name})`;
      for (const leg of legs) {
        if (leg.team !== team || leg.market !== "reb") continue;
        if (leg.line < 3) continue;
        const base = leg.modelProbability ?? leg.probability;
        const discount = leg.line >= 10 ? 0.1 : leg.line >= 7 ? 0.07 : 0.05;
        leg.modelProbability = Math.max(0.03, base - discount);
        leg.probability = Math.max(0.03, (leg.probability ?? base) - discount * 0.85);
        if (!leg.tags.includes(OPPONENT_SIZE_TAG)) leg.tags.push(OPPONENT_SIZE_TAG);
        if (!leg.reasons?.some((r) => /opponent still has size/i.test(r.text))) {
          leg.reasons = [...(leg.reasons ?? []), { type: "context", text: reason }];
        }
      }
    }
  }
}