import type { MultiBet, PickLeg, SlateGame } from "./types.js";
import type { FrozenGamesSgms } from "./games-sgm-freeze.js";
import { frozenGameSgmBlocks } from "./games-sgm-freeze.js";
import { gameSgmBlocks, type GameSgmBlock } from "./games-sgm.js";
import { gameStarted } from "./slate-tip-freeze.js";
import type { GamesSgmStyle } from "./games-sgm-style.js";

export function gameSgmUseFrozenPublish(
  game: SlateGame,
  now: Date,
  frozen?: FrozenGamesSgms
): boolean {
  return Boolean(frozen) && gameStarted(game, now);
}

/** Per-game: frozen publish after tip; live rebuild before tip. */
export function gameSgmViewerBlocks(
  slate: SlateGame[],
  picks: PickLeg[],
  multis: MultiBet[],
  picksById: Map<string, PickLeg>,
  preset: { label: string; min: number; max: number },
  roughiesEnabled: boolean,
  style: GamesSgmStyle,
  frozen: FrozenGamesSgms | undefined,
  now: Date
): GameSgmBlock[] {
  const live = gameSgmBlocks(
    slate,
    picks,
    multis,
    picksById,
    preset.min,
    preset.max,
    roughiesEnabled,
    style
  );
  if (!frozen || roughiesEnabled) return live;
  const frozenBlocks = frozenGameSgmBlocks(slate, frozen, preset, picksById, style);
  return live.map((block, i) => {
    if (!gameSgmUseFrozenPublish(block.game, now, frozen)) return block;
    const fb = frozenBlocks[i];
    return {
      ...fb,
      sgmLegs: block.sgmLegs,
      crossGameLegs: block.crossGameLegs,
      boostLegs: block.boostLegs,
    };
  });
}
