#!/usr/bin/env npx tsx
/**
 * One-event AU market probe (≤5 markets / ≤5 credits). Requires ODDS_API_KEY.
 */
import {
  listOddsEvents,
  fetchProbeExtendedMarkets,
  matchOddsEventId,
} from "./fetch/odds-events.js";
import { oddsMarketsForProbe } from "../lib/odds-coverage.js";
import {
  probeIncludedExtraMarkets,
  summarizeEventMarketProbe,
} from "../lib/odds-market-probe.js";

async function main() {
  const apiKey = process.env.ODDS_API_KEY;
  if (!apiKey) {
    console.error("odds probe: set ODDS_API_KEY");
    process.exit(1);
  }
  const markets = oddsMarketsForProbe();
  const { events, remaining: afterList } = await listOddsEvents(apiKey);
  const event = events[0];
  if (!event) {
    console.error("odds probe: no events");
    process.exit(1);
  }
  const { data, remaining: afterProbe } = await fetchProbeExtendedMarkets(
    apiKey,
    event.id,
    markets
  );
  const rows = summarizeEventMarketProbe(data);
  const included = probeIncludedExtraMarkets(rows);
  console.log(
    JSON.stringify(
      {
        eventId: event.id,
        match: `${event.away_team} @ ${event.home_team}`,
        creditsUsed: 1 + markets.length,
        remainingAfterList: afterList,
        remainingAfterProbe: afterProbe,
        marketsRequested: markets,
        rows,
        includedOnPull: included,
      },
      null,
      2
    )
  );
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});