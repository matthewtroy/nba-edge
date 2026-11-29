import fs from "fs";
import path from "path";
import type { OfficialCardFile, OfficialLegSnapshot } from "./official-card-time.js";
import type { ClvLegRecord } from "./clv-store.js";
import type { PickLeg } from "./types.js";

export function applyClosingToPickLeg(leg: PickLeg, rec: ClvLegRecord): void {
  if (rec.closingPrice != null && rec.closingPrice > 1) {
    leg.closingPrice = rec.closingPrice;
  }
  if (rec.closingBestPrice != null && rec.closingBestPrice > 1) {
    leg.closingBestPrice = rec.closingBestPrice;
  }
  if (rec.closingBestBookie) {
    leg.closingBestBookie = rec.closingBestBookie;
  }
  if (rec.closingAt) leg.closingAt = rec.closingAt;
}

export function applyClosingToOfficialSnapshot(
  snap: OfficialLegSnapshot,
  rec: ClvLegRecord
): void {
  if (rec.closingPrice != null && rec.closingPrice > 1) {
    snap.closingPrice = rec.closingPrice;
  }
  if (rec.closingBestPrice != null && rec.closingBestPrice > 1) {
    snap.closingBestPrice = rec.closingBestPrice;
  }
  if (rec.closingAt) snap.closingAt = rec.closingAt;
}

export function persistClosingSnapshots(
  picks: PickLeg[],
  picksPath: string,
  official: OfficialCardFile | null,
  officialPath: string | null,
  records: ClvLegRecord[]
): void {
  if (!records.length) return;
  const byId = new Map(records.map((r) => [r.legId, r]));
  let picksChanged = false;
  for (const leg of picks) {
    const rec = byId.get(leg.id);
    if (!rec) continue;
    applyClosingToPickLeg(leg, rec);
    picksChanged = true;
  }
  if (picksChanged && picksPath) {
    fs.writeFileSync(picksPath, `${JSON.stringify(picks, null, 2)}\n`);
  }
  if (official?.legSnapshots && officialPath) {
    let cardChanged = false;
    for (const rec of records) {
      const snap = official.legSnapshots[rec.legId];
      if (!snap) continue;
      applyClosingToOfficialSnapshot(snap, rec);
      cardChanged = true;
    }
    if (cardChanged) {
      fs.writeFileSync(officialPath, `${JSON.stringify(official, null, 2)}\n`);
    }
  }
}