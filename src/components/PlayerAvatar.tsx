import { useState } from "react";
import { playerInitials } from "@lib/player-headshot";
import { headshotPublicUrl } from "@lib/headshot-display";

/** Fixed 32×32 — avoids iOS Safari scroll jumps when images load. */
const AVATAR_PX = 32;

export function PlayerAvatar({
  name,
  playerId,
  headshotUrl,
  className = "w-8 h-8 rounded-lg bg-white/10 object-cover shrink-0",
}: {
  name: string;
  playerId?: string;
  headshotUrl?: string;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  const resolved =
    playerId && playerId.length
      ? headshotPublicUrl(playerId, headshotUrl, import.meta.env.BASE_URL)
      : headshotUrl?.trim();
  const showImg = resolved && !failed;
  const sizeStyle = {
    width: AVATAR_PX,
    height: AVATAR_PX,
    minWidth: AVATAR_PX,
    minHeight: AVATAR_PX,
  } as const;
  if (!showImg) {
    return (
      <span
        className={`${className} inline-flex items-center justify-center bg-white/10 text-[10px] font-semibold text-white/70`}
        style={sizeStyle}
        aria-hidden
      >
        {playerInitials(name)}
      </span>
    );
  }
  return (
    <img
      src={resolved}
      alt=""
      width={AVATAR_PX}
      height={AVATAR_PX}
      decoding="async"
      className={className.replace(/\bbg-page\b/, "bg-white/10")}
      style={sizeStyle}
      onError={() => setFailed(true)}
    />
  );
}