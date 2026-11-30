import { describe, expect, it } from "vitest";
import { redactSecretsInText, redactUrl } from "../lib/redact-url";

describe("redactUrl", () => {
  it("strips apiKey and other sensitive query params", () => {
    const raw =
      "https://api.the-odds-api.com/v4/sports/basketball_nba/events?apiKey=207b2de17ecdbd2966c5114654aae86d&date=2026-11-26T18%3A00%3A00Z";
    expect(redactUrl(raw)).toBe(
      "https://api.the-odds-api.com/v4/sports/basketball_nba/events?apiKey=REDACTED&date=2026-11-26T18%3A00%3A00Z"
    );
  });

  it("redacts embedded urls in log text", () => {
    const text = 'error from https://x.test?apiKey=abcdef0123456789&token=secretvalue ok';
    const out = redactSecretsInText(text);
    expect(out).toContain("apiKey=REDACTED");
    expect(out).not.toContain("abcdef0123456789");
    expect(out).toContain("token=REDACTED");
  });
});