#!/usr/bin/env npx tsx
/**
 * Pre-persist guard: abort if staging public/data contains leaked secrets.
 * Usage: tsx scripts/persist-secret-guard.ts <staging/public/data>
 */
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { scanTextForSecrets } from "../lib/secret-scan.js";
import { loadOddsApiKey } from "./lib/env.js";
import { loadSupabaseConfig } from "./lib/supabase-env.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const staging = process.argv[2];

if (!staging || !fs.existsSync(staging)) {
  console.error("Usage: tsx scripts/persist-secret-guard.ts <staging/public/data>");
  process.exit(2);
}

function literalValues(): string[] {
  const vals: string[] = [];
  const odds = loadOddsApiKey(root);
  if (odds) vals.push(odds);
  const { secretKey } = loadSupabaseConfig(root);
  if (secretKey) vals.push(secretKey);
  const vapid = process.env.NBA_EDGE_VAPID_PRIVATE_KEY?.trim();
  if (vapid) vals.push(vapid);
  return vals;
}

function walk(dir: string, files: string[] = []): string[] {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, ent.name);
    if (ent.isDirectory()) walk(abs, files);
    else if (ent.isFile()) files.push(abs);
  }
  return files;
}

const literals = literalValues();
const hits: { file: string; findings: ReturnType<typeof scanTextForSecrets> }[] = [];

for (const file of walk(staging)) {
  const ext = path.extname(file).toLowerCase();
  if (ext !== ".json" && ext !== ".txt" && ext !== ".md") continue;
  let text: string;
  try {
    text = fs.readFileSync(file, "utf8");
  } catch {
    continue;
  }
  const findings = scanTextForSecrets(text, { literalValues: literals });
  if (findings.length) {
    hits.push({ file: path.relative(staging, file), findings });
  }
}

if (hits.length) {
  console.error("persist secret guard: blocked — leaked secrets in staged data:");
  for (const h of hits) {
    console.error(`  ${h.file}: ${h.findings.map((f) => f.rule).join(", ")}`);
  }
  process.exit(1);
}

console.log("persist secret guard: ok");
process.exit(0);