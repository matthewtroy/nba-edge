import type { PickLeg } from "@lib/types";
import {
  hydratePickIndex,
  type PickIndexLeg,
  type PicksPlayersFile,
} from "@lib/picks-viewer-bundle";

/** Skip legacy picks.json when picks-index exists (including empty arrays). */
export function shouldFetchLegacyPicksJson(picksIndex: PickIndexLeg[] | null): boolean {
  return picksIndex == null;
}

export async function loadViewerPicks(
  fetchFile: <T>(file: string) => Promise<T>,
  prefix: string
): Promise<{
  picks: PickLeg[];
  picksIndexRows: PickIndexLeg[] | null;
  pickPlayers: PicksPlayersFile | null;
}> {
  const picksIndexOrNull = await fetchFile<PickIndexLeg[]>(`${prefix}picks-index.json`).catch(
    () => null
  );
  let picksLegacyOrNull: PickLeg[] | null = null;
  if (shouldFetchLegacyPicksJson(picksIndexOrNull)) {
    picksLegacyOrNull = await fetchFile<PickLeg[]>(`${prefix}picks.json`).catch(() => null);
  }
  if (
    picksIndexOrNull != null &&
    (picksIndexOrNull.length > 0 || picksLegacyOrNull == null)
  ) {
    return {
      picks: hydratePickIndex(picksIndexOrNull, null),
      picksIndexRows: picksIndexOrNull,
      pickPlayers: null,
    };
  }
  if (picksLegacyOrNull) {
    return { picks: picksLegacyOrNull, picksIndexRows: null, pickPlayers: null };
  }
  return { picks: [], picksIndexRows: null, pickPlayers: null };
}