import { useEffect, useMemo } from "react";
import { createPortal } from "react-dom";
import { OVERLAY_Z } from "@lib/overlay-z-index";

export function ShareMultiFallbackSheet({
  open,
  blob,
  title,
  hint,
  copyText,
  onCopyText,
  onShareAgain,
  onClose,
}: {
  open: boolean;
  blob: Blob | null;
  title: string;
  hint?: string;
  copyText?: string;
  onCopyText?: () => void;
  onShareAgain: () => void;
  onClose: () => void;
}) {
  const url = useMemo(
    () => (blob ? URL.createObjectURL(blob) : null),
    [blob]
  );

  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);

  useEffect(() => {
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [url]);

  if (!open) return null;
  if (typeof document === "undefined") return null;

  return createPortal(
    <div
      className="fixed inset-0 flex flex-col bg-black/95 pointer-events-auto"
      style={{ zIndex: OVERLAY_Z.sheet }}
      data-testid="share-multi-fallback-sheet"
      role="dialog"
      aria-label="Share image"
    >
      <div className="flex items-center justify-between px-4 py-3 border-b border-white/10">
        <p className="text-sm font-semibold text-white truncate">{title}</p>
        <button
          type="button"
          className="text-white/60 text-sm px-2 py-1"
          onClick={onClose}
          aria-label="Close"
        >
          ✕
        </button>
      </div>
      <div className="flex-1 overflow-y-auto p-4 flex flex-col items-center justify-center gap-3">
        {hint ? (
          <p className="text-center text-sm text-white/70 px-4" data-testid="share-multi-fallback-hint">
            {hint}
          </p>
        ) : null}
        {!url ? (
          <div
            className="w-10 h-10 border-2 border-white/30 border-t-white rounded-full animate-spin"
            data-testid="share-multi-fallback-spinner"
            aria-hidden
          />
        ) : (
          <img
            src={url}
            alt={title}
            className="max-w-full w-[min(100%,430px)] h-auto rounded-lg select-none"
            draggable
          />
        )}
      </div>
      <p className="text-center text-xs text-white/50 px-4 pb-2">
        {url
          ? "Save the image or copy bet text below."
          : "Preparing image…"}
      </p>
      <div className="flex flex-wrap gap-2 p-4 pt-0 border-t border-white/10">
        {url ? (
          <a
            href={url}
            download="nba-edge-multi.png"
            className="flex-1 min-w-[40%] py-2.5 text-sm font-medium rounded-lg bg-white/10 text-white text-center"
            data-testid="share-multi-fallback-save"
          >
            Save image
          </a>
        ) : null}
        {copyText && onCopyText ? (
          <button
            type="button"
            className="flex-1 min-w-[40%] py-2.5 text-sm font-medium rounded-lg bg-white/10 text-white"
            data-testid="share-multi-fallback-copy"
            onClick={onCopyText}
          >
            Copy text
          </button>
        ) : null}
        <button
          type="button"
          className="flex-1 min-w-[40%] py-2.5 text-sm font-medium rounded-lg bg-white/10 text-white"
          onClick={onClose}
        >
          Close
        </button>
        <button
          type="button"
          className="flex-1 min-w-[40%] py-2.5 text-sm font-medium rounded-lg bg-white text-black"
          data-testid="share-multi-fallback-again"
          onClick={() => {
            void onShareAgain();
          }}
        >
          Share again
        </button>
      </div>
    </div>,
    document.body
  );
}

/** Fire Web Share when allowed; returns fallback reason if not. */
export function sharePngFile(
  blob: Blob,
  title: string
): Promise<"shared" | "fallback" | "aborted"> {
  const file = new File([blob], "nba-edge-multi.png", { type: "image/png" });
  if (!navigator.share) return Promise.resolve("fallback");
  if (navigator.canShare && !navigator.canShare({ files: [file] })) {
    return Promise.resolve("fallback");
  }
  return navigator
    .share({ files: [file], title })
    .then(() => "shared" as const)
    .catch((err: Error) => {
      if (err.name === "AbortError") return "aborted";
      if (err.name === "NotAllowedError" || err.name === "TypeError") return "fallback";
      return "fallback";
    });
}

/** True when `navigator.share` was invoked in the same turn as the caller (no preceding await). */
export function sharePngFileSyncStarted(blob: Blob, title: string): boolean {
  const file = new File([blob], "nba-edge-multi.png", { type: "image/png" });
  if (!navigator.share) return false;
  if (navigator.canShare && !navigator.canShare({ files: [file] })) return false;
  void navigator.share({ files: [file], title });
  return true;
}