/**
 * @vitest-environment jsdom
 */
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { useShareMultiPngCache } from "../src/hooks/useShareMultiPngCache";
import type { CaptureMultiCardShareInput } from "../src/lib/share-multi-image";
import type { MultiBet, PickLeg } from "../lib/types";

vi.mock("../src/lib/share-multi-image", () => ({
  captureMultiCardSharePng: vi.fn().mockRejectedValue(new Error("capture failed")),
}));

function Harness({
  onUserPrepareError,
  onReady,
}: {
  onUserPrepareError: (msg: string) => void;
  onReady: (api: ReturnType<typeof useShareMultiPngCache>) => void;
}) {
  const input: CaptureMultiCardShareInput = {
    multi: {
      type: "q1Multi",
      label: "Q1 Multi",
      legs: ["a"],
      combinedProbability: 0.2,
      combinedFairPrice: 5,
      combinedTakeAt: 5.5,
    } as MultiBet,
    picksById: new Map(),
    injuries: [],
    shareLegs: [
      {
        id: "a",
        playerId: "p",
        playerName: "P",
        gameId: "g1",
        team: "A",
        opponent: "B",
        market: "q1pts",
        line: 5,
        probability: 0.5,
        fairPrice: 2,
        takeAt: 2.2,
        tags: [],
        reasons: [],
      } as PickLeg,
    ],
  };
  const api = useShareMultiPngCache(input, true, false, onUserPrepareError);
  onReady(api);
  return createElement("div", { "data-testid": "harness" });
}

describe("share prepare silent background", () => {
  let root: Root | null = null;
  let host: HTMLDivElement | null = null;

  beforeEach(() => {
    vi.stubGlobal(
      "requestIdleCallback",
      (cb: IdleRequestCallback) => {
        cb({ didTimeout: false, timeRemaining: () => 50 } as IdleDeadline);
        return 1;
      }
    );
    vi.stubGlobal("cancelIdleCallback", () => {});
    vi.useFakeTimers();
  });

  afterEach(() => {
    root?.unmount();
    host?.remove();
    root = null;
    host = null;
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("does not call onUserPrepareError when background prepare fails", async () => {
    const onUserPrepareError = vi.fn();
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    await act(async () => {
      root!.render(
        createElement(Harness, {
          onUserPrepareError,
          onReady: () => {},
        })
      );
    });
    await act(async () => {
      await vi.runAllTimersAsync();
    });
    expect(onUserPrepareError).not.toHaveBeenCalled();
  });

});