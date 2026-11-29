export type ProfileGateInput = {
  age_confirmed_at: string | null;
  terms_accepted_at: string | null;
} | null;

export function profileOnboardingComplete(row: ProfileGateInput): boolean {
  return Boolean(row?.age_confirmed_at && row?.terms_accepted_at);
}

export function authGatePhase(
  configured: boolean,
  guest: boolean,
  hasSession: boolean,
  profile: ProfileGateInput
): "loading" | "signed_out" | "onboarding" | "ready" {
  if (!configured) return "ready";
  if (guest && !hasSession) return "ready";
  if (!hasSession) return "signed_out";
  if (!profileOnboardingComplete(profile)) return "onboarding";
  return "ready";
}