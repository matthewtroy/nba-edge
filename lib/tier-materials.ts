import type { CardTier } from "./card-tier.js";
import type { LegTier } from "./leg-tier.js";

export type TierMaterialKey = Exclude<LegTier, "none">;

/** Leg row / card fill used for contrast checks (matches Tailwind `card`). */
export const TIER_ROW_BACKGROUND = "#121821";

export const MIN_LEG_NAME_CONTRAST = 4.5;

export const TIER_LEG_BODY_TEXT = "#E7ECF3";

/** Gradient-clipped leg name stops (contrast-checked on row fill). */
export const TIER_NAME_STOPS: Record<TierMaterialKey, string[]> = {
  gold: ["#FFD98A", "#E0A43A"],
  diamond: ["#BFEAFF", "#3FB4FF"],
  radiant: ["#FFF1C9", "#FFFFFF", "#FFC6D2"],
};

/** 90° edge-to-edge washes (left → transparent). */
export const TIER_LEG_WASH_CSS: Record<TierMaterialKey, string> = {
  gold: "linear-gradient(90deg, rgba(232,176,64,0.20) 0%, rgba(232,176,64,0.06) 60%, transparent 100%)",
  diamond:
    "linear-gradient(90deg, rgba(40,170,255,0.24) 0%, rgba(40,170,255,0.07) 60%, transparent 100%)",
  radiant:
    "linear-gradient(90deg, rgba(255,196,92,0.28) 0%, rgba(255,150,170,0.14) 45%, rgba(255,255,255,0.04) 80%, transparent 100%)",
};

/** Strongest wash RGB at 0% for body-text contrast. */
export const TIER_WASH_BLEND: Record<TierMaterialKey, { rgb: string; alpha: number }> = {
  gold: { rgb: "232,176,64", alpha: 0.2 },
  diamond: { rgb: "40,170,255", alpha: 0.24 },
  radiant: { rgb: "255,196,92", alpha: 0.28 },
};

/** Card border / corner glow tokens. */
export const TIER_CARD_BORDER: Record<TierMaterialKey, string> = {
  gold: "linear-gradient(135deg, #FFD98A 0%, #E0A43A 50%, #9C7323 100%)",
  diamond: "linear-gradient(135deg, #E8F7FF 0%, #3FB4FF 45%, #1B7FBF 100%)",
  radiant: "linear-gradient(135deg, #F5D78E 0%, #FFB8C8 40%, #FFFFFF 70%, #C8E8FF 100%)",
};

export const TIER_CARD_GLOW_RGB: Record<TierMaterialKey, string> = {
  gold: "224, 164, 58",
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

export function legWashGradient(tier: TierMaterialKey): string {
  return TIER_LEG_WASH_CSS[tier];
}

function blendRgbOver(bgHex: string, rgb: string, alpha: number): string {
  const [r, g, b] = rgb.split(",").map((x) => Number(x.trim()));
  const bg = hexToRgb(bgHex);
  const rr = Math.round(r * alpha + bg.r * (1 - alpha));
  const gg = Math.round(g * alpha + bg.g * (1 - alpha));
  const bb = Math.round(b * alpha + bg.b * (1 - alpha));
  return `#${[rr, gg, bb].map((x) => x.toString(16).padStart(2, "0")).join("")}`;
}

/** Body copy contrast on the strongest (left) wash over the row fill. */
export function tierLegWashMeetsBodyContrast(tier: TierMaterialKey): boolean {
  const { rgb, alpha } = TIER_WASH_BLEND[tier];
  const blended = blendRgbOver(TIER_ROW_BACKGROUND, rgb, alpha);
  return contrastRatio(TIER_LEG_BODY_TEXT, blended) >= MIN_LEG_NAME_CONTRAST;
}

/** @deprecated Renamed tierLegWashMeetsBodyContrast. */
export const tierLegTileMeetsBodyContrast = tierLegWashMeetsBodyContrast;

export function tierCardShellClass(tier: CardTier | null | undefined): string {
  if (!tier) return "";
  return `tier-card-shell tier-card-shell--${tier}`;
}

export function tierLegRowAttrs(
  tier: LegTier | null | undefined,
  opts?: { wash?: boolean }
): {
  "data-leg-tier"?: string;
  className: string;
} {
  const wash = opts?.wash !== false;
  if (!tier || tier === "none") {
    return { className: "" };
  }
  const washClass = wash ? `tier-leg-wash tier-leg-wash--${tier}` : "";
  return {
    "data-leg-tier": tier,
    className: washClass,
  };
}

export function tierLegPlayerNameClass(tier: LegTier | null | undefined): string {
  if (!tier || tier === "none") return "";
  switch (tier) {
    case "gold":
      return "tier-leg-name tier-leg-name--gold";
    case "diamond":
      return "tier-leg-name tier-leg-name--diamond";
    case "radiant":
      return "tier-leg-name tier-leg-name--radiant";
    default:
      return "";
  }
}

export function legTierWashSuppressed(liveView: { state: string } | undefined): boolean {
  return liveView != null && liveView.state !== "pending";
}