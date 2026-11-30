import type { HistoryLeg, MultiBet, PickLeg } from "./types.js";
import { OFFICIAL_CARD_TYPES, type OfficialCardType } from "./backtest-official-card-types.js";
import { settleMultiLegs, type CardLegResult } from "./settle-core.js";
import { officialStakeUnits } from "./pricing-config.js";
import type { SettledAngleRow } from "./angle-history-mapper.js";

export type OfficialBetSettlementStatus = "won" | "lost" | "void" | "unsettled";

export type OfficialLegSettlement = {
  id: string;
  result: CardLegResult;
  reason?: string;
};

export type OfficialBetSettlementRow = {
  betType: OfficialCardType;
  status: OfficialBetSettlementStatus;
  reason?: string;
  stakeUnits: number;
  profitUnits: number;
  legIds: string[];
  legs: OfficialLegSettlement[];
};

export type OfficialCardSettlement = {
  built: number;
  settled: number;
  unsettled: number;
  units: number;
  settledBetCount: number;
  bets: OfficialBetSettlementRow[];
};

export type OfficialSettlementSlateRow = {
  slateDate: string;
  built: number;
  settled: number;
  unsettled: number;
  units: number;
  unsettledReasons: string[];
};

function historyLegResultToCard(leg: HistoryLeg | undefined): CardLegResult {
  if (!leg) return "pending";
  if (leg.result === "won" || leg.result === "hit") return "won";
  if (leg.result === "lost" || leg.result === "miss") return "lost";
  if (leg.result === "void") return "void";
  return "pending";
}

function settledRowToCard(row: SettledAngleRow | undefined): CardLegResult {
  if (!row || row.result === "other") return "pending";
  if (row.result === "hit") return "won";
  if (row.result === "miss") return "lost";
  return "pending";
}

export function cardLegResultForId(input: {
  id: string;
  pick?: PickLeg;
  byHistoryId: Map<string, HistoryLeg>;
  dayHistory: HistoryLeg[];
  rowById: Map<string, SettledAngleRow>;
}): CardLegResult {
  const fromId = historyLegResultToCard(input.byHistoryId.get(input.id));
  if (fromId !== "pending") return fromId;
  const row = input.rowById.get(input.id);
  const fromRow = settledRowToCard(row);
  if (fromRow !== "pending") return fromRow;
  const pick = input.pick;
  if (pick) {
    const match = input.dayHistory.find(
      (h) =>
        (h.id === input.id || h.id === pick.id) &&
        (h.result === "hit" ||
          h.result === "miss" ||
          h.result === "won" ||
          h.result === "lost")
    );
    if (match) return historyLegResultToCard(match);
    const alt = input.dayHistory.find(
      (h) =>
        h.playerId === pick.playerId &&
        h.market === pick.market &&
        h.line === pick.line &&
        (!h.gameId || h.gameId === pick.gameId)
    );
    if (alt) return historyLegResultToCard(alt);
  }
  return "pending";
}

function legPendingReason(
  legId: string,
  result: CardLegResult,
  pick?: PickLeg
): string | undefined {
  if (result !== "pending") return undefined;
  if (!pick) return `leg ${legId}: no pick on rebuilt card`;
  return `leg ${legId} (${pick.playerName} ${pick.market} ${pick.line}+): no settled history row or box score`;
}

function unsettledReason(legs: OfficialLegSettlement[]): string {
  const pending = legs.filter((l) => l.result === "pending");
  const bits = pending.map((l) => l.reason ?? `leg ${l.id}: pending`).slice(0, 3);
  if (pending.length > 3) bits.push(`+${pending.length - 3} more pending legs`);
  return bits.join("; ");
}

export function officialCardSettlementForSlate(input: {
  date: string;
  multis: MultiBet[];
  picks: PickLeg[];
  historyLegs: HistoryLeg[];
  settledRows?: SettledAngleRow[];
}): OfficialCardSettlement {
  const dayLegs = input.historyLegs.filter((h) => h.date === input.date);
  const byId = new Map(dayLegs.map((h) => [h.id, h]));
  const rowById = new Map((input.settledRows ?? []).map((r) => [r.id, r]));
  const pickById = new Map(input.picks.map((p) => [p.id, p]));
  let units = 0;
  let built = 0;
  let settled = 0;
  let unsettled = 0;
  let settledBetCount = 0;
  const bets: OfficialBetSettlementRow[] = [];

  for (const type of OFFICIAL_CARD_TYPES) {
    const bet = input.multis.find((m) => m.type === type);
    if (!bet || !bet.legs.length) continue;
    built += 1;
    const legDetails: OfficialLegSettlement[] = bet.legs.map((id) => {
      const pick = pickById.get(id);
      const result = cardLegResultForId({
        id,
        pick,
        byHistoryId: byId,
        dayHistory: dayLegs,
        rowById,
      });
      return {
        id,
        result,
        reason: legPendingReason(id, result, pick),
      };
    });
    const legResults = legDetails.map((l) => l.result);
    const betResult = settleMultiLegs(legResults);
    const total = bet.bestBookieTotal ?? bet.combinedFairPrice ?? 0;
    const stake = bet.stakeUnits ?? officialStakeUnits(bet.type, total);

    if (betResult === "pending") {
      unsettled += 1;
      bets.push({
        betType: type,
        status: "unsettled",
        reason: unsettledReason(legDetails),
        stakeUnits: stake,
        profitUnits: 0,
        legIds: [...bet.legs],
        legs: legDetails,
      });
      continue;
    }

    settled += 1;
    settledBetCount += 1;
    let profitUnits = 0;
    let status: OfficialBetSettlementStatus = "void";
    if (betResult === "won") {
      status = "won";
      profitUnits = stake * Math.max(0, total - 1);
      units += profitUnits;
    } else if (betResult === "lost") {
      status = "lost";
      profitUnits = -stake;
      units -= stake;
    }
    bets.push({
      betType: type,
      status,
      stakeUnits: stake,
      profitUnits,
      legIds: [...bet.legs],
      legs: legDetails,
    });
  }

  return { built, settled, unsettled, units, settledBetCount, bets };
}