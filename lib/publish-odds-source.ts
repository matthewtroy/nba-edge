/** Publish (official time, publish_now, missed-publish guard) reads the stored odds pull. It does not call the Odds API unless force_odds. */
export function publishReadsCacheOnly(opts: {
  publishNow?: boolean;
  scheduled950?: boolean;
  missedPublishSafety?: boolean;
  forceOdds?: boolean;
}): boolean {
  if (opts.forceOdds) return false;
  return Boolean(opts.publishNow || opts.scheduled950 || opts.missedPublishSafety);
}
