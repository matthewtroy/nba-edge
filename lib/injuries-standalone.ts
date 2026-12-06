import type { InjuryEntry, InjuryStatus, SlateGame } from "./types.js";
import { injuriesForInjuryPanel } from "./injuries-at-tip.js";
import { sortInjuriesForDisplay } from "./injuries-search.js";
import { attachInjuriesToSlate } from "./injury-slate-merge.js";

const PANEL_STATUSES = new Set<InjuryStatus>(["Out", "Doubtful", "Questionable"]);

export interface InjuryTeamBlock {
  gameId: string;
  teamId: string;
  teamName: string;
  tipIso: string;
  injuries: InjuryEntry[];
}

export interface InjuryGameGroup {
  gameId: string;
  tipIso: string;
  awayTeam: string;
  homeTeam: string;
  teams: InjuryTeamBlock[];
}

/** Live injuries for viewer today + optional next slate, tip order, grouped by team. */
export function standaloneInjuryBlocks(input: {
  today: { slate: SlateGame[]; injuries: InjuryEntry[]; injuriesAtTip?: InjuryEntry[] };
  next?: { slate: SlateGame[]; injuries: InjuryEntry[]; injuriesAtTip?: InjuryEntry[] } | null;
  now: Date;
}): InjuryTeamBlock[] {
  const blocks: InjuryTeamBlock[] = [];
  const seen = new Set<string>();
  const segments = [
    { label: "today", ...input.today },
    ...(input.next?.slate.length ? [{ label: "next", ...input.next }] : []),
  ] as const;
  for (const seg of segments) {
    const aligned = attachInjuriesToSlate(seg.injuries, seg.slate);
    const panel = injuriesForInjuryPanel(
      aligned,
      seg.injuriesAtTip,
      seg.slate,
      input.now
    ).filter((row) => PANEL_STATUSES.has(row.status));
    const slateOrder = [...seg.slate].sort(
      (a, b) => Date.parse(a.startTime) - Date.parse(b.startTime)
    );
    for (const game of slateOrder) {
      const byTeam = new Map<string, InjuryEntry[]>();
      for (const inj of panel.filter((r) => r.gameId === game.id)) {
        const key = inj.teamId || inj.teamName;
        const arr = byTeam.get(key) ?? [];
        arr.push(inj);
        byTeam.set(key, arr);
      }
      const teamOrder = [game.awayTeamId, game.homeTeamId].map(String);
      const teams = [...byTeam.entries()].sort((a, b) => {
        const ai = teamOrder.indexOf(String(a[0]));
        const bi = teamOrder.indexOf(String(b[0]));
        if (ai >= 0 || bi >= 0) {
          return (ai < 0 ? 99 : ai) - (bi < 0 ? 99 : bi);
        }
        return (a[1][0]?.teamName ?? "").localeCompare(b[1][0]?.teamName ?? "");
      });
      for (const [teamKey, list] of teams) {
        const rowKey = `${game.id}:${teamKey}`;
        if (seen.has(rowKey)) continue;
        seen.add(rowKey);
        blocks.push({
          gameId: game.id,
          teamId: list[0]?.teamId ?? teamKey,
          teamName: list[0]?.teamName ?? teamKey,
          tipIso: game.startTime,
          injuries: sortInjuriesForDisplay(list),
        });
      }
    }
  }
  // Tip order only — keep away-then-home insertion order within a game.
  blocks.sort((a, b) => Date.parse(a.tipIso) - Date.parse(b.tipIso));
  return blocks;
}

/** Group team blocks by game tip order for the Injuries tab. */
export function groupInjuryBlocksByGame(
  blocks: InjuryTeamBlock[],
  slate: SlateGame[]
): InjuryGameGroup[] {
  const byId = new Map(slate.map((g) => [g.id, g]));
  const groups: InjuryGameGroup[] = [];
  const indexByGame = new Map<string, number>();
  for (const block of blocks) {
    let idx = indexByGame.get(block.gameId);
    if (idx === undefined) {
      const game = byId.get(block.gameId);
      idx = groups.length;
      indexByGame.set(block.gameId, idx);
      groups.push({
        gameId: block.gameId,
        tipIso: block.tipIso,
        awayTeam: game?.awayTeam ?? "",
        homeTeam: game?.homeTeam ?? "",
        teams: [],
      });
    }
    groups[idx]!.teams.push(block);
  }
  return groups;
}

export function clearQuestionableAsOutStorage(): void {
  try {
    localStorage.removeItem("nba-edge-questionable-as-out");
  } catch {
    /* ignore */
  }
}
