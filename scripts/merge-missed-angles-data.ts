#!/usr/bin/env tsx
/** Merge config/missed-angles-seed.json into public/data/missed-angles.json for data-branch persist. */
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.join(root, "public/data/missed-angles.json");
const seed = path.join(root, "config/missed-angles-seed.json");

const seedBody = JSON.parse(fs.readFileSync(seed, "utf8")) as {
  entries: unknown[];
};
let existing: { entries: unknown[]; updatedAt?: string } = { entries: [] };
if (fs.existsSync(out)) {
  try {
    existing = JSON.parse(fs.readFileSync(out, "utf8")) as typeof existing;
  } catch {
    existing = { entries: [] };
  }
}
const byKey = new Map<string, unknown>();
for (const e of existing.entries) {
  const row = e as { slateDate?: string; playerId?: string };
  if (row.slateDate && row.playerId) byKey.set(`${row.slateDate}|${row.playerId}`, e);
}
for (const e of seedBody.entries) {
  const row = e as { slateDate?: string; playerId?: string };
  if (row.slateDate && row.playerId) byKey.set(`${row.slateDate}|${row.playerId}`, e);
}
const merged = {
  updatedAt: new Date().toISOString(),
  entries: [...byKey.values()],
};
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, JSON.stringify(merged, null, 2));
console.log(`missed-angles: ${merged.entries.length} entries → ${out}`);