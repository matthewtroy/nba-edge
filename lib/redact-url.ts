/** Strip sensitive query params from URLs before logs, errors, or persisted JSON. */

const SENSITIVE_QUERY = new Set(
  ["apikey", "api_key", "key", "token", "secret"].map((s) => s.toLowerCase())
);

export function redactUrl(url: string): string {
  if (!url) return url;
  try {
    const u = new URL(url);
    for (const [name] of u.searchParams.entries()) {
      if (SENSITIVE_QUERY.has(name.toLowerCase())) {
        u.searchParams.set(name, "REDACTED");
      }
    }
    return u.toString();
  } catch {
    return url.replace(
      /([?&])(apiKey|api_key|key|token|secret)=([^&\s"'<>]+)/gi,
      "$1$2=REDACTED"
    );
  }
}

const URL_IN_TEXT =
  /https?:\/\/[^\s"'<>]+/gi;

/** Redact apiKey params inside URLs embedded in arbitrary text (e.g. JSON logs). */
export function redactSecretsInText(text: string): string {
  return text.replace(URL_IN_TEXT, (url) => redactUrl(url));
}