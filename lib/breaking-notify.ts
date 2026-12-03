import type { BreakingAngle } from "./breaking-angles.js";

export function breakingPushConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  return Boolean(env.NBA_EDGE_VAPID_PUBLIC_KEY?.trim() && env.NBA_EDGE_VAPID_PRIVATE_KEY?.trim());
}

/**
 * Push a breaking-angle alert when VAPID is configured.
 * Missing keys return without sending and without throwing.
 */
export async function notifyBreakingAngles(
  angles: Pick<BreakingAngle, "beneficiary" | "rung" | "price" | "fair" | "absence">[],
  opts?: {
    env?: NodeJS.ProcessEnv;
    send?: (title: string, body: string) => Promise<void>;
  }
): Promise<{ sent: boolean }> {
  if (!angles.length) return { sent: false };
  const env = opts?.env ?? process.env;
  if (!breakingPushConfigured(env)) return { sent: false };
  if (!opts?.send) return { sent: false };
  const body = angles
    .slice(0, 3)
    .map(
      (a) =>
        `${a.absence}: ${a.beneficiary} ${a.rung} $${a.price.toFixed(2)} (fair $${a.fair.toFixed(2)})`
    )
    .join(" · ");
  try {
    await opts.send("Breaking angle", body);
    return { sent: true };
  } catch {
    return { sent: false };
  }
}
