export function adminDraftPreviewActive(opts: {
  isAdmin: boolean;
  officialInUse: boolean;
  building: boolean;
  awaitingPrices?: boolean;
}): boolean {
  if (!opts.isAdmin || opts.officialInUse) return false;
  return opts.building || Boolean(opts.awaitingPrices);
}