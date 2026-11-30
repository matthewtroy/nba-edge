import { describe, expect, it } from "vitest";
import {
  attachComputedClv,
  emptyClvStore,
  mergeClvClosing,
  type ClvLegRecord,
} from "../lib/clv-store";
import { legClvRatio } from "../lib/clv-math";

describe("CLV store merge", () => {
  it("2.40 pub / 2.10 close => clvSameBook ~14.3%", () => {
    const rec = attachComputedClv({
      legId: "a",
      gameId: "g",
      slateDate: "d",
      publishedPrice: 2.4,
      publishedBookie: "bet365",
      closingPrice: 2.1,
      closeSource: "final",
    });
    expect(rec.clvSameBook).toBeCloseTo(legClvRatio(2.4, 2.1)!, 5);
    expect((rec.clvSameBook! * 100).toFixed(1)).toBe("14.3");
  });

  it("pulled line => closeMissing, no CLV", () => {
    const rec = attachComputedClv({
      legId: "b",
      gameId: "g",
      slateDate: "d",
      publishedPrice: 2.1,
      publishedBookie: "tab",
      closeMissing: true,
      closeMissingReason: "line_not_offered",
    });
    expect(rec.clvSameBook).toBeUndefined();
    expect(rec.clvVsBestClose).toBeUndefined();
  });

  it("idempotent re-check: final close is not overwritten by early", () => {
    const store = emptyClvStore(new Date());
    const finalRec: ClvLegRecord = {
      legId: "x",
      gameId: "g",
      slateDate: "d",
      publishedPrice: 2,
      publishedBookie: "bet365",
      closingPrice: 1.9,
      closingBestPrice: 1.95,
      closeSource: "final",
      closingAt: "2026-11-30T10:00:00.000Z",
    };
    mergeClvClosing(store, [finalRec]);
    const earlyRec: ClvLegRecord = {
      ...finalRec,
      closingPrice: 1.85,
      closingBestPrice: 1.88,
      closeSource: "early",
      closingAt: "2026-11-30T09:00:00.000Z",
    };
    mergeClvClosing(store, [earlyRec]);
    expect(store.legs.x.closingPrice).toBe(1.9);
    expect(store.legs.x.closeSource).toBe("final");
  });
});