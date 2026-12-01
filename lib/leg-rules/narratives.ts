import fs from "fs";
import path from "path";
import type { PickLeg } from "../types.js";
import type { Market } from "../types.js";

export type NarrativeEntry = {
  playerName: string;
  slateDate: string;
  note: string;
  adjustment?: Partial<Record<"pts" | "reb" | "ast" | "3pm", number>>;
  expires?: string;
};

export type NarrativesFile = { entries: NarrativeEntry[] };

const CONFIG = path.join(import.meta.dirname, "..", "..", "config/narratives.json");

export function loadNarratives(rootDir?: string): NarrativesFile {
  const p = rootDir ? path.join(rootDir, "config/narratives.json") : CONFIG;
  if (!fs.existsSync(p)) return { entries: [] };
  try {
    return JSON.parse(fs.readFileSync(p, "utf8")) as NarrativesFile;
  } catch {
    return { entries: [] };
  }
}

function marketKey(market: Market): keyof NonNullable<NarrativeEntry["adjustment"]> | null {
  if (market === "pts" || market === "q1pts") return "pts";
  if (market === "reb" || market === "q1reb") return "reb";
  if (market === "ast" || market === "q1ast") return "ast";
  if (market === "3pm") return "3pm";
  return null;
}

function narrativeActive(entry: NarrativeEntry, slateDate: string): boolean {
  if (entry.slateDate !== slateDate) return false;
  if (entry.expires && slateDate > entry.expires) return false;
  return true;
}

/** Reason-only narrative adjustment — never adds tags on its own. */
export function applyNarrativeRules(
  picks: PickLeg[],
  slateDate: string,
  rootDir?: string
): void {
  const file = loadNarratives(rootDir);
  for (const entry of file.entries) {
    if (!narrativeActive(entry, slateDate)) continue;
    for (const leg of picks) {
      if (leg.playerName !== entry.playerName) continue;
      const mk = marketKey(leg.market);
      const delta = mk && entry.adjustment?.[mk] != null ? entry.adjustment[mk]! : 0;
      if (delta) {
        const base = leg.modelProbability ?? leg.probability;
        leg.modelProbability = Math.max(0.05, Math.min(0.95, base + delta));
        if (leg.preBlendModelProbability != null) {
          leg.preBlendModelProbability = leg.modelProbability;
        }
      }
      const has = leg.reasons?.some((r) => r.text === entry.note);
      if (!has) {
        leg.reasons = [...(leg.reasons ?? []), { type: "context", text: entry.note }];
      }
    }
  }
}