/** Compile-time default — runtime.json may override via setExperimentalCardRuntimeOverride. */
export const EXPERIMENTAL_CARD = false;

let runtimeOverride: boolean | null = null;

export function setExperimentalCardRuntimeOverride(v: boolean | null): void {
  runtimeOverride = v;
}

export function experimentalCardEnabled(): boolean {
  return runtimeOverride ?? EXPERIMENTAL_CARD;
}