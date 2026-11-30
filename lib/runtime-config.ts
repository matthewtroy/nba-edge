import fs from "fs";
import path from "path";
import { atomicWriteJsonSync, readJsonFile } from "./atomic-json.js";

export const RUNTIME_CONFIG_REL = "config/runtime.json";

export interface RuntimeConfigFile {
  experimentalCard: boolean;
  playbookCardAdmin?: boolean;
  reason?: string;
  updatedAt: string;
  backtestFrom?: string;
  backtestTo?: string;
}

export function runtimeConfigPath(dataRoot: string): string {
  return path.join(dataRoot, RUNTIME_CONFIG_REL);
}

export function loadRuntimeConfig(dataRoot: string): RuntimeConfigFile | null {
  const p = runtimeConfigPath(dataRoot);
  if (!fs.existsSync(p)) return null;
  try {
    return readJsonFile<RuntimeConfigFile>(p, {
      experimentalCard: false,
      updatedAt: "",
    });
  } catch {
    return null;
  }
}

export function writeRuntimeConfig(dataRoot: string, body: RuntimeConfigFile): string {
  const p = runtimeConfigPath(dataRoot);
  atomicWriteJsonSync(p, body);
  return p;
}