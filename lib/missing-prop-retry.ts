import type { MissingPropGame } from "./odds-cache-file.js";
import type { SlateGame } from "./types.js";

export function payloadHasPlayerProps(data: unknown): boolean {
  const e = data as {
    bookmakers?: { markets?: { key?: string; outcomes?: unknown[] }[] }[];
  };
  for (const bm of e?.bookmakers ?? []) {
    for (const m of bm.markets ?? []) {
      if ((m.key ?? "").startsWith("player_") && (m.outcomes?.length ?? 0) > 0) return true;
    }
  }
  return false;
}

export function noteMissingPropGames(input: {
  prior: MissingPropGame[] | undefined;
  slateDate: string;
  slate: SlateGame[];
  /** gameId → odds payload from this pull; missing key means the game was not pulled. */
  payloadByGameId: Map<string, unknown>;
  now: Date;
  /** Only the official publish build records new gaps. Later runs only clear games that now have props. */
  recordNewGaps: boolean;
}): MissingPropGame[] {
  const nowMs = input.now.getTime();
  const prior = (input.prior ?? []).filter((g) => Date.parse(g.tip) > nowMs);
  const byId = new Map(prior.map((g) => [g.gameId, g]));
  for (const game of input.slate) {
    const tip = game.startTime ?? "";
    const tipMs = Date.parse(tip);
    if (!Number.isFinite(tipMs) || tipMs <= nowMs) {
      byId.delete(game.id);
      continue;
    }
    const payload = input.payloadByGameId.get(game.id);
    const has = payload != null && payloadHasPlayerProps(payload);
    if (has) {
      byId.delete(game.id);
      continue;
    }
    if (input.recordNewGaps && input.slateDate) {
      byId.set(game.id, {
        slateDate: input.slateDate,
        gameId: game.id,
        tip,
        away: game.awayTeam,
        home: game.homeTeam,
      });
    }
  }
  return [...byId.values()];
}

export function dueMissingPropGames(
  games: MissingPropGame[] | undefined,
  now: Date
): MissingPropGame[] {
  const nowMs = now.getTime();
  return (games ?? []).filter((g) => {
    const tip = Date.parse(g.tip);
    return Number.isFinite(tip) && tip > nowMs;
  });
}
