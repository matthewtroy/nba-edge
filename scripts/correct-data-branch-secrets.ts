#!/usr/bin/env npx tsx
/**
 * Rewrite history probe JSON with redacted URLs; scan public/data for leaked keys.
 */
import fs from "fs";
import path from "path";
import { execFileSync } from "child_process";
import { fileURLToPath } from "url";
import { redactUrl } from "../lib/redact-url.js";
import { scanDirectoryForSecrets, scanDataBranchTree } from "../lib/secret-scan.js";
import { loadOddsApiKey } from "./lib/env.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dataRoot = path.join(root, "public/data");

function rewriteProbeFiles(): string[] {
  const historyDir = path.join(dataRoot, "history");
  if (!fs.existsSync(historyDir)) return [];
  const changed: string[] = [];
  for (const name of fs.readdirSync(historyDir)) {
    if (!name.startsWith("probe-") || !name.endsWith(".json")) continue;
    const file = path.join(historyDir, name);
    let probe: {
      eventsUrl?: string;
      eventsIso?: string;
      stepA?: { status?: number };
      verdict?: { access?: string; accessDetail?: string };
    };
    try {
      probe = JSON.parse(fs.readFileSync(file, "utf8")) as typeof probe;
    } catch {
      continue;
    }
    let dirty = false;
    if (typeof probe.eventsUrl === "string") {
      let next = redactUrl(probe.eventsUrl);
      next = next.replace("%3A00%3A00.000Z", "%3A00%3A00Z");
      if (next !== probe.eventsUrl) {
        probe.eventsUrl = next;
        dirty = true;
      }
    }
    if (typeof probe.eventsIso === "string" && /\.\d{3}Z$/.test(probe.eventsIso)) {
      probe.eventsIso = probe.eventsIso.replace(/\.\d{3}Z$/, "Z");
      dirty = true;
    }
    const st = probe.stepA?.status;
    if (st === 422 && probe.verdict?.access === "ok") {
      probe.verdict = {
        access: "invalid_request",
        accessDetail: "invalid request (422, stored row corrected — re-run probe for body)",
      };
      dirty = true;
    } else if (st === 429 && probe.verdict?.access === "ok") {
      probe.verdict = {
        access: "rate_limited",
        accessDetail: "rate limited (429, stored row corrected)",
      };
      dirty = true;
    } else if ((st === 401 || st === 403) && probe.verdict?.access === "ok") {
      probe.verdict = {
        access: "denied",
        accessDetail: `denied (${st}, stored row corrected)`,
      };
      dirty = true;
    }

    if (dirty) {
      fs.writeFileSync(file, `${JSON.stringify(probe, null, 2)}\n`);
      changed.push(name);
    }
  }
  return changed;
}

const rewritten = rewriteProbeFiles();
if (rewritten.length) {
  console.log(`data correction: redacted probe file(s): ${rewritten.join(", ")}`);
} else {
  console.log("data correction: no probe files needed rewrite");
}

const literals: string[] = [];
const odds = loadOddsApiKey(root);
if (odds) literals.push(odds);

const localHits = scanDirectoryForSecrets(dataRoot, { literalValues: literals, relPrefix: "public/data" });
if (localHits.length) {
  console.log("data correction: secrets in working tree public/data:");
  for (const h of localHits) {
    console.log(`  ${h.path}: ${h.findings.map((f) => f.rule).join(", ")}`);
  }
} else {
  console.log("data correction: working tree public/data clean");
}

try {
  execFileSync("git", ["fetch", "origin", "data"], { cwd: root, stdio: "ignore" });
} catch {
  /* */
}

const branchHits = scanDataBranchTree(root, { literalValues: literals });
if (branchHits.length) {
  console.log("data correction: secrets on origin/data (re-push probe after redaction):");
  for (const h of branchHits) {
    console.log(`  ${h.path}: ${h.findings.map((f) => f.rule).join(", ")}`);
  }
} else {
  console.log("data correction: origin/data scan clean");
}