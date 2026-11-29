import type { MultiBet, PickLeg } from "./types.js";
import { gateMulti, type GateResult } from "./multi-gate.js";

type MarketRungCache = Map<string, PickLeg[]>;

export function pickFirstGatedMulti(
  candidates: MultiBet[],
  picksById: Map<string, PickLeg>,
  catalog: PickLeg[],
  mainPlay: MultiBet | undefined,
  rungCache: MarketRungCache
): { bet: MultiBet | null; rejections: string[][] } {
  const rejections: string[][] = [];
  for (const multi of candidates) {
    const legs = multi.legs.map((id) => picksById.get(id)).filter(Boolean) as PickLeg[];
    const result: GateResult = gateMulti(multi, legs, mainPlay, picksById, rungCache);
    if (result.ok) return { bet: multi, rejections };
    rejections.push(result.violations);
  }
  return { bet: null, rejections };
}

export function formatGateRejectionSummary(rejections: string[][]): string {
  const flat = rejections.flat();
  const unique: string[] = [];
  const seen = new Set<string>();
  for (const v of flat) {
    const key = v.replace(/^[^:]+:\s*/, "");
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(key);
    if (unique.length >= 3) break;
  }
  return unique.join("; ");
}