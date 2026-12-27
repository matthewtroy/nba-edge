import type { InjuryEntry } from "@lib/types";
import type { GameLogCacheFile } from "@lib/game-log-cache-ui";
import { legRowReasonInjuryOpts } from "@lib/game-log-cache-ui";
import type { LegRowReasonOpts } from "@lib/leg-row-reasons";

let cachedKey = "";
let cachedOpts: LegRowReasonOpts | undefined;

function fingerprint(
  liveInjuries: InjuryEntry[],
  injuriesAtTip: InjuryEntry[] | undefined,
  cache: GameLogCacheFile | null | undefined,
  slateVersion: string
): string {
  const inj = liveInjuries.length;
  const tip = injuriesAtTip?.length ?? 0;
  const cacheKeys = cache ? Object.keys(cache).length : 0;
  return `${slateVersion}|${inj}|${tip}|${cacheKeys}`;
}

export function cachedLegRowReasonInjuryOpts(
  liveInjuries: InjuryEntry[],
  injuriesAtTip: InjuryEntry[] | undefined,
  cache: GameLogCacheFile | null | undefined,
  slateVersion: string
): LegRowReasonOpts | undefined {
  const key = fingerprint(liveInjuries, injuriesAtTip, cache, slateVersion);
  if (key === cachedKey) return cachedOpts;
  cachedOpts = legRowReasonInjuryOpts(liveInjuries, injuriesAtTip, cache);
  cachedKey = key;
  return cachedOpts;
}

export function clearLegReasonOptsCacheForTests(): void {
  cachedKey = "";
  cachedOpts = undefined;
}