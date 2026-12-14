import { useLayoutEffect, useRef, useState, type ReactNode } from "react";

/** Stable virtual spacer — tall enough for reason lines; Prefer render-all when possible. */
export const PICK_ROW_HEIGHT_PX = 200;
const OVERSCAN = 6;
/** Below this count, render every row (avoids iOS Safari jump on spacer churn). */
const RENDER_ALL_MAX = 500;

interface Props<T> {
  items: T[];
  rowHeightPx?: number;
  className?: string;
  getKey: (item: T, index: number) => string;
  renderRow: (item: T, index: number) => ReactNode;
}

/**
 * Window is the single scroll container. Passive listeners + rAF; no setState when
 * the visible range is unchanged. Lists under ~300 rows render fully.
 */
export function VirtualPickList<T>({
  items,
  rowHeightPx = PICK_ROW_HEIGHT_PX,
  className = "",
  getKey,
  renderRow,
}: Props<T>) {
  const containerRef = useRef<HTMLDivElement>(null);
  const rafRef = useRef(0);
  const rangeRef = useRef({ start: 0, end: Math.min(items.length, 24) });
  const [range, setRange] = useState(rangeRef.current);

  const renderAll = items.length > 0 && items.length <= RENDER_ALL_MAX;

  useLayoutEffect(() => {
    if (renderAll) return;

    const syncRange = () => {
      const el = containerRef.current;
      if (!el || !items.length) return;
      const rect = el.getBoundingClientRect();
      const viewTop = Math.max(0, -rect.top);
      const viewBottom = viewTop + window.innerHeight;
      const start = Math.max(0, Math.floor(viewTop / rowHeightPx) - OVERSCAN);
      const end = Math.min(items.length, Math.ceil(viewBottom / rowHeightPx) + OVERSCAN);
      const prev = rangeRef.current;
      if (prev.start === start && prev.end === end) return;
      rangeRef.current = { start, end };
      setRange({ start, end });
    };

    const onScrollOrResize = () => {
      if (rafRef.current) return;
      rafRef.current = window.requestAnimationFrame(() => {
        rafRef.current = 0;
        syncRange();
      });
    };

    syncRange();
    window.addEventListener("scroll", onScrollOrResize, { passive: true });
    window.addEventListener("resize", onScrollOrResize, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScrollOrResize);
      window.removeEventListener("resize", onScrollOrResize);
      if (rafRef.current) window.cancelAnimationFrame(rafRef.current);
    };
  }, [items.length, rowHeightPx, renderAll]);

  if (!items.length) return null;

  if (renderAll) {
    return (
      <div
        ref={containerRef}
        className={className}
        data-testid="picks-virtual-scroll"
        data-render-all="true"
      >
        {items.map((item, index) => (
          <div
            key={getKey(item, index)}
            className="pick-virtual-row"
            style={{ minHeight: rowHeightPx }}
          >
            {renderRow(item, index)}
          </div>
        ))}
      </div>
    );
  }

  const { start, end } = range;
  const padTop = start * rowHeightPx;
  const padBottom = Math.max(0, (items.length - end) * rowHeightPx);
  const slice = items.slice(start, end);

  return (
    <div
      ref={containerRef}
      className={className}
      data-testid="picks-virtual-scroll"
      data-render-all="false"
    >
      <div style={{ height: padTop }} aria-hidden />
      {slice.map((item, i) => {
        const index = start + i;
        return (
          <div
            key={getKey(item, index)}
            className="pick-virtual-row"
            style={{ minHeight: rowHeightPx, height: rowHeightPx, overflow: "hidden" }}
          >
            {renderRow(item, index)}
          </div>
        );
      })}
      <div style={{ height: padBottom }} aria-hidden />
    </div>
  );
}
