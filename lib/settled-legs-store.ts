import fs from "fs";
import path from "path";
import type { SettledLegRecord } from "./settled-leg-record.js";
import { settledLegDedupeKey } from "./settled-leg-record.js";

const SETTLED_LEGS_DIR = "public/data/settled-legs";

export function settledLegsMonthFile(ymd: string): string {
  const ym = ymd.slice(0, 7);
  return `${SETTLED_LEGS_DIR}/${ym}.jsonl`;
}

export function readSettledLegsJsonl(absPath: string): SettledLegRecord[] {
  if (!fs.existsSync(absPath)) return [];
  const rows: SettledLegRecord[] = [];
  for (const line of fs.readFileSync(absPath, "utf8").split("\n")) {
    const t = line.trim();
    if (!t) continue;
    try {
      rows.push(JSON.parse(t) as SettledLegRecord);
    } catch {
      /* skip corrupt */
    }
  }
  return rows;
}

export function readAllSettledLegs(dataRoot: string): SettledLegRecord[] {
  const dir = path.join(dataRoot, SETTLED_LEGS_DIR);
  if (!fs.existsSync(dir)) return [];
  const out: SettledLegRecord[] = [];
  for (const name of fs.readdirSync(dir)) {
    if (!name.endsWith(".jsonl")) continue;
    out.push(...readSettledLegsJsonl(path.join(dir, name)));
  }
  return out;
}

export function appendSettledLegsJsonl(
  dataRoot: string,
  rows: SettledLegRecord[],
  existingKeys?: Set<string>
): number {
  if (!rows.length) return 0;
  const keys = existingKeys ?? new Set(readAllSettledLegs(dataRoot).map(settledLegDedupeKey));
  const byMonth = new Map<string, SettledLegRecord[]>();
  let added = 0;
  for (const row of rows) {
    const key = settledLegDedupeKey(row);
    if (keys.has(key)) continue;
    keys.add(key);
    added += 1;
    const rel = settledLegsMonthFile(row.slateDate);
    const month = rel.split("/").pop()!;
    const arr = byMonth.get(month) ?? [];
    arr.push(row);
    byMonth.set(month, arr);
  }
  for (const [month, batch] of byMonth) {
    const dir = path.join(dataRoot, SETTLED_LEGS_DIR);
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, month);
    const lines = batch.map((r) => JSON.stringify(r)).join("\n") + "\n";
    fs.appendFileSync(file, lines, "utf8");
  }
  return added;
}