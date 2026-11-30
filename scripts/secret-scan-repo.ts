#!/usr/bin/env npx tsx
/** CI: scan tracked repo sources for committed secrets (excludes public/data on main). */
import path from "path";
import { fileURLToPath } from "url";
import { scanDirectoryForSecrets, scanDataBranchTree } from "../lib/secret-scan.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const repoHits = scanDirectoryForSecrets(root, {
  relPrefix: ".",
}).filter((h) => {
  const p = h.path.replace(/^\.\//, "");
  if (p.startsWith("public/data/")) return false;
  if (p.startsWith("node_modules/")) return false;
  return true;
});

let failed = false;
if (repoHits.length) {
  failed = true;
  console.error("secret-scan repo: findings:");
  for (const h of repoHits) {
    console.error(`  ${h.path}: ${h.findings.map((f) => f.rule).join(", ")}`);
  }
} else {
  console.log("secret-scan repo: ok");
}

const dataHits = scanDataBranchTree(root);
if (dataHits.length) {
  console.error("secret-scan data branch: findings (fix on data branch):");
  for (const h of dataHits) {
    console.error(`  ${h.path}: ${h.findings.map((f) => f.rule).join(", ")}`);
  }
  failed = true;
} else {
  console.log("secret-scan data branch: ok");
}

process.exit(failed ? 1 : 0);