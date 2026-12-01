import type { InjuryEntry, InjuryStatus } from "./types.js";
import type { InjuryTeamBlock } from "./injuries-standalone.js";
import { playerFirstName } from "./player-first-name.js";

const STATUS_RANK: Record<InjuryStatus, number> = {
  Out: 0,
  Doubtful: 1,
  Questionable: 2,
  Probable: 3,
  Available: 4,
};

export function injuryStatusSortKey(status: InjuryStatus): number {
  return STATUS_RANK[status] ?? 5;
}

/** Players A–Z by first name within a team block. */
export function sortInjuriesForDisplay(entries: InjuryEntry[]): InjuryEntry[] {
  return [...entries].sort((a, b) =>
    playerFirstName(a.playerName).localeCompare(playerFirstName(b.playerName))
  );
}

export function filterInjuryBlocks(
  blocks: InjuryTeamBlock[],
  query: string
): InjuryTeamBlock[] {
  const q = query.trim().toLowerCase();
  if (!q) return blocks;
  return blocks
    .map((block) => ({
      ...block,
      injuries: block.injuries.filter(
        (inj) =>
          inj.playerName.toLowerCase().includes(q) ||
          block.teamName.toLowerCase().includes(q) ||
          inj.teamName.toLowerCase().includes(q)
      ),
    }))
    .filter((block) => block.injuries.length > 0);
}