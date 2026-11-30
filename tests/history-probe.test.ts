import { describe, expect, it } from "vitest";
import {
  formatHistoryProbeLogLines,
  runHistoryProbe,
  sanitizeHistoryProbeForPersist,
  writeHistoryProbeFile,
} from "../lib/history-probe";
import fs from "fs";
import os from "os";
import path from "path";
import { buildHistoryProbeVerdict } from "../lib/history-probe-verdict";
import {
  classifyHistoricalResponse,
  isHistoricalAccessDenied,
} from "../lib/historical-odds-access";
import {
  historicalEventOddsUrl,
  historicalEventsUrl,
  historicalSlateEventsIso,
} from "../lib/historical-odds-request";
import { mergeRegionalHistoricalBundles } from "../lib/history-odds-merge";
import { bestHistoryQuoteForKey, tagHistoryQuote } from "../lib/history-odds-quote";
import { resolveCiRunMode } from "../lib/ci-run-mode";

describe("history probe URLs", () => {
  it("uses 18:00 UTC slate events date without fractional seconds", () => {
    const iso = historicalSlateEventsIso("2026-11-26");
    expect(iso).toBe("2026-11-26T18:00:00Z");
    expect(iso).not.toMatch(/\.\d{3}Z$/);
    const url = historicalEventsUrl("key", iso);
    expect(url).toContain(encodeURIComponent(iso));
  });

  it("builds regional player_points odds URLs", () => {
    const iso = "2026-11-26T02:00:00.000Z";
    const au = historicalEventOddsUrl("key", "ev1", iso, { region: "au", markets: ["player_points"] });
    expect(au).toContain("regions=au");
    expect(au).toContain("player_points");
    const us = historicalEventOddsUrl("key", "ev1", iso, { region: "us", markets: ["player_points"] });
    expect(us).toContain("regions=us");
  });
});

describe("history access classification", () => {
  it("treats empty snapshots as empty not denial when cost is zero", () => {
    expect(isHistoricalAccessDenied(200, { data: { bookmakers: [] } }, 0)).toBe(false);
    expect(classifyHistoricalResponse(200, { data: { bookmakers: [] } }, 0)).toBe("empty");
  });

  it("flags explicit access errors as denied", () => {
    expect(isHistoricalAccessDenied(401, { message: "Invalid API key" }, 1)).toBe(true);
    expect(classifyHistoricalResponse(401, { message: "Unauthorized" }, 1)).toBe("denied");
  });
});

describe("history probe verdict", () => {
  it("422 is invalid_request not ok", () => {
    const verdict = buildHistoryProbeVerdict({
      eventsRes: {
        ok: false,
        status: 422,
        json: { message: "Invalid date" },
      },
    });
    expect(verdict.access).toBe("invalid_request");
    expect(verdict.accessDetail).toContain("422");
  });

  it("401 is denied", () => {
    const verdict = buildHistoryProbeVerdict({
      eventsRes: {
        ok: false,
        status: 401,
        json: { message: "Invalid API key" },
        lastCost: 1,
      },
    });
    expect(verdict.access).toBe("denied");
  });

  it("429 is rate_limited", () => {
    const verdict = buildHistoryProbeVerdict({
      eventsRes: { ok: false, status: 429, json: { message: "Too many" } },
    });
    expect(verdict.access).toBe("rate_limited");
  });

  it("redacts eventsUrl before persist", () => {
    const clean = sanitizeHistoryProbeForPersist({
      date: "2026-11-26",
      eventsUrl:
        "https://api.the-odds-api.com/v4/historical/sports/basketball_nba/events?apiKey=207b2de17ecdbd2966c5114654aae86d&date=2026-11-26T18%3A00%3A00Z",
      eventsIso: "2026-11-26T18:00:00.000Z",
      stepA: {
        status: 200,
        eventCount: 0,
        sampleEvents: [],
        credits: {},
      },
      verdict: {
        auHistory: false,
        usHistory: false,
        access: "ok",
        accessDetail: "ok",
      },
      writtenAt: "",
    });
    expect(clean.eventsUrl).toContain("apiKey=REDACTED");
    expect(clean.eventsIso).toBe("2026-11-26T18:00:00Z");
  });

  it("formats AU/US/access lines", () => {
    const verdict = buildHistoryProbeVerdict({
      eventsRes: { ok: true, status: 200, json: { data: [{ id: "1" }] } },
      auRes: {
        ok: true,
        status: 200,
        json: {
          data: {
            bookmakers: [
              {
                markets: [{ outcomes: [{ name: "Over", price: 2 }] }],
              },
            ],
          },
        },
      },
      usRes: { ok: true, status: 200, json: { data: { bookmakers: [] } } },
    });
    expect(verdict.auHistory).toBe(true);
    expect(verdict.usHistory).toBe(false);
    expect(verdict.access).toBe("ok");
    const lines = formatHistoryProbeLogLines({
      date: "2026-11-26",
      eventsUrl: "",
      eventsIso: "",
      stepA: {
        status: 200,
        eventCount: 1,
        sampleEvents: [],
        credits: {},
      },
      verdict,
      writtenAt: "",
    });
    expect(lines[0]).toContain("AU history: yes");
    expect(lines[1]).toContain("US history: no");
  });
});

