#!/usr/bin/env npx tsx
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { execFileSync } from "child_process";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const EVIDENCE_MD = "public/data/evidence/playbook-report-latest.md";
const EVIDENCE_JSON = "public/data/evidence/playbook-report-latest.json";

function git(args: string[], cwd = root): string {
  return execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
}

export function persistPlaybookEvidence(md: string, json: object): { pushed: boolean; message: string } {
  const staging = fs.mkdtempSync(path.join("/tmp", "playbook-evidence-"));
  const relDir = path.join(staging, "public/data/evidence");
  fs.mkdirSync(relDir, { recursive: true });
  fs.writeFileSync(path.join(relDir, "playbook-report-latest.md"), md);
  fs.writeFileSync(path.join(relDir, "playbook-report-latest.json"), JSON.stringify(json, null, 2));

  try {
    git(["fetch", "origin", "data"]);
  } catch {
    return { pushed: false, message: "fetch origin data failed" };
  }

  const wt = path.join("/tmp", "nba-edge-data-wt");
  try {
    if (fs.existsSync(path.join(wt, ".git"))) {
      git(["worktree", "remove", "--force", wt], root);
    }
  } catch {
    /* stale */
  }
  try {
    git(["worktree", "prune"], root);
  } catch {
    /* ok */
  }
  try {
    git(["worktree", "add", "-B", "data", wt, "origin/data"]);
  } catch {
    try {
      git(["worktree", "add", "-B", "data", wt, "data"]);
    } catch (e) {
      return { pushed: false, message: `worktree: ${e}` };
    }
  }

  const dest = path.join(wt, "public/data/evidence");
  fs.mkdirSync(dest, { recursive: true });
  fs.copyFileSync(path.join(relDir, "playbook-report-latest.md"), path.join(dest, "playbook-report-latest.md"));
  fs.copyFileSync(path.join(relDir, "playbook-report-latest.json"), path.join(dest, "playbook-report-latest.json"));

  execFileSync(
    "git",
    ["add", "public/data/evidence/playbook-report-latest.md", "public/data/evidence/playbook-report-latest.json"],
    { cwd: wt, stdio: "ignore" }
  );
  let hasChanges = false;
  try {
    execFileSync("git", ["diff", "--staged", "--quiet"], { cwd: wt, stdio: "ignore" });
  } catch {
    hasChanges = true;
  }
  if (!hasChanges) {
    return { pushed: false, message: "no evidence changes on data branch" };
  }

  git(
    [
      "-c",
      "user.name=github-actions[bot]",
      "-c",
      "user.email=github-actions[bot]@users.noreply.github.com",
      "commit",
      "-m",
      "chore: playbook 17-slate evidence report",
    ],
    wt
  );
  git(["push", "origin", "data"], wt);
  return { pushed: true, message: `pushed ${EVIDENCE_MD} and ${EVIDENCE_JSON}` };
  // worktree removed by parent on VM recycle
}

const isMain =
  process.argv[1] != null && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const mdPath = process.argv[2];
  const jsonPath = process.argv[3];
  if (!mdPath || !jsonPath) {
    console.error("usage: persist-playbook-evidence.ts <md> <json>");
    process.exit(1);
  }
  const md = fs.readFileSync(mdPath, "utf8");
  const json = JSON.parse(fs.readFileSync(jsonPath, "utf8")) as object;
  const r = persistPlaybookEvidence(md, json);
  console.log(r.message);
  process.exit(r.pushed ? 0 : 0);
}