/** Shared overlay stacking — always above in-app content (tier glow, cards). */
export const OVERLAY_Z = {
  /** Top of main app (#root phone shell). */
  appContentMax: 50,
  backdrop: 1000,
  sheet: 1010,
  sheetNested: 1020,
  toast: 1100,
} as const;