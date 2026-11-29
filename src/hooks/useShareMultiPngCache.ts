import { useCallback, useEffect, useRef, useState } from "react";
import {
  captureMultiCardSharePng,
  type CaptureMultiCardShareInput,
} from "../lib/share-multi-image";
import {
  SHARE_PNG_DEBOUNCE_MS,
  SHARE_PNG_LIVE_REFRESH_MS,
  sharePngCacheVersion,
} from "../lib/share-multi-cache";

const SHARE_PREPARE_RETRY_MS = 1800;

type CacheEntry = { blob: Blob; version: string; at: number };

export function useShareMultiPngCache(
  input: CaptureMultiCardShareInput | null,
  enabled: boolean,
  liveRefresh: boolean,
  onUserPrepareError?: (message: string) => void
) {
  const globalCache = useRef<Map<string, CacheEntry>>(new Map());
  const retriedVersions = useRef<Set<string>>(new Set());
  const inFlight = useRef<Promise<Blob | null> | null>(null);
  const inFlightVersion = useRef<string>("");
  const queuedVersion = useRef<string | null>(null);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [preparing, setPreparing] = useState(false);
  const version = input ? sharePngCacheVersion(input) : "";

  useEffect(() => {
    retriedVersions.current.clear();
  }, [version]);

  const runCapture = useCallback(
    async (force = false, userInitiated = false): Promise<Blob | null> => {
      if (!input || !enabled) return null;
      const v = sharePngCacheVersion(input);
      const hit = globalCache.current.get(v);
      if (hit && !force) {
        setBlob(hit.blob);
        return hit.blob;
      }
      if (inFlight.current && inFlightVersion.current === v && !force) {
        return inFlight.current;
      }
      if (inFlight.current && inFlightVersion.current !== v && !force) {
        queuedVersion.current = v;
        return null;
      }
      setPreparing(true);
      const work = (async () => {
      try {
        const next = await captureMultiCardSharePng(input);
        globalCache.current.set(v, { blob: next, version: v, at: Date.now() });
        if (sharePngCacheVersion(input) === v) setBlob(next);
        return next;
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Share prepare failed";
        if (userInitiated) {
          onUserPrepareError?.(msg);
        } else {
          console.warn(`[share-prepare] ${msg}`);
          if (!retriedVersions.current.has(v)) {
            retriedVersions.current.add(v);
            await new Promise((resolve) => window.setTimeout(resolve, SHARE_PREPARE_RETRY_MS));
            if (!input || !enabled || sharePngCacheVersion(input) !== v) return null;
            try {
              const retry = await captureMultiCardSharePng(input);
              globalCache.current.set(v, { blob: retry, version: v, at: Date.now() });
              if (sharePngCacheVersion(input) === v) setBlob(retry);
              return retry;
            } catch (retryErr) {
              const retryMsg =
                retryErr instanceof Error ? retryErr.message : "Share prepare failed";
              console.warn(`[share-prepare] retry failed: ${retryMsg}`);
            }
          }
        }
        return null;
      } finally {
        setPreparing(false);
        inFlight.current = null;
        inFlightVersion.current = "";
        const q = queuedVersion.current;
        queuedVersion.current = null;
        if (q && input && enabled && sharePngCacheVersion(input) === q) {
          queueMicrotask(() => void runCapture(false, false));
        }
      }
      })();
      inFlight.current = work;
      inFlightVersion.current = v;
      return work;
    },
    [input, enabled, onUserPrepareError]
  );

  useEffect(() => {
    if (!enabled || !input) {
      setBlob(null);
      return;
    }
    const hit = globalCache.current.get(version);
    if (hit) {
      setBlob(hit.blob);
      return;
    }
    const t = window.setTimeout(() => {
      const start = () => void runCapture(false, false);
      if (typeof requestIdleCallback === "function") {
        requestIdleCallback(start, { timeout: 3000 });
      } else {
        start();
      }
    }, SHARE_PNG_DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [version, enabled, input, runCapture]);

  useEffect(() => {
    if (!liveRefresh || !enabled || !input) return;
    const id = window.setInterval(() => {
      void runCapture(true, false);
    }, SHARE_PNG_LIVE_REFRESH_MS);
    return () => clearInterval(id);
  }, [liveRefresh, enabled, version, input, runCapture]);

  return { blob, preparing, runCapture };
}