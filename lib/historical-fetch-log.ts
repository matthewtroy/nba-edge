import type { HistoricalFetchResult } from "./historical-odds-request.js";
import { snippetForLog } from "./historical-access-denied.js";

export function logHistoricalNon2xx(scope: string, res: HistoricalFetchResult): void {
  if (res.status >= 200 && res.status < 300) return;
  console.log(`${scope}: status=${res.status} body=${snippetForLog(res.json)}`);
}