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
  isHistoricalAccessDenied,
  parseHistoricalEventsList,
  regionHasHistoricalOdds,
} from "./historical-odds-access.js";
import { atomicWriteJsonSync } from "./atomic-json.js";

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
    };
    us: {
      status: number;
      timestamp?: string;
      bookmakerKeys: string[];
      outcomesClass: string;
      credits: { used?: number; remaining?: number; last?: number };
    };
  };
  verdict: {
    auHistory: boolean;
    usHistory: boolean;
    access: "ok" | "denied";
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
  return new Date(Date.parse(tipIso) - minutesBefore * 60_000).toISOString();
}

export function buildHistoryProbeVerdict(input: {
  eventsRes: HistoricalFetchResult;
  auRes?: HistoricalFetchResult;
  usRes?: HistoricalFetchResult;
}): HistoryProbeFile["verdict"] {
  const eventsDenied = isHistoricalAccessDenied(
    input.eventsRes.status,
    input.eventsRes.json,
    input.eventsRes.lastCost
  );
  if (eventsDenied) {
    const msg =
      typeof input.eventsRes.json === "object" && input.eventsRes.json
        ? JSON.stringify(input.eventsRes.json).slice(0, 240)
        : String(input.eventsRes.json ?? "");
    return {
      auHistory: false,
      usHistory: false,
      access: "denied",
      accessDetail: `denied (${input.eventsRes.status}, ${msg})`,
    };
  }
  const auHistory = input.auRes ? regionHasHistoricalOdds(input.auRes.json) : false;
  const usHistory = input.usRes ? regionHasHistoricalOdds(input.usRes.json) : false;
  const auDenied =
    input.auRes &&
    isHistoricalAccessDenied(input.auRes.status, input.auRes.json, input.auRes.lastCost);
  const usDenied =
    input.usRes &&
    isHistoricalAccessDenied(input.usRes.status, input.usRes.json, input.usRes.lastCost);
  if (auDenied || usDenied) {
    const res = auDenied ? input.auRes! : input.usRes!;
    const msg =
      typeof res.json === "object" && res.json
        ? JSON.stringify(res.json).slice(0, 240)
        : String(res.json ?? "");
    return {
      auHistory,
      usHistory,
      access: "denied",
      accessDetail: `denied (${res.status}, ${msg})`,
    };
  }
  return {
    auHistory,
    usHistory,
    access: "ok",
    accessDetail: `ok (${input.eventsRes.status})`,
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
  const parsed = parseHistoricalEventsList(eventsRes.json);
  const sampleEvents = parsed.events.slice(0, 3).map((e) => ({
    id: e.id,
    home_team: e.home_team,
    away_team: e.away_team,
  }));

  const file: HistoryProbeFile = {
    date: input.dateYmd,
    eventsUrl,
    eventsIso,
    stepA: {
      status: eventsRes.status,
      timestamp: parsed.timestamp,
      previousTimestamp: parsed.previousTimestamp,
      nextTimestamp: parsed.nextTimestamp,
      eventCount: parsed.events.length,
      sampleEvents,
      credits: creditBlock(eventsRes),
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
    const usRes = await input.deps.fetchJson(
      historicalEventOddsUrl(input.apiKey, first.id, oddsIso, {
        markets: HISTORICAL_PROBE_MARKETS,
        region: "us",
      })
    );
    file.stepB = {
      eventId: first.id,
      oddsIso,
      au: {
        status: auRes.status,
        timestamp: oddsTimestamp(auRes.json),
        bookmakerKeys: historicalBookmakerKeys(auRes.json),
        outcomesClass: classifyHistoricalResponse(auRes.status, auRes.json, auRes.lastCost),
        credits: creditBlock(auRes),
      },
      us: {
        status: usRes.status,
        timestamp: oddsTimestamp(usRes.json),
        bookmakerKeys: historicalBookmakerKeys(usRes.json),
        outcomesClass: classifyHistoricalResponse(usRes.status, usRes.json, usRes.lastCost),
        credits: creditBlock(usRes),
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
  atomicWriteJsonSync(file, probe);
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