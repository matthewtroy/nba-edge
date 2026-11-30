/// <reference path="../pdf-parse.d.ts" />
import pdf from "pdf-parse";

const NBA_PDF_BASE =
  "https://ak-static.cms.nba.com/referee/injury/Injury-Report";

const NBA_PDF_HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
  Accept: "application/pdf,application/octet-stream,*/*;q=0.8",
  Referer: "https://www.nba.com/",
};

/** League switched to 15-minute stems at 2025-12-22 09:00 US Eastern */
const NEW_FORMAT_ET = "2025-12-22T09:00:00";

export interface PdfTryLog {
  url: string;
  status: number;
  method: "HEAD" | "GET";
}

export interface PdfFetchResult {
  text: string;
  url: string;
  tryLog: PdfTryLog[];
  playersParsed: number;
}

function easternParts(d: Date): {
  y: number;
  mo: number;
  day: number;
  hour: number;
  minute: number;
  ymd: string;
} {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "numeric",
    minute: "numeric",
    hour12: false,
  }).formatToParts(d);
  const y = Number(parts.find((p) => p.type === "year")?.value ?? 2026);
  const mo = Number(parts.find((p) => p.type === "month")?.value ?? 1);
  const day = Number(parts.find((p) => p.type === "day")?.value ?? 1);
  const hour = Number(parts.find((p) => p.type === "hour")?.value ?? 0);
  const minute = Number(parts.find((p) => p.type === "minute")?.value ?? 0);
  const ymd = `${y}-${String(mo).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  return { y, mo, day, hour, minute, ymd };
}

function slotUsesNewFormat(ymd: string, hour: number, minute: number): boolean {
  const slotKey = `${ymd}T${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}:00`;
  return slotKey >= NEW_FORMAT_ET;
}

/** Public for tests — mirrors nbainjuries _gen_url rules */
export function buildInjuryReportUrl(
  ymd: string,
  hour24: number,
  minute: number
): string {
  const h12 = hour24 % 12 || 12;
  const ampm = hour24 < 12 ? "AM" : "PM";
  const hh = String(h12).padStart(2, "0");
  if (slotUsesNewFormat(ymd, hour24, minute)) {
    const mm = String(minute).padStart(2, "0");
    return `${NBA_PDF_BASE}_${ymd}_${hh}_${mm}${ampm}.pdf`;
  }
  return `${NBA_PDF_BASE}_${ymd}_${hh}${ampm}.pdf`;
}

/** Legacy hour-only URL form (CDN still serves some slots under this pattern). */
export function buildLegacyHourInjuryReportUrl(ymd: string, hour24: number): string {
  const h12 = hour24 % 12 || 12;
  const ampm = hour24 < 12 ? "AM" : "PM";
  const hh = String(h12).padStart(2, "0");
  return `${NBA_PDF_BASE}_${ymd}_${hh}${ampm}.pdf`;
}

export function injuryReportUrlCandidates(
  ymd: string,
  hour24: number,
  minute: number
): string[] {
  const primary = buildInjuryReportUrl(ymd, hour24, minute);
  const out = [primary];
  const legacy = buildLegacyHourInjuryReportUrl(ymd, hour24);
  if (minute === 0 && legacy !== primary && !out.includes(legacy)) out.push(legacy);
  return out;
}

function pushEtSlots(
  slots: { ymd: string; hour: number; minute: number }[],
  ymd: string,
  stopMins: number,
  step: number,
  maxSlots: number
): void {
  for (let m = stopMins; m >= 0 && slots.length < maxSlots; m -= step) {
    const hour = Math.floor(m / 60);
    const minute = m % 60;
    if (!slotUsesNewFormat(ymd, hour, minute) && minute === 30) continue;
    slots.push({ ymd, hour, minute });
  }
}

/** Newest first; at most 8 fifteen-minute slots from `now` ET and the prior ET day. */
export function listCandidateSlots(now: Date, maxSlots = 8): { ymd: string; hour: number; minute: number }[] {
  const cur = easternParts(now);
  const curMins = cur.hour * 60 + cur.minute;
  const step = cur.ymd >= "2025-12-22" ? 15 : 30;
  const rounded = Math.floor(curMins / step) * step;

  const slots: { ymd: string; hour: number; minute: number }[] = [];
  for (let dayOff = 0; dayOff < 2 && slots.length < maxSlots; dayOff++) {
    const base = new Date(now.getTime() - dayOff * 86_400_000);
    const { ymd } = easternParts(base);
    const stopMins = dayOff === 0 ? rounded : 24 * 60 - step;
    pushEtSlots(slots, ymd, stopMins, step, maxSlots);
  }
  const seen = new Set<string>();
  return slots.filter((s) => {
    const key = `${s.ymd}|${s.hour}|${s.minute}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/**
 * Candidate NBA injury PDF slots for US ET game dates on the slate (newest first).
 * Falls back to `listCandidateSlots(now)` when no game dates are passed.
 */
