import type { CardTier } from "./card-tier.js";
import type { LegTier } from "./leg-tier.js";

export type TierMaterialKey = Exclude<LegTier, "none">;

/** Leg row fill used for contrast checks (matches Tailwind `card`). */
export const TIER_ROW_BACKGROUND = "#121821";

export const MIN_TITLE_LINE_CONTRAST = 4.5;

/** Whole title-line gradient stops (100deg metallic). */
export const TIER_TITLE_LINE_STOPS: Record<TierMaterialKey, string[]> = {
  bronze: ["#C98B5A", "#F2C29A", "#FFE3C8", "#D99A66", "#C98B5A"],
  diamond: ["#4FA8FF", "#8FD0FF", "#DDF2FF", "#5DB2FF", "#4FA8FF"],
  radiant: ["#FFF8E1", "#FFFFFF", "#FFE58F", "#FFF3C4", "#FFDDB0", "#EAF5FF", "#FFF8E1"],
};

/** Warm gold stops shared by radiant title drift and card border. */
export const TIER_RADIANT_WARM_STOPS = TIER_TITLE_LINE_STOPS.radiant;

/** @deprecated Use TIER_RADIANT_WARM_STOPS */
export const TIER_RADIANT_RAINBOW_STOPS = TIER_RADIANT_WARM_STOPS;

/** @deprecated Use TIER_TITLE_LINE_STOPS */
export const TIER_NAME_STOPS = TIER_TITLE_LINE_STOPS;

/** Share capture fallback when background-clip:text is unavailable (middle stop). */
export const TIER_TITLE_FALLBACK_COLOR: Record<TierMaterialKey, string> = {
  bronze: "#F2C29A",
  diamond: "#8FD0FF",
  radiant: "#FFE58F",
};

/** Glint sweep full cycle length (seconds). */
export const TIER_GLINT_CYCLE_S: Record<TierMaterialKey, number> = {
  bronze: 9,
  diamond: 7,
  radiant: 5,
};

/** @deprecated Use TIER_GLINT_CYCLE_S */
export const TIER_SHINE_CYCLE_S = TIER_GLINT_CYCLE_S;

export const TIER_GLINT_TRAVEL_S = 1.8;

/** @deprecated Use TIER_GLINT_TRAVEL_S */
export const TIER_SHINE_TRAVEL_S = TIER_GLINT_TRAVEL_S;

export const TIER_RADIANT_DRIFT_S = 4;

export const TIER_RADIANT_TITLE_BG_SIZE_PX = 140;

export const TIER_RADIANT_GLOW_PULSE_S = 4;

/** @deprecated Use TIER_RADIANT_GLOW_PULSE_S */
export const TIER_RADIANT_BORDER_SPIN_S = TIER_RADIANT_GLOW_PULSE_S;

/** Card border / corner glow tokens. */
export const TIER_CARD_BORDER: Record<TierMaterialKey, string> = {
  bronze: "linear-gradient(135deg, #C98B5A 0%, #F2C29A 55%, #D99A66 100%)",
  diamond: "linear-gradient(135deg, #E8F7FF 0%, #3FB4FF 45%, #1B7FBF 100%)",
  radiant:
    "linear-gradient(135deg, #FFFFFF 0%, #FFE9A8 20%, #FFD36E 40%, #FFF6DC 55%, #FFE0B8 75%, #FFFFFF 100%)",
};

export const TIER_CARD_GLOW_RGB: Record<TierMaterialKey, string> = {
  bronze: "201, 149, 106",
  diamond: "63, 180, 255",
  radiant: "255, 225, 150",
};

