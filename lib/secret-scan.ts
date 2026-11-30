import fs from "fs";
import path from "path";
import { execFileSync } from "child_process";

export type SecretFinding = {
  rule: string;
  excerpt: string;
};

const QUERY_KEY_RULES: { rule: string; re: RegExp }[] = [
  { rule: "apiKey query param", re: /[?&]apiKey=([^&\s"'<>]+)/gi },
  { rule: "api_key query param", re: /[?&]api_key=([^&\s"'<>]+)/gi },
];

/** Values like test fixtures (`key`, `k`) are allowed; real Odds keys are long hex. */
export function apiKeyQueryValueLooksLeaked(value: string): boolean {
  const v = value.trim();
  if (!v || v === "REDACTED") return false;
  if (v === "key" || v === "k" || v === "test" || v === "your_key_here") return false;
  return /^[a-f0-9]{16,}$/i.test(v) || v.length >= 24;
}

const EMBEDDED_JSON_KEY = /"apiKey"\s*:\s*"([^"\\]+)"/gi;

const SUPABASE_JWT = /eyJ[a-zA-Z0-9_-]{20,}\.[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+/g;

/** Rough VAPID / PKCS8 private key material (never commit). */
const VAPID_PRIVATE =
  /-----BEGIN (?:EC )?PRIVATE KEY-----|NBA_EDGE_VAPID_PRIVATE_KEY\s*=\s*\S+/i;

export function scanTextForSecrets(
  text: string,
  opts?: { literalValues?: string[] }
): SecretFinding[] {
  const findings: SecretFinding[] = [];
  const literals = (opts?.literalValues ?? []).filter((s) => s.length >= 8);

  for (const { rule, re } of QUERY_KEY_RULES) {
    re.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text))) {
      const val = m[1];
      if (apiKeyQueryValueLooksLeaked(val)) {
        findings.push({
          rule,
          excerpt: redactExcerpt(m[0]),
        });
        break;
      }
    }
  }

  EMBEDDED_JSON_KEY.lastIndex = 0;
  let jm: RegExpExecArray | null;
  while ((jm = EMBEDDED_JSON_KEY.exec(text))) {
    if (apiKeyQueryValueLooksLeaked(jm[1])) {
      findings.push({ rule: "json apiKey field", excerpt: redactExcerpt(jm[0]) });
      break;
    }
  }

  if (SUPABASE_JWT.test(text)) {
    findings.push({ rule: "supabase jwt", excerpt: "eyJ…(jwt)" });
  }

  if (VAPID_PRIVATE.test(text)) {
    findings.push({ rule: "vapid private key", excerpt: "(private key material)" });
  }

  for (const lit of literals) {
    if (text.includes(lit)) {
      findings.push({ rule: "literal secret value", excerpt: "(env value match)" });
    }
  }

  return findings;
}

function redactExcerpt(s: string, max = 80): string {
  const t = s.replace(/apiKey=[^&\s]+/i, "apiKey=…").replace(/api_key=[^&\s]+/i, "api_key=…");
  return t.length <= max ? t : `${t.slice(0, max)}…`;
}

const SKIP_DIR = new Set([
  "node_modules",
  ".git",
  "dist",
  "pages-dist",
  ".vite",
]);

const SCAN_EXT = new Set([
  ".ts",
  ".tsx",
  ".js",
  ".jsx",
  ".json",
  ".sh",
  ".yml",
  ".yaml",
  ".md",
  ".html",
  ".env",
  ".example",
]);

const REPO_SCAN_SKIP_REL = new Set([
  "tests",
  "scripts/vapid-generate.ts",
]);

export function scanDirectoryForSecrets(
  rootDir: string,
  opts?: { literalValues?: string[]; relPrefix?: string; includeTests?: boolean }
): { path: string; findings: SecretFinding[] }[] {
  const hits: { path: string; findings: SecretFinding[] }[] = [];

  function walk(abs: string, rel: string): void {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(abs, { withFileTypes: true });
    } catch {
      return;
    }
    for (const ent of entries) {
      if (SKIP_DIR.has(ent.name)) continue;
      const absChild = path.join(abs, ent.name);
      const relChild = rel ? `${rel}/${ent.name}` : ent.name;
      if (ent.isDirectory()) {
        if (!opts?.includeTests && ent.name === "tests") continue;
        walk(absChild, relChild);
        continue;
      }
      if (!opts?.includeTests && REPO_SCAN_SKIP_REL.has(relChild)) continue;
      const ext = path.extname(ent.name).toLowerCase();
      if (!SCAN_EXT.has(ext)) continue;
      let text: string;
      try {
        text = fs.readFileSync(absChild, "utf8");
      } catch {
        continue;
      }
      const findings = scanTextForSecrets(text, opts);
      if (findings.length) {
        const display = opts?.relPrefix ? `${opts.relPrefix}/${relChild}` : relChild;
        hits.push({ path: display, findings });
      }
    }
  }

  walk(rootDir, "");
  return hits;
}

/** List `public/data` paths on origin/data via git ls-tree. */
export function listDataBranchPublicDataPaths(repoRoot: string): string[] {
  try {
    const raw = execFileSync(
      "git",
      ["ls-tree", "-r", "--name-only", "origin/data", "public/data"],
      { cwd: repoRoot, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }
    );
    return raw.split("\n").filter((l) => l.length > 0);
  } catch {
    return [];
  }
}

export function scanDataBranchTree(
  repoRoot: string,
  opts?: { literalValues?: string[] }
): { path: string; findings: SecretFinding[] }[] {
  const paths = listDataBranchPublicDataPaths(repoRoot);
  const hits: { path: string; findings: SecretFinding[] }[] = [];
  for (const rel of paths) {
    if (!rel.endsWith(".json") && !rel.endsWith(".json.gz")) continue;
    try {
      const raw = execFileSync("git", ["show", `origin/data:${rel}`], {
        cwd: repoRoot,
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
      });
      if (rel.endsWith(".json.gz")) {
        continue;
      }
      const findings = scanTextForSecrets(raw, opts);
      if (findings.length) hits.push({ path: rel, findings });
    } catch {
      /* missing blob */
    }
  }
  return hits;
}