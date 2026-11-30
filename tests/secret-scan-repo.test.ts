import { describe, expect, it } from "vitest";
import path from "path";
import { fileURLToPath } from "url";
import { scanDirectoryForSecrets } from "../lib/secret-scan";
import { scanTextForSecrets } from "../lib/secret-scan";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

describe("secret scan repo", () => {
  it("detects leaked apiKey in arbitrary text (used by tests)", () => {
    const leaked =
      "https://api.example/events?apiKey=207b2de17ecdbd2966c5114654aae86d";
    expect(scanTextForSecrets(leaked).length).toBeGreaterThan(0);
  });

  it("repo scan excludes tests/ fixtures", () => {
    const hits = scanDirectoryForSecrets(repoRoot, { relPrefix: "." }).filter((h) => {
      const p = h.path.replace(/^\.\//, "");
      return !p.startsWith("public/data/");
    });
    expect(hits.some((h) => h.path.includes("redact-url.test"))).toBe(false);
  });
});