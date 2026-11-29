import type { CardTier } from "./card-tier.js";
import type { LegTier } from "./leg-tier.js";

export type TierMaterialKey = Exclude<LegTier, "none">;

/** Leg row / card fill used for contrast checks (matches Tailwind `card`). */
export const TIER_ROW_BACKGROUND = "#121821";

export const MIN_LEG_NAME_CONTRAST = 4.5;

export const TIER_LEG_BODY_TEXT = "#E7ECF3";

/** Gradient-clipped leg name stops (contrast-checked on row fill). */
export const TIER_NAME_STOPS: Record<TierMaterialKey, string[]> = {
  silver: ["#F2F4F7", "#B9C1CC"],
  diamond: ["#CFEFFF", "#4DB8FF"],
  radiant: ["#FFF3CF", "#FFFFFF", "#FFC9D4"],
};

/** Strongest row-tint RGB at leading edge for body-text contrast. */
export const TIER_GLOW_BLEND: Record<TierMaterialKey, { rgb: string; alpha: number }> = {
  silver: { rgb: "210,218,230", alpha: 0.09 },
  diamond: { rgb: "56,176,255", alpha: 0.13 },
  radiant: { rgb: "255,196,110", alpha: 0.15 },
};

/** Banded metal wash peak opacity (100° linear stack). */
export const TIER_METAL_OVERALL_ALPHA: Record<TierMaterialKey, number> = {
  silver: 0.16,
  diamond: 0.2,
  radiant: 0.24,
};

/** Brushed noise overlay opacity on metal surface. */
export const TIER_METAL_BRUSH_OPACITY: Record<TierMaterialKey, number> = {
  silver: 0.035,
  diamond: 0.035,
  radiant: 0.045,
};

/** Shine sweep cycle length (seconds); travel segment is `TIER_SHINE_TRAVEL_S`. */
export const TIER_SHINE_CYCLE_S: Record<TierMaterialKey, number> = {
  silver: 16,
  diamond: 14,
  radiant: 12,
};

export const TIER_SHINE_TRAVEL_S = 4.5;

/** Optional text-column scrim alpha for body contrast on metal. */
export const TIER_LEG_TEXT_SCRIM_ALPHA = 0.15;

/** feTurbulence brushed-metal tile (data URL). */
export const TIER_METAL_BRUSH_NOISE_URL =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='128' height='128'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.72 0.14' numOctaves='4' seed='8' stitchTiles='stitch'/%3E%3CfeColorMatrix type='saturate' values='0'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)' opacity='1'/%3E%3C/svg%3E\")";

/** Card border / corner glow tokens. */
export const TIER_CARD_BORDER: Record<TierMaterialKey, string> = {
  silver: "linear-gradient(135deg, #EEF1F5 0%, #B9C1CC 50%, #8A939E 100%)",
  diamond: "linear-gradient(135deg, #E8F7FF 0%, #3FB4FF 45%, #1B7FBF 100%)",
  radiant: "linear-gradient(135deg, #F5D78E 0%, #FFB8C8 40%, #FFFFFF 70%, #C8E8FF 100%)",
};

