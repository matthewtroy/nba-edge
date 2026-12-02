export type LegRow = {
  key: string;
  date: string;
  family: string;
  price: number;
  hit: boolean;
  profit: number;
  gameId: string;
  bookie: string;
  playerId: string;
};

export type FamilySplitStats = {
  family: string;
  discoveryLegs: number;
  discoveryHits: number;
  discoveryHr: number;
  discoveryImplied: number;
  discoveryRoi: number;
  holdoutLegs: number;
  holdoutHits: number;
  holdoutHr: number;
  holdoutImplied: number;
  holdoutRoi: number;
  bootstrapRoiCiLow: number;
  bootstrapRoiCiHigh: number;
};

export function roiFromRows(rows: { profit: number }[]): number {
  const n = rows.length;
  if (!n) return 0;
  return rows.reduce((s, r) => s + r.profit, 0) / n;
}

export function hitRateFromRows(rows: { hit: boolean }[]): number {
  const n = rows.length;
  if (!n) return 0;
  return rows.filter((r) => r.hit).length / n;
}

export function impliedFromRows(rows: { price: number }[]): number {
  const n = rows.length;
  if (!n) return 0;
  return rows.reduce((s, r) => s + 1 / r.price, 0) / n;
}

export function bootstrapRoiCi(
  profits: number[],
  iterations = 400,
  seed = 42
): { low: number; high: number } {
  if (profits.length < 2) return { low: 0, high: 0 };
  let s = seed;
  const rand = () => {
    s = (s * 1103515245 + 12345) & 0x7fffffff;
    return s / 0x7fffffff;
  };
  const samples: number[] = [];
  const n = profits.length;
  for (let i = 0; i < iterations; i++) {
    let sum = 0;
    for (let j = 0; j < n; j++) {
      sum += profits[rand() * n | 0]!;
    }
    samples.push(sum / n);
  }
  samples.sort((a, b) => a - b);
  const lo = samples[Math.floor(0.05 * (samples.length - 1))] ?? 0;
  const hi = samples[Math.floor(0.95 * (samples.length - 1))] ?? 0;
  return { low: lo, high: hi };
}

export function summarizeFamilies(
  rows: LegRow[],
  discoveryDates: Set<string>,
  holdoutDates: Set<string>
): FamilySplitStats[] {
  const byFamily = new Map<string, { disc: LegRow[]; hold: LegRow[] }>();
  for (const r of rows) {
    const bucket = byFamily.get(r.family) ?? { disc: [], hold: [] };
    if (discoveryDates.has(r.date)) bucket.disc.push(r);
    else if (holdoutDates.has(r.date)) bucket.hold.push(r);
    byFamily.set(r.family, bucket);
  }
  const out: FamilySplitStats[] = [];
  for (const [family, { disc, hold }] of byFamily) {
    const holdProfits = hold.map((r) => r.profit);
    const ci = bootstrapRoiCi(holdProfits);
    out.push({
      family,
      discoveryLegs: disc.length,
      discoveryHits: disc.filter((r) => r.hit).length,
      discoveryHr: hitRateFromRows(disc),
      discoveryImplied: impliedFromRows(disc),
      discoveryRoi: roiFromRows(disc),
      holdoutLegs: hold.length,
      holdoutHits: hold.filter((r) => r.hit).length,
      holdoutHr: hitRateFromRows(hold),
      holdoutImplied: impliedFromRows(hold),
      holdoutRoi: roiFromRows(hold),
      bootstrapRoiCiLow: ci.low,
      bootstrapRoiCiHigh: ci.high,
    });
  }
  return out.sort((a, b) => b.holdoutRoi - a.holdoutRoi);
}

export type MultiCardStats = {
  family: string;
  legsPerMulti: 2 | 3;
  discoveryMultis: number;
  discoveryRoi: number;
  holdoutMultis: number;
  holdoutRoi: number;
};

export function multiCardRoiForFamily(
  rows: LegRow[],
  discoveryDates: Set<string>,
  holdoutDates: Set<string>,
  legsPerMulti: 2 | 3
): MultiCardStats | null {
  if (!rows.length) return null;
  const family = rows[0]!.family;
  function multisForSplit(splitRows: LegRow[]): { n: number; roi: number } {
    const bySlateBookie = new Map<string, LegRow[]>();
    for (const r of splitRows) {
      const k = `${r.date}|${r.bookie}`;
      const arr = bySlateBookie.get(k) ?? [];
      arr.push(r);
      bySlateBookie.set(k, arr);
    }
    let multis = 0;
    let profit = 0;
    for (const legs of bySlateBookie.values()) {
      const byGame = new Map<string, LegRow[]>();
      for (const leg of legs) {
        const g = byGame.get(leg.gameId) ?? [];
        g.push(leg);
        byGame.set(leg.gameId, g);
      }
      const picks = [...byGame.values()].map((arr) => arr[0]!).filter(Boolean);
      if (picks.length < legsPerMulti) continue;
      const choose = (arr: LegRow[], k: number, start: number, chosen: LegRow[]) => {
        if (chosen.length === k) {
          const games = new Set(chosen.map((l) => l.gameId));
          if (games.size !== k) return;
          const allHit = chosen.every((l) => l.hit);
          const total = chosen.reduce((p, l) => p * l.price, 1);
          multis += 1;
          profit += allHit ? total - 1 : -1;
          return;
        }
        if (start >= arr.length) return;
        choose(arr, k, start + 1, chosen);
        choose(arr, k, start + 1, [...chosen, arr[start]!]);
      };
      choose(picks, legsPerMulti, 0, []);
    }
    return { n: multis, roi: multis ? profit / multis : 0 };
  }
  const disc = rows.filter((r) => discoveryDates.has(r.date));
  const hold = rows.filter((r) => holdoutDates.has(r.date));
  const d = multisForSplit(disc);
  const h = multisForSplit(hold);
  return {
    family,
    legsPerMulti,
    discoveryMultis: d.n,
    discoveryRoi: d.roi,
    holdoutMultis: h.n,
    holdoutRoi: h.roi,
  };
}