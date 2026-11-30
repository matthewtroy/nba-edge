import fs from "fs";
import path from "path";
import type { InjuryEntry, PickLeg, SlateGame } from "./types.js";
import { loadGameLogCache } from "./game-log-cache.js";
import { readRostersFile } from "./rosters-file.js";
import { slateDataDir } from "./data-index.js";
import { buildMinutesValidateReport, type MinutesValidateReport } from "./minutes-validate-report.js";
import type { MissedAnglesFile } from "./missed-angles.js";

function readJson<T>(p: string): T | null {
  if (!fs.existsSync(p)) return null;
  try {
    return JSON.parse(fs.readFileSync(p, "utf8")) as T;
  } catch {
    return null;
  }
}

export function writeMinutesEvidenceFile(
  dataRoot: string,
  report: MinutesValidateReport
): string {
  const dir = path.join(dataRoot, "evidence");
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${report.slateDate}.json`);
  fs.writeFileSync(file, JSON.stringify(report, null, 2));
  return file;
}

export function appendMinutesEvidenceForSlate(
  rootDir: string,
  slateDate: string,
  finalGameIds?: Set<string>
): MinutesValidateReport | null {
  const dataRoot = path.join(rootDir, "public/data");
  const slateDir = slateDataDir(dataRoot, slateDate);
  const picks = readJson<PickLeg[]>(path.join(slateDir, "picks.json"));
  const slate = readJson<SlateGame[]>(path.join(slateDir, "slate.json"));
  if (!picks?.length || !slate?.length) return null;
  const injuries = readJson<InjuryEntry[]>(path.join(slateDir, "injuries.json")) ?? [];
  const cache = loadGameLogCache(dataRoot);
  const rosters = readRostersFile(dataRoot);
  const missed = readJson<MissedAnglesFile>(path.join(dataRoot, "missed-angles.json"));

  const inferredFinal =
    finalGameIds ??
    new Set(
      slate
        .filter((g) =>
          picks.some((p) => {
            if (p.gameId !== g.id) return false;
            const log = cache[p.playerId]?.logs?.find(
              (row) => row.date === slateDate || row.date.startsWith(slateDate)
            );
            return log != null && log.minutes >= 0;
          })
        )
        .map((g) => g.id)
    );

  const report = buildMinutesValidateReport({
    slateDate,
    picks,
    slate,
    injuries,
    cache,
    rosters,
    missedAngles: missed,
    finalGameIds: inferredFinal,
  });
  writeMinutesEvidenceFile(dataRoot, report);
  return report;
}