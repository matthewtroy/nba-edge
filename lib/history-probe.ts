import fs from "fs";
import path from "path";
import {
  HISTORICAL_PROBE_MARKETS,
  historicalEventOddsUrl,
  historicalEventsUrl,
  historicalSlateEventsIso,
  type HistoricalFetchResult,
} from "./historical-odds-request.js";
import {
  classifyHistoricalResponse,
  historicalBookmakerKeys,
  parseHistoricalEventsList,
} from "./historical-odds-access.js";
import { atomicWriteJsonSync } from "./atomic-json.js";
import { formatHistoricalOddsDateParam } from "./historical-date-iso.js";
import { redactUrl } from "./redact-url.js";
import {
  buildHistoryProbeVerdict,
  type HistoryProbeAccess,
} from "./history-probe-verdict.js";
import { logHistoricalNon2xx } from "./historical-fetch-log.js";
import { snippetForLog } from "./historical-access-denied.js";

export { buildHistoryProbeVerdict } from "./history-probe-verdict.js";

export type HistoryProbeDeps = {
  fetchJson: (url: string) => Promise<HistoricalFetchResult>;
};

export type HistoryProbeFile = {
  date: string;
  eventsUrl: string;
  eventsIso: string;
  stepA: {
    status: number;
    timestamp?: string;
    previousTimestamp?: string;
    nextTimestamp?: string;
    eventCount: number;
    sampleEvents: { id: string; home_team: string; away_team: string }[];
    credits: { used?: number; remaining?: number; last?: number };
    responseBodyRedacted?: string;
  };
  stepB?: {
    eventId: string;
    oddsIso: string;
    au: {
      status: number;
      timestamp?: string;
      bookmakerKeys: string[];
      outcomesClass: string;
      credits: { used?: number; remaining?: number; last?: number };
      responseBodyRedacted?: string;
    };
    us: {
      status: number;
      timestamp?: string;
      bookmakerKeys: string[];
      outcomesClass: string;
      credits: { used?: number; remaining?: number; last?: number };
      responseBodyRedacted?: string;
    };
  };
  verdict: {
    auHistory: boolean;
    usHistory: boolean;
    access: HistoryProbeAccess;
    accessDetail: string;
  };
  writtenAt: string;
};

function creditBlock(res: HistoricalFetchResult) {
  return { used: res.used, remaining: res.remaining, last: res.lastCost };
}

function oddsTimestamp(json: unknown): string | undefined {
  if (!json || typeof json !== "object") return undefined;
  const t = (json as { timestamp?: string }).timestamp;
  return typeof t === "string" ? t : undefined;
}

function snapshotIsoBeforeTip(tipIso: string, minutesBefore = 60): string {
  const ms = Date.parse(tipIso) - minutesBefore * 60_000;
  return formatHistoricalOddsDateParam(new Date(ms));
}

function redactedBodyIfError(res: HistoricalFetchResult): { responseBodyRedacted?: string } {
  if (res.status >= 200 && res.status < 300) return {};
  return { responseBodyRedacted: snippetForLog(res.json) };
}

export function sanitizeHistoryProbeForPersist(probe: HistoryProbeFile): HistoryProbeFile {
  return {
    ...probe,
    eventsUrl: redactUrl(probe.eventsUrl),
    eventsIso: probe.eventsIso.replace(/\.\d{3}Z$/, "Z"),
  };
}

export function formatHistoryProbeLogLines(probe: HistoryProbeFile): string[] {
  return [
    `history-probe ${probe.date}: AU history: ${probe.verdict.auHistory ? "yes" : "no"}`,
    `history-probe ${probe.date}: US history: ${probe.verdict.usHistory ? "yes" : "no"}`,
    `history-probe ${probe.date}: access: ${probe.verdict.access} (${probe.verdict.accessDetail})`,
  ];
}

export async function runHistoryProbe(input: {
  apiKey: string;
  dateYmd: string;
  deps: HistoryProbeDeps;
}): Promise<HistoryProbeFile> {
  const eventsIso = historicalSlateEventsIso(input.dateYmd);
  const eventsUrl = historicalEventsUrl(input.apiKey, eventsIso);
  const eventsRes = await input.deps.fetchJson(eventsUrl);
  logHistoricalNon2xx("history-probe events", eventsRes);
  const parsed = parseHistoricalEventsList(eventsRes.json);
  const sampleEvents = parsed.events.slice(0, 3).map((e) => ({
    id: e.id,
    home_team: e.home_team,
    away_team: e.away_team,
  }));

  const file: HistoryProbeFile = {
    date: input.dateYmd,
    eventsUrl: redactUrl(eventsUrl),
    eventsIso,
    stepA: {
      status: eventsRes.status,
      timestamp: parsed.timestamp,
      previousTimestamp: parsed.previousTimestamp,
      nextTimestamp: parsed.nextTimestamp,
      eventCount: parsed.events.length,
      sampleEvents,
      credits: creditBlock(eventsRes),
      ...redactedBodyIfError(eventsRes),
    },
    verdict: buildHistoryProbeVerdict({ eventsRes }),
    writtenAt: new Date().toISOString(),
  };

  const first = parsed.events[0];
  if (first) {
    const tip = first.commence_time ?? eventsIso;
    const oddsIso = snapshotIsoBeforeTip(tip);
    const auRes = await input.deps.fetchJson(
      historicalEventOddsUrl(input.apiKey, first.id, oddsIso, {
        markets: HISTORICAL_PROBE_MARKETS,
        region: "au",
      })
    );
    logHistoricalNon2xx("history-probe au odds", auRes);
    const usRes = await input.deps.fetchJson(
      historicalEventOddsUrl(input.apiKey, first.id, oddsIso, {
        markets: HISTORICAL_PROBE_MARKETS,
        region: "us",
      })
    );
    logHistoricalNon2xx("history-probe us odds", usRes);
    file.stepB = {
      eventId: first.id,
      oddsIso,
      au: {
        status: auRes.status,
        timestamp: oddsTimestamp(auRes.json),
        bookmakerKeys: historicalBookmakerKeys(auRes.json),
        outcomesClass: classifyHistoricalResponse(auRes.status, auRes.json, auRes.lastCost),
        credits: creditBlock(auRes),
        ...redactedBodyIfError(auRes),
      },
      us: {
        status: usRes.status,
        timestamp: oddsTimestamp(usRes.json),
        bookmakerKeys: historicalBookmakerKeys(usRes.json),
        outcomesClass: classifyHistoricalResponse(usRes.status, usRes.json, usRes.lastCost),
        credits: creditBlock(usRes),
        ...redactedBodyIfError(usRes),
      },
    };
    file.verdict = buildHistoryProbeVerdict({ eventsRes, auRes, usRes });
  }

  return file;
}

export function historyProbeRelPath(dateYmd: string): string {
  return path.join("history", `probe-${dateYmd}.json`);
}

export function writeHistoryProbeFile(dataRoot: string, probe: HistoryProbeFile): string {
  const file = path.join(dataRoot, historyProbeRelPath(probe.date));
  atomicWriteJsonSync(file, sanitizeHistoryProbeForPersist(probe));
  return file;
}

export function readHistoryProbeFile(dataRoot: string, dateYmd: string): HistoryProbeFile | null {
  const file = path.join(dataRoot, historyProbeRelPath(dateYmd));
  if (!fs.existsSync(file)) return null;
  try {
    return JSON.parse(fs.readFileSync(file, "utf8")) as HistoryProbeFile;
  } catch {
    return null;
  }
}