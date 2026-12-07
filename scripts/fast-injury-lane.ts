import { fileURLToPath } from "url";
import path from "path";
import { runInjurySweep } from "./injury-sweep.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

/**
 * Lightweight injury refresh: official NBA PDF (+ ESPN fallback), injuries.json +
 * news-events, push alerts. No Odds API, no CLV, no card rebuild.
 */
export async function runFastInjuryLane(): Promise<void> {
  process.chdir(rootDir);
  await runInjurySweep({
    source: "injury-sweep",
    skipClv: true,
    skipNewsOdds: true,
    rostersFromFile: true,
    fastInjuryNotify: true,
    requireFastWindow: process.env.FAST_INJURY_REQUIRE_WINDOW !== "0",
  });
}

async function main(): Promise<void> {
  await runFastInjuryLane();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});