import { useCallback, useState } from "react";
import type { GamesSgmStyle } from "@lib/games-sgm-style";

export const GAMES_SGM_STYLE_STORAGE_KEY = "games-sgm-style";

function loadInitial(): GamesSgmStyle {
  try {
    const raw = localStorage.getItem(GAMES_SGM_STYLE_STORAGE_KEY);
    if (raw === "highProbability" || raw === "high") return "highProbability";
    if (raw === "value") return "value";
  } catch {
    /* ignore */
  }
  return "value";
}

export function useGamesSgmStyle() {
  const [style, setStyleState] = useState<GamesSgmStyle>(loadInitial);
  const setStyle = useCallback((next: GamesSgmStyle) => {
    setStyleState(next);
    localStorage.setItem(GAMES_SGM_STYLE_STORAGE_KEY, next);
  }, []);
  return { style, setStyle };
}