import type { CardTier } from "./card-tier.js";
import type { LegTier } from "./leg-tier.js";

export type TierMaterialKey = Exclude<LegTier, "none">;

/** Design tokens for tier visuals (viewer UI only). */
export const TIER_MATERIALS: Record<
  TierMaterialKey,
  { light: string; mid: string; dark: string; extra?: string }
> = {
  gold: {
    light: "#F3E3B5",
    mid: "#D4A24C",
    dark: "#9C7323",
  },
  diamond: {
    light: "#EAF6FF",
    mid: "#9FD3F5",
    dark: "#5E8FB5",
  },
  radiant: {
    light: "#FFF4D6",
    mid: "#FFFFFF",
    dark: "#CDEBFF",
    extra: "#F6D9A8",
  },
};

/** Leg row / card fill used for contrast checks (matches Tailwind `card`). */
export const TIER_ROW_BACKGROUND = "#121821";

/** Card radius 16px − 4px (see `borderRadius.card`). */
export const TIER_LEG_TILE_RADIUS_PX = 12;

export const MIN_LEG_NAME_CONTRAST = 4.5;

/** Material wash opacities (90° linear, tier mid → transparent). */
export const TIER_LEG_WASH: Record<TierMaterialKey, { startPct: number; endPct: number }> = {
  radiant: { startPct: 0.18, endPct: 0.05 },
  diamond: { startPct: 0.15, endPct: 0.04 },
  gold: { startPct: 0.12, endPct: 0.03 },
};

/** Diagonal brushed-metal highlight band (~6%; radiant 8%). */
export const TIER_LEG_HIGHLIGHT_ALPHA: Record<TierMaterialKey, number> = {
  gold: 0.06,
  diamond: 0.06,
  radiant: 0.08,
};

export const TIER_LEG_BODY_TEXT = "#E7ECF3";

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

/** Gold name gradient dark stop — slightly lifted vs border token for 4.5:1 on row fill. */
export const GOLD_LEG_NAME_DARK = "#A88030";

/** Stops used for gradient-clipped leg names (diamond / radiant). */
export function legNameGradientStops(tier: TierMaterialKey): string[] {
  const m = TIER_MATERIALS[tier];
  if (tier === "radiant") {
    return [m.light, m.mid, m.dark, m.extra!];
  }
  if (tier === "gold") {
    return [m.light, m.mid, GOLD_LEG_NAME_DARK];
  }
  return [m.light, m.mid, m.dark];
}

export function legNameGradientCss(tier: TierMaterialKey): string {
  const stops = legNameGradientStops(tier);
  const pct = stops.length === 4 ? "0%, 35%, 70%, 100%" : "0%, 50%, 100%";
  const pairs = stops.map((c, i) => {
    const p = pct.split(", ")[i];
    return `${c} ${p}`;
  });
  return `linear-gradient(135deg, ${pairs.join(", ")})`;
}

export function cardBorderGradient(tier: TierMaterialKey): string {
  const { light, mid, dark, extra } = TIER_MATERIALS[tier];
  if (tier === "radiant" && extra) {
    return `linear-gradient(135deg, ${light}, ${mid}, ${dark}, ${extra})`;
  }
  return `linear-gradient(135deg, ${light} 0%, ${mid} 50%, ${dark} 100%)`;
}

export function cardGlowRgb(tier: TierMaterialKey): string {
  const { mid } = TIER_MATERIALS[tier];
  return hexToRgbCsv(mid);
}

function hexToRgbCsv(hex: string): string {
  const n = hex.replace("#", "");
  const r = parseInt(n.slice(0, 2), 16);
  const g = parseInt(n.slice(2, 4), 16);
  const b = parseInt(n.slice(4, 6), 16);
  return `${r}, ${g}, ${b}`;
}

export function tierMeetsLegNameContrast(tier: TierMaterialKey): boolean {
  const stops = legNameGradientStops(tier);
  return stops.every(
    (stop) => contrastRatio(stop, TIER_ROW_BACKGROUND) >= MIN_LEG_NAME_CONTRAST
  );
}

export function legTileWashGradient(tier: TierMaterialKey): string {
  const { mid } = TIER_MATERIALS[tier];
  const { startPct, endPct } = TIER_LEG_WASH[tier];
  return `linear-gradient(90deg, ${hexToRgba(mid, startPct)} 0%, ${hexToRgba(mid, endPct)} 40%, transparent 85%)`;
}

export function legTileHighlightGradient(tier: TierMaterialKey): string {
  const a = TIER_LEG_HIGHLIGHT_ALPHA[tier];
  return `linear-gradient(115deg, transparent 47%, rgba(255, 255, 255, ${a}) 50%, transparent 53%)`;
}

export function legTileBorderGradient(tier: TierMaterialKey): string {
  return cardBorderGradient(tier);
}

/** Body copy contrast on the strongest (left) wash over the row fill. */
export function tierLegTileMeetsBodyContrast(tier: TierMaterialKey): boolean {
  const { mid } = TIER_MATERIALS[tier];
  const { startPct } = TIER_LEG_WASH[tier];
  const blended = blendHexOver(TIER_ROW_BACKGROUND, mid, startPct);
  return contrastRatio(TIER_LEG_BODY_TEXT, blended) >= MIN_LEG_NAME_CONTRAST;
}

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
    className: `tier-leg-tile tier-leg-tile--${tier}`,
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