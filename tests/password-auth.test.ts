import { describe, expect, it } from "vitest";
import fs from "fs";
import path from "path";
import { authGatePhase, profileOnboardingComplete } from "../lib/profile-onboarding";

describe("password auth — five checks", () => {
  it("1) premium password sign-in UI wiring", () => {
    const signIn = fs.readFileSync(path.join(process.cwd(), "src/screens/SignInScreen.tsx"), "utf8");
    const brand = fs.readFileSync(path.join(process.cwd(), "src/config/brand.ts"), "utf8");
    expect(brand).toMatch(/APP_NAME\s*=\s*"NBA Edge"/);
    expect(signIn).toMatch(/data-testid="sign-in-screen"/);
    expect(signIn).toMatch(/auth-segment/);
    expect(signIn).toMatch(/sign-in-password/);
    expect(signIn).toMatch(/forgot-password-link/);
    expect(signIn).toMatch(/create-submit/);
    expect(signIn).toMatch(/check-email/);
    expect(signIn).toMatch(/reset-password-submit/);
    expect(signIn).not.toMatch(/browse-without-account/);
    expect(signIn).not.toMatch(/Send link/);
    expect(signIn).not.toMatch(/magic link/i);
    const app = fs.readFileSync(path.join(process.cwd(), "src/App.tsx"), "utf8");
    expect(app).toMatch(/SignInScreen/);
    expect(app).toMatch(/signInWithPassword/);
    expect(app).not.toMatch(/onContinueWithoutAccount/);
    expect(app).not.toMatch(/continueAsGuest/);
    const hook = fs.readFileSync(path.join(process.cwd(), "src/hooks/useAuth.ts"), "utf8");
    expect(hook).toMatch(/signInWithPassword/);
    expect(hook).toMatch(/signUp/);
    expect(hook).toMatch(/resetPasswordForEmail/);
    expect(hook).not.toMatch(/signInWithOtp/);
    expect(hook).not.toMatch(/guestBrowse/);
  });

  it("2) create account + onboarding age and terms", () => {
    const signIn = fs.readFileSync(path.join(process.cwd(), "src/screens/SignInScreen.tsx"), "utf8");
    expect(signIn).toMatch(/create-age-checkbox/);
    expect(signIn).toMatch(/create-terms-checkbox/);
    expect(signIn).toMatch(/password-strength-hint/);
    const onboarding = fs.readFileSync(
      path.join(process.cwd(), "src/screens/OnboardingScreen.tsx"),
      "utf8"
    );
    expect(onboarding).toMatch(/age-checkbox/);
    expect(onboarding).toMatch(/terms-checkbox/);
    const terms = fs.readFileSync(path.join(process.cwd(), "src/components/TermsBody.tsx"), "utf8");
    expect(terms).toMatch(/1800 858 858/);
    expect(terms).toMatch(/gamblinghelponline\.org\.au/);
    expect(profileOnboardingComplete({ age_confirmed_at: null, terms_accepted_at: null })).toBe(
      false
    );
    const hook = fs.readFileSync(path.join(process.cwd(), "src/hooks/useAuth.ts"), "utf8");
    expect(hook).toMatch(/age_confirmed_at/);
    expect(hook).toMatch(/terms_accepted_at/);
  });

  it("3) confirmed profile reaches Home (ready phase)", () => {
    const complete = profileOnboardingComplete({
      age_confirmed_at: "2026-01-01T00:00:00Z",
      terms_accepted_at: "2026-01-01T00:00:00Z",
    });
    expect(complete).toBe(true);
    expect(
      authGatePhase(true, true, {
        age_confirmed_at: "2026-01-01T00:00:00Z",
        terms_accepted_at: "2026-01-01T00:00:00Z",
      })
    ).toBe("ready");
    expect(authGatePhase(true, false, null)).toBe("signed_out");
    const app = fs.readFileSync(path.join(process.cwd(), "src/App.tsx"), "utf8");
    expect(app).toMatch(/auth\.phase === "onboarding"/);
    expect(app).toMatch(/OnboardingScreen/);
    expect(app).toMatch(/TabBar/);
  });

  it("4) sign out from Results footer account menu", () => {
    const results = fs.readFileSync(path.join(process.cwd(), "src/screens/ResultsScreen.tsx"), "utf8");
    const menu = fs.readFileSync(path.join(process.cwd(), "src/components/AccountMenu.tsx"), "utf8");
    expect(results).toMatch(/AccountMenu/);
    expect(menu).toMatch(/Sign out/);
    expect(menu).toMatch(/onSignOut/);
    expect(results).toMatch(/onSignOut/);
    const app = fs.readFileSync(path.join(process.cwd(), "src/App.tsx"), "utf8");
    expect(app).toMatch(/signOut/);
  });

  it("5) no hardcoded Supabase keys in app source", () => {
    const walk = (dir: string): string[] => {
      const out: string[] = [];
      for (const name of fs.readdirSync(dir)) {
        const full = path.join(dir, name);
        const st = fs.statSync(full);
        if (st.isDirectory()) out.push(...walk(full));
        else if (/\.(tsx|ts)$/.test(name)) out.push(full);
      }
      return out;
    };
    const jwtLike = /eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/;
    const supabaseHost = /dzikozvlfrvsstkhzkzj/;
    for (const file of walk(path.join(process.cwd(), "src"))) {
      const text = fs.readFileSync(file, "utf8");
      expect(text, file).not.toMatch(jwtLike);
      expect(text, file).not.toMatch(supabaseHost);
    }
    const browser = fs.readFileSync(path.join(process.cwd(), "src/lib/supabase-browser.ts"), "utf8");
    expect(browser).toMatch(/import\.meta\.env\.VITE_SUPABASE_URL/);
    expect(browser).toMatch(/import\.meta\.env\.VITE_SUPABASE_ANON_KEY/);
  });
});