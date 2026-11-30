import { redactSecretsInText } from "./redact-url.js";

/** Odds API historical endpoint denied (plan / auth). */
export function messageLooksHistoricalDenied(text: string): boolean {
  const t = text.toLowerCase();
  if (
    t.includes("usage plan") ||
    t.includes("not included in your") ||
    t.includes("upgrade your plan")
  ) {
    return true;
  }
  if (!t.includes("historical")) return false;
  return t.includes("not available") || t.includes("upgrade") || t.includes("not included");
}

export function historicalAccessDenied(input: {
  status: number;
  json: unknown;
}): boolean {
  if (input.status === 401 || input.status === 403) return true;
  const body =
    typeof input.json === "string"
      ? input.json
      : input.json != null
        ? JSON.stringify(input.json)
        : "";
  return messageLooksHistoricalDenied(body);
}

export function snippetForLog(json: unknown, max = 240): string {
  const s =
    typeof json === "string" ? json : json != null ? JSON.stringify(json) : "(empty)";
  const clipped = s.length <= max ? s : `${s.slice(0, max)}…`;
  return redactSecretsInText(clipped);
}