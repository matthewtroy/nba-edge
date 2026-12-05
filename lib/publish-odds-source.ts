/** Publish (9:50pm, publish_now, missed-publish guard) reads the stored odds pull. It does not call the Odds API. */
export function publishReadsCacheOnly(opts: {
  publishNow?: boolean;
  scheduled950?: boolean;
  missedPublishSafety?: boolean;
}): boolean {
  return Boolean(opts.publishNow || opts.scheduled950 || opts.missedPublishSafety);
}
