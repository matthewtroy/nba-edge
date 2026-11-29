import type { SlateGame } from "./types.js";
import { appendOddsArchivePayload } from "./odds-archive.js";
import {
  consensusGameLinesFromEvent,
  mergeConsensusLinesOntoSlate,
} from "./game-lines-consensus.js";

export function archiveOddsPayload(
  dataRoot: string,
  eventId: string,
  payload: unknown,
  at: Date
): void {
  if (payload) appendOddsArchivePayload(dataRoot, eventId, payload, at);
}

export function applyGameLinesPayload(
  slate: SlateGame[],
  game: SlateGame,
  payload: unknown,
  at: Date
): SlateGame[] {
  const { spread, total } = consensusGameLinesFromEvent(payload, game.homeTeam);
  if (spread == null && total == null) return slate;
  return mergeConsensusLinesOntoSlate(slate, game.id, spread, total, at.toISOString());
}