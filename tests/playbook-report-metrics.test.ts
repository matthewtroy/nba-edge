import { describe, expect, it } from "vitest";
import {
  playbookReportPriceBand,
  PLAYBOOK_REPORT_PRICE_BANDS,
  playbookWindowHalves,
} from "../lib/playbook/backtest-report-metrics";

describe("playbook report metrics", () => {
  it("maps decimal prices to $1.50+ report bands", () => {
    expect(playbookReportPriceBand(1.2)).toBeNull();
    expect(playbookReportPriceBand(1.75)).toBe("$1.50–2.00");
    expect(playbookReportPriceBand(2.5)).toBe("$2.00–3.00");
    expect(playbookReportPriceBand(4.0)).toBe("$3.00–5.00");
    expect(playbookReportPriceBand(8.0)).toBe("$5.00+");
    expect(PLAYBOOK_REPORT_PRICE_BANDS).toHaveLength(4);
  });

  it("splits slates on 2026-11-09 / 2026-11-10", () => {
    const { early, late } = playbookWindowHalves([
      "2026-10-21",
      "2026-11-09",
      "2026-11-10",
      "2026-11-29",
    ]);
    expect(early).toEqual(["2026-10-21", "2026-11-09"]);
    expect(late).toEqual(["2026-11-10", "2026-11-29"]);
  });
});