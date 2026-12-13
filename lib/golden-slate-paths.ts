import path from "path";
import { fileURLToPath } from "url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export const GOLDEN_SLATE_DATE = "2026-12-11";

export const GOLDEN_FIXTURE_SUBDIR = path.join(
  ROOT,
  "tests/fixtures/golden",
  GOLDEN_SLATE_DATE
);

/** Mirrors `public/data` layout for offline `runOfflineSlate`. */
export function goldenDataRoot(fixtureSubdir = GOLDEN_FIXTURE_SUBDIR): string {
  return path.join(fixtureSubdir, "data-root");
}

export const GOLDEN_SOURCE_ACTIONS_RUN = "48538518239";