import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";

const DEFAULT_ROW_PX = 92;
const OVERSCAN = 5;

interface Props<T> {
  items: T[];
  rowHeightPx?: number;
  className?: string;
  getKey: (item: T, index: number) => string;
  renderRow: (item: T, index: number) => ReactNode;
}

/** Window-scroll virtualization — keeps the page as the scroll container. */
export function VirtualPickList<T>({
  items,
  rowHeightPx = DEFAULT_ROW_PX,
  className = "",
  getKey,
  renderRow,
}: Props<T>) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [range, setRange] = useState({ start: 0, end: Math.min(items.length, 24) });

  useLayoutEffect(() => {
    const update = () => {
      const el = containerRef.current;
      if (!el || !items.length) return;
      const rect = el.getBoundingClientRect();
      const viewTop = Math.max(0, -rect.top);
      const viewBottom = viewTop + window.innerHeight;
      const start = Math.max(0, Math.floor(viewTop / rowHeightPx) - OVERSCAN);
      const end = Math.min(items.length, Math.ceil(viewBottom / rowHeightPx) + OVERSCAN);
      setRange((prev) => (prev.start === start && prev.end === end ? prev : { start, end }));
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, [items.length, rowHeightPx]);

  const { start, end } = range;
  const padTop = useMemo(() => start * rowHeightPx, [start, rowHeightPx]);
  const padBottom = useMemo(
    () => Math.max(0, (items.length - end) * rowHeightPx),
    [end, items.length, rowHeightPx]
  );
  const slice = items.slice(start, end);

  if (!items.length) return null;

  return (
    <div ref={containerRef} className={className} data-testid="picks-virtual-scroll">
      <div style={{ height: padTop }} aria-hidden />
      {slice.map((item, i) => {
        const index = start + i;
        return <div key={getKey(item, index)}>{renderRow(item, index)}</div>;
      })}
      <div style={{ height: padBottom }} aria-hidden />
    </div>
  );
}