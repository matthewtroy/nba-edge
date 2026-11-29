import type { SlateGame } from "../lib/types.js";
import {
  countPropsListedGames,
  eventHasAuPlayerProps,
  matchOddsEventIdForGame,
  matchedSlateGamesForProbe,
  type OddsEventRow,
  type ProbedGameRow,
} from "../lib/publish-now-probe.js";
import { listOddsEvents, fetchProbePlayerPoints } from "./fetch/odds-events.js";

export interface PublishNowProbeResult {
  listed: number;
  total: number;
  remaining?: number;
  probedEventId?: string;
  probedGames: ProbedGameRow[];
  anyProbedHasProps: boolean;
  creditsUsed: number;
}

/** List events (free) + up to 3 AU prop probes (earliest tips); stop at first with props. */
export async function runPublishNowProbe(
  apiKey: string,
  slate: SlateGame[]
): Promise<PublishNowProbeResult> {
  const total = slate.length;
  const { events, remaining: remList } = await listOddsEvents(apiKey);
  let remaining = remList;
  const rows = events as OddsEventRow[];
  const targets = matchedSlateGamesForProbe(slate, rows);
  const probedGames: ProbedGameRow[] = [];
  let probedEventId: string | undefined;
  let anyProbedHasProps = false;
  let creditsUsed = 0;

  for (const game of targets) {
    const eventId = matchOddsEventIdForGame(game, rows);
    if (!eventId) continue;
    const probe = await fetchProbePlayerPoints(apiKey, eventId);
    creditsUsed += 1;
    if (probe.remaining != null) remaining = probe.remaining;
    const hasProps = eventHasAuPlayerProps(probe.data);
    probedGames.push({
      homeTeam: game.homeTeam,
      awayTeam: game.awayTeam,
      hasProps,
      eventId,
    });
    if (hasProps && !probedEventId) probedEventId = eventId;
    if (hasProps) {
      anyProbedHasProps = true;
      break;
    }
  }

  const { listed } = countPropsListedGames(slate, rows, anyProbedHasProps);
  return {
    listed,
    total,
    remaining,
    probedEventId,
    probedGames,
    anyProbedHasProps,
    creditsUsed,
  };
}