import { useCallback, useState } from "react";
import {
  BEST_SGM_HOME_RANGES,
  type BestSgmHomeRangeId,
} from "@lib/best-sgm-picker";

const STORAGE_KEY = "best-sgm-home-range";

function loadInitial(): BestSgmHomeRangeId {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw && raw in BEST_SGM_HOME_RANGES) return raw as BestSgmHomeRangeId;
  } catch {
    /* ignore */
  }
  return "best";
}

export function useBestSgmHomeRange() {
  const [rangeId, setRangeIdState] = useState<BestSgmHomeRangeId>(loadInitial);
  const setRangeId = useCallback((next: BestSgmHomeRangeId) => {
    setRangeIdState(next);
    localStorage.setItem(STORAGE_KEY, next);
  }, []);
  return {
    rangeId,
    setRangeId,
    range: BEST_SGM_HOME_RANGES[rangeId],
    ranges: Object.values(BEST_SGM_HOME_RANGES),
  };
}