export const TIER_CARD_GLOW_RGB: Record<TierMaterialKey, string> = {
  silver: "200, 210, 225",
  diamond: "63, 180, 255",
  radiant: "255, 210, 120",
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

export function legNameGradientStops(tier: TierMaterialKey): string[] {
  return TIER_NAME_STOPS[tier];
}

export function legNameGradientCss(tier: TierMaterialKey): string {
  const stops = legNameGradientStops(tier);
  if (stops.length === 3) {
    return `linear-gradient(135deg, ${stops[0]} 0%, ${stops[1]} 50%, ${stops[2]} 100%)`;
  }
  return `linear-gradient(135deg, ${stops[0]} 0%, ${stops[1]} 100%)`;
}

export function cardBorderGradient(tier: TierMaterialKey): string {
  return TIER_CARD_BORDER[tier];
}

export function cardGlowRgb(tier: TierMaterialKey): string {
  return TIER_CARD_GLOW_RGB[tier];
}

export function tierMeetsLegNameContrast(tier: TierMaterialKey): boolean {
  const stops = legNameGradientStops(tier);
  return stops.every((stop) => contrastRatio(stop, TIER_ROW_BACKGROUND) >= MIN_LEG_NAME_CONTRAST);
}

function blendRgbOver(bgHex: string, rgb: string, alpha: number): string {
  const [r, g, b] = rgb.split(",").map((x) => Number(x.trim()));
  const bg = hexToRgb(bgHex);
  const rr = Math.round(r * alpha + bg.r * (1 - alpha));
  const gg = Math.round(g * alpha + bg.g * (1 - alpha));
  const bb = Math.round(b * alpha + bg.b * (1 - alpha));
  return `#${[rr, gg, bb].map((x) => x.toString(16).padStart(2, "0")).join("")}`;
}

/** Body copy contrast on the strongest leg glow over the row fill. */
export function tierLegGlowMeetsBodyContrast(tier: TierMaterialKey): boolean {
  const { rgb, alpha } = TIER_GLOW_BLEND[tier];
  const blended = blendRgbOver(TIER_ROW_BACKGROUND, rgb, alpha);
  return contrastRatio(TIER_LEG_BODY_TEXT, blended) >= MIN_LEG_NAME_CONTRAST;
}

/** Body copy contrast on metal peak + optional text scrim. */
export function tierLegMetalMeetsBodyContrast(tier: TierMaterialKey): boolean {
  const { rgb } = TIER_GLOW_BLEND[tier];
  const metal = blendRgbOver(TIER_ROW_BACKGROUND, rgb, TIER_METAL_OVERALL_ALPHA[tier]);
  const withScrim = blendRgbOver(metal, "0,0,0", TIER_LEG_TEXT_SCRIM_ALPHA);
  return contrastRatio(TIER_LEG_BODY_TEXT, withScrim) >= MIN_LEG_NAME_CONTRAST;
}

export function tierLegShineTravelKeyframeEndPct(tier: TierMaterialKey): number {
  return (TIER_SHINE_TRAVEL_S / TIER_SHINE_CYCLE_S[tier]) * 100;
}

/** @deprecated Renamed tierLegGlowMeetsBodyContrast. */
export const tierLegWashMeetsBodyContrast = tierLegGlowMeetsBodyContrast;

/** @deprecated Renamed tierLegGlowMeetsBodyContrast. */
export const tierLegTileMeetsBodyContrast = tierLegGlowMeetsBodyContrast;

export function tierCardShellClass(tier: CardTier | null | undefined): string {
  if (!tier) return "";
  return `tier-card-shell tier-card-shell--${tier}`;
}

export function tierLegRowAttrs(
  tier: LegTier | null | undefined,
  opts?: { glow?: boolean }
): {
  "data-leg-tier"?: string;
  className: string;
} {
  const glow = opts?.glow !== false;
  if (!tier || tier === "none") {
    return { className: "" };
  }
  const glowClass = glow ? `tier-leg-glow tier-leg-glow--${tier} tier-leg-glow-bleed` : "";
  return {
    "data-leg-tier": tier,
    className: glowClass,
  };
}

export function tierLegPlayerNameClass(tier: LegTier | null | undefined): string {
  if (!tier || tier === "none") return "";
  switch (tier) {
    case "silver":
      return "tier-leg-name tier-leg-name--silver";
    case "diamond":
      return "tier-leg-name tier-leg-name--diamond";
    case "radiant":
      return "tier-leg-name tier-leg-name--radiant";
    default:
      return "";
  }
}

/** Stable per-leg shine stagger (0–6s) from leg id. */
export function tierLegShineDelayMs(legId: string): number {
  let h = 2166136261;
  for (let i = 0; i < legId.length; i++) {
    h ^= legId.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) % 6000;
}

export function tierLegShineDelayStyle(legId: string): Record<string, string> | undefined {
  if (!legId) return undefined;
  return { "--tier-shine-delay": `${tierLegShineDelayMs(legId)}ms` };
}

export function legTierGlowSuppressed(liveView: { state: string } | undefined): boolean {
  return liveView != null && liveView.state !== "pending";
}

/** @deprecated Renamed legTierGlowSuppressed. */
export const legTierWashSuppressed = legTierGlowSuppressed;