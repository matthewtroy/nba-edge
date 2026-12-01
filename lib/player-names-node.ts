import fs from "fs";
import path from "path";
import { mergePlayerAliasMap } from "./player-names.js";

export function loadAliasMap(rootDir: string): void {
  const p = path.join(rootDir, "fixtures", "player-aliases.json");
  if (!fs.existsSync(p)) return;
  try {
    const raw = JSON.parse(fs.readFileSync(p, "utf8")) as Record<string, string>;
    mergePlayerAliasMap(raw);
  } catch {
    /* keep defaults */
  }
}