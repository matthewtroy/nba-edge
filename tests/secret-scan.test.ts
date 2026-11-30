import { describe, expect, it } from "vitest";
import {
  apiKeyQueryValueLooksLeaked,
  scanTextForSecrets,
} from "../lib/secret-scan";

describe("secret scan", () => {
  it("flags long hex apiKey query values", () => {
    expect(
      apiKeyQueryValueLooksLeaked("207b2de17ecdbd2966c5114654aae86d")
    ).toBe(true);
    expect(apiKeyQueryValueLooksLeaked("key")).toBe(false);
    expect(apiKeyQueryValueLooksLeaked("REDACTED")).toBe(false);
  });

  it("detects leaked apiKey in json text", () => {
    const leaked = JSON.stringify({
      eventsUrl:
        "https://api.example/events?apiKey=207b2de17ecdbd2966c5114654aae86d&date=1",
    });
    expect(scanTextForSecrets(leaked).some((f) => f.rule.includes("apiKey"))).toBe(
      true
    );
    const safe = JSON.stringify({
      eventsUrl:
        "https://api.example/events?apiKey=REDACTED&date=1",
    });
    expect(scanTextForSecrets(safe)).toHaveLength(0);
  });
});