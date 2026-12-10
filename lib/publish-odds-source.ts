/**
 * Official 7pm / missed-publish guard reads the stored scout/prepublish pull.
 * `publish_now` pulls (matches workflow input + skip_odds=0) unless force_odds already forces a pull.
 */
export function publishReadsCacheOnly(opts: {
  publishNow?: boolean;
  scheduled950?: boolean;
  missedPublishSafety?: boolean;
  forceOdds?: boolean;
}): boolean {
  if (opts.forceOdds) return false;
  if (opts.publishNow) return false;
  return Boolean(opts.scheduled950 || opts.missedPublishSafety);
}