export function listCandidateSlotsForSlate(
  now: Date,
  slateEtYmds: string[],
  maxSlots = 8
): { ymd: string; hour: number; minute: number }[] {
  const cur = easternParts(now);
  const step = cur.ymd >= "2025-12-22" ? 15 : 30;
  const curMins = cur.hour * 60 + cur.minute;
  const rounded = Math.floor(curMins / step) * step;
  const dateSet = new Set(slateEtYmds.length > 0 ? slateEtYmds : [cur.ymd]);
  dateSet.add(cur.ymd);

  const slots: { ymd: string; hour: number; minute: number }[] = [];
  pushEtSlots(slots, cur.ymd, rounded, step, maxSlots);

  const others = [...dateSet]
    .filter((d) => d !== cur.ymd)
    .sort((a, b) => b.localeCompare(a));
  for (const ymd of others) {
    if (slots.length >= maxSlots) break;
    const stopMins =
      ymd < cur.ymd ? 24 * 60 - step : ymd > cur.ymd ? 24 * 60 - step : rounded;
    pushEtSlots(slots, ymd, stopMins, step, maxSlots);
  }
  const seen = new Set<string>();
  return slots.filter((s) => {
    const key = `${s.ymd}|${s.hour}|${s.minute}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

const FETCH_TIMEOUT_MS = 20_000;
const FETCH_RETRIES = 2;

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  tryLog: PdfTryLog[],
  method: "HEAD" | "GET"
): Promise<Response | null> {
  for (let attempt = 0; attempt <= FETCH_RETRIES; attempt++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);
    try {
      const res = await fetch(url, { ...init, signal: ctrl.signal });
      tryLog.push({ url, status: res.status, method });
      return res;
    } catch {
      tryLog.push({ url, status: 0, method });
      if (attempt >= FETCH_RETRIES) return null;
      await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
    } finally {
      clearTimeout(timer);
    }
  }
  return null;
}

async function downloadInjuryPdf(
  url: string,
  tryLog: PdfTryLog[]
): Promise<{ buf: Buffer | null; status: number }> {
  const opts = {
    headers: NBA_PDF_HEADERS,
    redirect: "follow" as const,
  };
  let status = 0;
  const head = await fetchWithTimeout(url, { method: "HEAD", ...opts }, tryLog, "HEAD");
  if (head) status = head.status;
  const get = await fetchWithTimeout(url, { ...opts }, tryLog, "GET");
  if (!get) return { buf: null, status: 0 };
  status = get.status;
  if (!get.ok) return { buf: null, status };
  const buf = Buffer.from(await get.arrayBuffer());
  if (buf.length < 200) return { buf: null, status };
  return { buf, status };
}

/** Fetch newest available official injury PDF (US Eastern slots). */
export type PdfFetchOutcome =
  | { ok: true; result: PdfFetchResult }
  | { ok: false; tryLog: PdfTryLog[]; blocked403?: boolean };

export interface FetchInjuryPdfOptions {
  /** US Eastern YYYY-MM-DD game dates for the slate (not Sydney tip date). */
  slateEtYmds?: string[];
}

export async function fetchInjuryPdfAtUrl(url: string): Promise<PdfFetchOutcome> {
  const tryLog: PdfTryLog[] = [];
  const { buf, status } = await downloadInjuryPdf(url, tryLog);
  if (status === 403) return { ok: false, tryLog, blocked403: true };
  if (!buf) return { ok: false, tryLog };
  try {
    const data = await pdf(buf);
    const text = data.text?.trim() ?? "";
    if (text.length < 80) return { ok: false, tryLog };
    const players = parsePdfInjuries(text);
    if (players.length < 3) return { ok: false, tryLog };
    return {
      ok: true,
      result: { text, url, tryLog, playersParsed: players.length },
    };
  } catch {
    return { ok: false, tryLog };
  }
}

export async function fetchLatestInjuryPdf(
  gameDate: Date,
  opts?: FetchInjuryPdfOptions
): Promise<PdfFetchOutcome> {
  const tryLog: PdfTryLog[] = [];
  const slots =
    opts?.slateEtYmds?.length
      ? listCandidateSlotsForSlate(gameDate, opts.slateEtYmds, 8)
      : listCandidateSlots(gameDate, 8);
  let forbiddenCount = 0;

  for (const slot of slots) {
    const url = buildInjuryReportUrl(slot.ymd, slot.hour, slot.minute);
    const { buf, status } = await downloadInjuryPdf(url, tryLog);
    if (status === 403) {
      forbiddenCount += 1;
      if (forbiddenCount >= 2) {
        return { ok: false, tryLog, blocked403: true };
      }
      continue;
    }
    if (!buf) continue;

    try {
      const data = await pdf(buf);
      const text = data.text?.trim() ?? "";
      if (text.length < 80) {
        console.warn(`nbaOfficial: PDF empty at ${url}`);
        continue;
      }
      const players = parsePdfInjuries(text);
      if (players.length < 3) {
        console.warn(
          `nbaOfficial: parse thin (${players.length} players) at ${url}`
        );
        continue;
      }
      console.log(
        `nbaOfficial: ok ${url} (${players.length} players, ${tryLog.length} probes)`
      );
      return { ok: true, result: { text, url, tryLog, playersParsed: players.length } };
    } catch (e) {
      console.warn(
        `nbaOfficial: parse failed ${url}:`,
        e instanceof Error ? e.message : e
      );
    }
  }

  const last = tryLog[tryLog.length - 1];
  console.warn(
    `nbaOfficial: no report after ${tryLog.length} probes` +
      (last ? ` last ${last.status} ${last.url}` : "")
  );
  for (const row of tryLog) {
    console.warn(`  ${row.status} ${row.method} ${row.url}`);
  }
  return {
    ok: false,
    tryLog,
    blocked403: forbiddenCount >= 2,
  };
}

/** Collapse page breaks / soft hyphens so "Banch-\nero,PaoloOut" still parses. */
export function normalizePdfInjuryText(text: string): string {
  return text
    .replace(/\u00ad/g, "")
    .replace(/\r\n/g, "\n")
    .replace(/-\s*\n\s*/g, "")
    .replace(/\n+/g, "")
    .replace(/\s{2,}/g, " ");
}

const PDF_PLAYER_RE =
  /([A-Z][a-z]+(?:II|III|IV|Jr|Sr)?),([A-Z][A-Za-z'’\-\.]*(?:II|III|IV|Jr|Sr)?)(Out|Doubtful|Questionable|Probable|Available)(?=Injury|GLeague|Rest|Personal|Health|Management|Suspension|NOT|$|[^a-z])/g;

/** Parse "Last,FirstStatus" tuples from flattened PDF text (table + legacy CDN shapes). */
export function parsePdfInjuries(text: string): { name: string; status: string }[] {
  const flat = normalizePdfInjuryText(text);
  const out: { name: string; status: string }[] = [];
  const seen = new Set<string>();
  for (const m of flat.matchAll(PDF_PLAYER_RE)) {
    const name = `${m[2].trim()} ${m[1].trim()}`.replace(/\s+/g, " ");
    if (name.length < 3) continue;
    const status = capitalizeStatus(m[3]);
    const key = `${name}|${status}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ name, status });
  }
  return out;
}

function capitalizeStatus(s: string) {
  const lower = s.toLowerCase();
  if (lower === "out") return "Out";
  if (lower === "doubtful") return "Doubtful";
  if (lower === "questionable") return "Questionable";
  if (lower === "probable") return "Probable";
  return "Available";
}