/** Guard / wing / big groups for minutes redistribution (no cross-group wing↔big). */

export type PositionBucket = "guard" | "wing" | "big";

function tokenBucket(token: string): PositionBucket | "forward" {
  const t = token.toUpperCase().trim();
  if (t === "C" || t === "PF" || t.includes("F-C") || t === "F/C") return "big";
  if (t === "PG" || t === "SG" || t === "G" || t.endsWith("-G")) return "guard";
  if (t === "SF" || t === "GF" || t === "G-F" || t === "F-G") return "wing";
  /** Bare F is ambiguous (wing vs big) — split in weights. */
  if (t === "F") return "forward";
  if (t.includes("G")) return "guard";
  if (t.includes("C")) return "big";
  return "wing";
}

/** Split combo labels (e.g. G-F, PF-C) into weighted bucket shares summing to 1. */
export function positionBucketWeights(pos: string): Record<PositionBucket, number> {
  const raw = (pos ?? "G").toUpperCase().trim();
  const parts = raw.split(/[-/]/).filter(Boolean);
  const keys = parts.length ? parts : [raw];
  const w: Record<PositionBucket, number> = { guard: 0, wing: 0, big: 0 };
  for (const k of keys) {
    const b = tokenBucket(k);
    if (b === "forward") {
      w.wing += 0.5;
      w.big += 0.5;
    } else {
      w[b] += 1;
    }
  }
  const sum = w.guard + w.wing + w.big;
  if (sum < 1e-6) {
    w.guard = 1;
    return w;
  }
  w.guard /= sum;
  w.wing /= sum;
  w.big /= sum;
  return w;
}

export function positionGroup(pos: string): PositionBucket {
  const w = positionBucketWeights(pos);
  if (w.guard >= w.wing && w.guard >= w.big) return "guard";
  // Bare F ties wing/big — prefer wing (SF-like) as primary bucket.
  if (w.wing >= w.big && w.wing >= w.guard) return "wing";
  return "big";
}

/** Overlap weight for redistribution when `absentPos` is out (1 = same primary bucket only). */
export function positionOverlapWeight(beneficiaryPos: string, absentPos: string): number {
  const a = positionBucketWeights(absentPos);
  const b = positionBucketWeights(beneficiaryPos);
  return a.guard * b.guard + a.wing * b.wing + a.big * b.big;
}

export function absorbsAbsentMinutes(beneficiaryPos: string, absentPos: string): boolean {
  return positionOverlapWeight(beneficiaryPos, absentPos) > 0.25;
}