describe("region fallback merge", () => {
  it("prefers AU best quote in offline scoring", () => {
    const auPayload = {
      bookmakers: [
        {
          title: "BookA",
          markets: [
            {
              key: "player_points",
              outcomes: [{ name: "Over", description: "Jaylen Brown", point: 19.5, price: 1.8 }],
            },
          ],
        },
      ],
    };
    const usPayload = {
      bookmakers: [
        {
          title: "BookA",
          markets: [
            {
              key: "player_points",
              outcomes: [{ name: "Over", description: "Jaylen Brown", point: 19.5, price: 2.1 }],
            },
          ],
        },
      ],
    };
    const merged = mergeRegionalHistoricalBundles([
      { region: "au", payload: auPayload },
      { region: "us", payload: usPayload },
    ]);
    const best = bestHistoryQuoteForKey(merged.get("jaylen brown|pts|20") ?? {});
    expect(best?.region).toBe("au");
    expect(best?.price).toBe(1.8);
    const usOnly = bestHistoryQuoteForKey({
      "BookA@us": tagHistoryQuote(2.1, "us"),
    });
    expect(usOnly?.region).toBe("us");
  });
});

describe("history probe persist", () => {
  it("writes fresh writtenAt and redacted body on 422", async () => {
    const probe = await runHistoryProbe({
      apiKey: "secret-key",
      dateYmd: "2026-11-26",
      deps: {
        fetchJson: async () => ({
          ok: false,
          status: 422,
          json: { message: "Invalid date format", detail: "date" },
          lastCost: 0,
        }),
      },
    });
    expect(probe.stepA.status).toBe(422);
    expect(probe.stepA.responseBodyRedacted).toContain("Invalid date");
    expect(probe.verdict.access).toBe("invalid_request");
    expect(probe.writtenAt.length).toBeGreaterThan(10);
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "probe-"));
  const file = writeHistoryProbeFile(dir, probe);
    const saved = JSON.parse(fs.readFileSync(file, "utf8")) as typeof probe;
    expect(saved.stepA.responseBodyRedacted).toBe(probe.stepA.responseBodyRedacted);
    expect(saved.writtenAt).toBe(probe.writtenAt);
    fs.rmSync(dir, { recursive: true });
  });
});

describe("ci run mode history probe", () => {
  it("workflow_dispatch history_probe_date skips pipeline", () => {
    const m = resolveCiRunMode({
      event_name: "workflow_dispatch",
      inputs: { history_probe_date: "2026-11-26" },
    });
    expect(m.history_probe).toBe("1");
    expect(m.history_probe_date).toBe("2026-11-26");
    expect(m.run_pipeline).toBe("0");
  });
});