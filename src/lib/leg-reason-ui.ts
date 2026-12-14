import { isNegativeCardReason } from "@lib/reason-render-filter";

export type LegReasonTone = "help" | "risk" | "neutral";

/** Full class strings so Tailwind keeps them in dist. */
export function legReasonBulletClass(tone: LegReasonTone): string {
  if (tone === "help") return "bg-price-green";
  if (tone === "risk") return "bg-red-400";
  return "bg-sky-400/70";
}

export function legReasonTone(reasonLine: string): LegReasonTone {
  const t = reasonLine.trim();
  if (
    isNegativeCardReason(t) ||
    /^risk:/i.test(t) ||
    /^role risk:/i.test(t) ||
    /back:\s*fewer/i.test(t) ||
    /playing — angle off$/i.test(t)
  ) {
    return "risk";
  }
  if (/^vs .+:\s*\d+\/\d+ at /i.test(t)) {
    if (/^vs .+:\s*0\/\d+ at /i.test(t)) return "risk";
    const supportive = /^vs .+:\s*(\d+)\/(\d+) at /i.exec(t);
    if (supportive) {
      const hits = Number(supportive[1]);
      const total = Number(supportive[2]);
      if (total >= 2 && hits >= Math.ceil(total * 0.5)) return "help";
      const avgM = /\(avg\s+([\d.]+)\)/i.exec(t);
      const lineM = /at\s+([\d.]+)\+/i.exec(t);
      if (avgM && lineM && Number(avgM[1]) + 1e-9 >= Number(lineM[1])) return "help";
      return "risk";
    }
  }
  if (/^if .+ sits:/i.test(t)) {
    return "neutral";
  }
  if (/^minor:/i.test(t)) {
    return "neutral";
  }
  if (
    /with .+ out| out\s*(?:→|:|[-—])|without him|without .+ →|→ \+|questionable →|doubtful →|probable →|steps into the starting role/i.test(
      t
    )
  ) {
    return "help";
  }
  return "neutral";
}

/** Injury vs matchup / form copy (UI only). */
export function legReasonLineUi(reasonLine: string): {
  className: string;
  prefix: string;
  tone: LegReasonTone;
} {
  const tone = legReasonTone(reasonLine);
  const base = "text-xs font-medium leading-snug break-words";
  if (tone === "help") {
    return {
      tone,
      className: `${base} text-price-green/90`,
      prefix: "",
    };
  }
  if (tone === "risk") {
    return {
      tone,
      className: `${base} text-red-400/80`,
      prefix: "",
    };
  }
  const muted =
    /^if .+ sits:/i.test(reasonLine.trim()) || /^minor:/i.test(reasonLine.trim());
  const className = muted ? `${base} text-white/45` : `${base} text-sky-300/80`;
  return {
    tone,
    className,
    prefix: "",
  };
}