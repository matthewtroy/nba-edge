import { describe, expect, it } from "vitest";
import {
  buildHistoryProbeVerdict,
  formatHistoryProbeLogLines,
} from "../lib/history-probe";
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
  it("uses 18:00 UTC slate events date", () => {
    const iso = historicalSlateEventsIso("2026-11-26");
    expect(iso).toBe("2026-11-26T18:00:00.000Z");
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