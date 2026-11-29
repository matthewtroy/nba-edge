/** Plain-language Supabase auth errors for the sign-in UI. */
export function friendlyAuthError(raw: string): string {
  const lower = raw.toLowerCase();
  if (lower.includes("rate limit") || lower.includes("too many")) {
    return "Too many attempts — wait a minute and try again.";
  }
  if (lower.includes("invalid login credentials")) {
    return "Email or password didn’t match. Try again or reset your password.";
  }
  if (lower.includes("email not confirmed")) {
    return "Confirm your email first — check your inbox for the link.";
  }
  if (lower.includes("invalid") && lower.includes("email")) {
    return "Enter a valid email address.";
  }
  if (lower.includes("password") && (lower.includes("weak") || lower.includes("short"))) {
    return "Use at least 8 characters for your password.";
  }
  if (lower.includes("already registered") || lower.includes("already been registered")) {
    return "An account with this email already exists. Sign in instead.";
  }
  if (lower.includes("signup") && lower.includes("disabled")) {
    return "Email sign-up is not enabled yet.";
  }
  return "Something went wrong. Try again.";
}

export const FORGOT_PASSWORD_NEUTRAL_MESSAGE =
  "If an account exists for that address, we sent password reset instructions.";
