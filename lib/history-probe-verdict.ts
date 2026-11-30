import type { HistoricalFetchResult } from "./historical-odds-request.js";
import {
  isHistoricalAccessDenied,
  regionHasHistoricalOdds,
} from "./historical-odds-access.js";
import { snippetForLog } from "./historical-access-denied.js";

export type HistoryProbeAccess =
  | "ok"
  | "denied"
  | "invalid_request"
  | "rate_limited";

export function historicalHttpVerdict(status: number): HistoryProbeAccess | null {
  if (status === 401 || status === 403) return "denied";
  if (status === 422) return "invalid_request";
  if (status === 429) return "rate_limited";
  if (status >= 200 && status < 300) return null;
  if (status >= 400) return "invalid_request";
  return null;
}

export function buildHistoryProbeVerdict(input: {
  eventsRes: HistoricalFetchResult;
  auRes?: HistoricalFetchResult;
  usRes?: HistoricalFetchResult;
}): {
  auHistory: boolean;
  usHistory: boolean;
  access: HistoryProbeAccess;
  accessDetail: string;
} {
  const eventsHttp = historicalHttpVerdict(input.eventsRes.status);
  if (eventsHttp === "denied") {
    return {
      auHistory: false,
      usHistory: false,
      access: "denied",
      accessDetail: `denied (${input.eventsRes.status}, ${snippetForLog(input.eventsRes.json)})`,
    };
  }
  if (eventsHttp === "invalid_request") {
    return {
      auHistory: false,
      usHistory: false,
      access: "invalid_request",
      accessDetail: `invalid request (${input.eventsRes.status}, ${snippetForLog(input.eventsRes.json)})`,
    };
  }
  if (eventsHttp === "rate_limited") {
    return {
      auHistory: false,
      usHistory: false,
      access: "rate_limited",
      accessDetail: `rate limited (${input.eventsRes.status}, ${snippetForLog(input.eventsRes.json)})`,
    };
  }

  const eventsDenied = isHistoricalAccessDenied(
    input.eventsRes.status,
    input.eventsRes.json,
    input.eventsRes.lastCost
  );
  if (eventsDenied) {
    return {
      auHistory: false,
      usHistory: false,
      access: "denied",
      accessDetail: `denied (${input.eventsRes.status}, ${snippetForLog(input.eventsRes.json)})`,
    };
  }

  const auHistory = input.auRes ? regionHasHistoricalOdds(input.auRes.json) : false;
  const usHistory = input.usRes ? regionHasHistoricalOdds(input.usRes.json) : false;

  for (const res of [input.auRes, input.usRes]) {
    if (!res) continue;
    const http = historicalHttpVerdict(res.status);
    if (http === "denied") {
      return {
        auHistory,
        usHistory,
        access: "denied",
        accessDetail: `denied (${res.status}, ${snippetForLog(res.json)})`,
      };
    }
    if (http === "invalid_request") {
      return {
        auHistory,
        usHistory,
        access: "invalid_request",
        accessDetail: `invalid request (${res.status}, ${snippetForLog(res.json)})`,
      };
    }
    if (http === "rate_limited") {
      return {
        auHistory,
        usHistory,
        access: "rate_limited",
        accessDetail: `rate limited (${res.status}, ${snippetForLog(res.json)})`,
      };
    }
    if (isHistoricalAccessDenied(res.status, res.json, res.lastCost)) {
      return {
        auHistory,
        usHistory,
        access: "denied",
        accessDetail: `denied (${res.status}, ${snippetForLog(res.json)})`,
      };
    }
  }

  return {
    auHistory,
    usHistory,
    access: "ok",
    accessDetail: `ok (${input.eventsRes.status})`,
  };
}