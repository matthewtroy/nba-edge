import { lineMovementToneClass, type LineMovementBadge as Badge } from "@lib/line-movement";

export function LineMovementBadge({
  badge,
  testId = "line-movement-badge",
}: {
  badge: Badge;
  testId?: string;
}) {
  return (
    <span
      data-testid={testId}
      data-line-tone={badge.tone}
      data-share-static="1"
      className={`text-[10px] font-medium tabular-nums ${lineMovementToneClass(badge.tone)}`}
    >
      {badge.label}
    </span>
  );
}