function hexToLinear(c: number): number {
  const s = c / 255;
  return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

export function relativeLuminance(hex: string): number {
  const n = hex.replace("#", "");
  const r = parseInt(n.slice(0, 2), 16);
  const g = parseInt(n.slice(2, 4), 16);
  const b = parseInt(n.slice(4, 6), 16);
  return 0.2126 * hexToLinear(r) + 0.7152 * hexToLinear(g) + 0.0722 * hexToLinear(b);
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const n = hex.replace("#", "");
  return {
    r: parseInt(n.slice(0, 2), 16),
    g: parseInt(n.slice(2, 4), 16),
    b: parseInt(n.slice(4, 6), 16),
  };
}

export function hexToRgba(hex: string, alpha: number): string {
  const { r, g, b } = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/** Alpha blend of `fg` over `bg` (both #RRGGBB). */
export function blendHexOver(bgHex: string, fgHex: string, fgAlpha: number): string {
  const bg = hexToRgb(bgHex);
  const fg = hexToRgb(fgHex);
  const a = fgAlpha;
  const r = Math.round(fg.r * a + bg.r * (1 - a));
  const g = Math.round(fg.g * a + bg.g * (1 - a));
  const b = Math.round(fg.b * a + bg.b * (1 - a));
  return `#${[r, g, b].map((x) => x.toString(16).padStart(2, "0")).join("")}`;
}

export function contrastRatio(fgHex: string, bgHex: string): number {
  const l1 = relativeLuminance(fgHex);
  const l2 = relativeLuminance(bgHex);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

export function titleLineGradientStops(tier: TierMaterialKey): string[] {
  return TIER_TITLE_LINE_STOPS[tier];
}

/** @deprecated Use titleLineGradientStops */
export const legNameGradientStops = titleLineGradientStops;

export function titleLineGradientCss(tier: TierMaterialKey): string {
  const stops = titleLineGradientStops(tier);
  const pct = stops.map((_, i) => Math.round((i / (stops.length - 1)) * 100));
  const pairs = stops.map((c, i) => `${c} ${pct[i]}%`);
  return `linear-gradient(100deg, ${pairs.join(", ")})`;
}

/** @deprecated Use titleLineGradientCss */
export const legNameGradientCss = titleLineGradientCss;

export function cardBorderGradient(tier: TierMaterialKey): string {
  return TIER_CARD_BORDER[tier];
}

export function cardGlowRgb(tier: TierMaterialKey): string {
  return TIER_CARD_GLOW_RGB[tier];
}

export function tierMeetsTitleLineContrast(tier: TierMaterialKey): boolean {
  const stops = titleLineGradientStops(tier);
  return stops.every((stop) => contrastRatio(stop, TIER_ROW_BACKGROUND) >= MIN_TITLE_LINE_CONTRAST);
}

/** @deprecated Use tierMeetsTitleLineContrast */
export const tierMeetsLegNameContrast = tierMeetsTitleLineContrast;

export function tierGlintTravelKeyframeEndPct(tier: TierMaterialKey): number {
  return (TIER_GLINT_TRAVEL_S / TIER_GLINT_CYCLE_S[tier]) * 100;
}

/** @deprecated Use tierGlintTravelKeyframeEndPct */
export const tierLegShineTravelKeyframeEndPct = tierGlintTravelKeyframeEndPct;

export function tierCardShellClass(tier: CardTier | null | undefined): string {
  if (!tier) return "";
  return `tier-card-shell tier-card-shell--${tier}`;
}

export function tierLegRowAttrs(tier: LegTier | null | undefined): {
  "data-leg-tier"?: string;
  className: string;
} {
  if (!tier || tier === "none") {
    return { className: "" };
  }
  return {
    "data-leg-tier": tier,
    className: "",
  };
}

export function tierLegTitleLineClass(tier: LegTier | null | undefined): string {
  if (!tier || tier === "none") return "";
  switch (tier) {
    case "bronze":
      return "tier-leg-title-line tier-leg-title-line--bronze";
    case "diamond":
      return "tier-leg-title-line tier-leg-title-line--diamond";
    case "radiant":
      return "tier-leg-title-line tier-leg-title-line--radiant";
    default:
      return "";
  }
}

/** @deprecated Use tierLegTitleLineClass */
export const tierLegPlayerNameClass = tierLegTitleLineClass;

/** Stable per-leg glint stagger (0–2s) from leg id. */
export function tierLegGlintDelayMs(legId: string): number {
  let h = 2166136261;
  for (let i = 0; i < legId.length; i++) {
    h ^= legId.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) % 2000;
}

/** @deprecated Use tierLegGlintDelayMs */
export const tierLegShineDelayMs = tierLegGlintDelayMs;

export function tierLegGlintDelayStyle(legId: string): Record<string, string> | undefined {
  if (!legId) return undefined;
  return { "--tier-glint-delay": `${tierLegGlintDelayMs(legId)}ms` };
}

/** @deprecated Use tierLegGlintDelayStyle */
export const tierLegShineDelayStyle = tierLegGlintDelayStyle;

export function legTierGlintSuppressed(liveView: { state: string } | undefined): boolean {
  return liveView != null && liveView.state !== "pending";
}

/** @deprecated Renamed legTierGlintSuppressed. */
export const legTierGlowSuppressed = legTierGlintSuppressed;

/** @deprecated Renamed legTierGlintSuppressed. */
export const legTierWashSuppressed = legTierGlintSuppressed;