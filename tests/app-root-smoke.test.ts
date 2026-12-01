/**
 * @vitest-environment jsdom
 */
import { describe, expect, it } from "vitest";
import { JSDOM } from "jsdom";

describe("app root smoke", () => {
  it("imports App and my-bookies without Node builtins", async () => {
    const dom = new JSDOM("<!doctype html><html><body><div id='root'></div></body></html>", {
      url: "http://localhost:5173/nba-edge/",
    });
    const g = globalThis as typeof globalThis & {
      window?: Window;
      document?: Document;
      localStorage?: Storage;
    };
    g.window = dom.window as unknown as Window & typeof globalThis;
    g.document = dom.window.document;
    g.localStorage = dom.window.localStorage;

    const { myFeedBookies } = await import("../lib/my-bookies");
    expect(myFeedBookies().length).toBeGreaterThan(0);

    const { default: App } = await import("../src/App");
    expect(App).toBeTypeOf("function");
  });
});