import { describe, expect, it } from "vitest";
import fs from "fs";
import path from "path";
import { authGatePhase, profileOnboardingComplete } from "../lib/profile-onboarding";

describe("magic link auth — five checks", () => {
  it("1) premium sign-in UI wiring", () => {
    const signIn = fs.readFileSync(path.join(process.cwd(), "src/screens/SignInScreen.tsx"), "utf8");
    expect(signIn).toMatch(/data-testid="sign-in-screen"/);
    expect(signIn).toMatch(/NBA Edge/);
    expect(signIn).toMatch(/Send link/);
    expect(signIn).toMatch(/check-email/);
    expect(signIn).toMatch(/sign-in-error/);
    const app = fs.readFileSync(path.join(process.cwd(), "src/App.tsx"), "utf8");
    expect(app).toMatch(/SignInScreen/);
    expect(app).toMatch(/onContinueWithoutAccount/);
  });

  it("2) first-time gate requires age and terms", () => {
    const onboarding = fs.readFileSync(
      path.join(process.cwd(), "src/screens/OnboardingScreen.tsx"),
      "utf8"
    );
    expect(onboarding).toMatch(/age-checkbox/);
    expect(onboarding).toMatch(/terms-checkbox/);
    expect(onboarding).toMatch(/disabled=\{!canContinue/);
    const terms = fs.readFileSync(path.join(process.cwd(), "src/components/TermsBody.tsx"), "utf8");
    expect(terms).toMatch(/1800 858 858/);
    expect(terms).toMatch(/gamblinghelponline\.org\.au/);
    expect(profileOnboardingComplete({ age_confirmed_at: null, terms_accepted_at: null })).toBe(
      false
    );
  });

  it("3) confirmed profile reaches Home (ready phase)", () => {
    const complete = profileOnboardingComplete({
      age_confirmed_at: "2026-01-01T00:00:00Z",
      terms_accepted_at: "2026-01-01T00:00:00Z",
    });
    expect(complete).toBe(true);
    expect(
      authGatePhase(true, false, true, {
        age_confirmed_at: "2026-01-01T00:00:00Z",
        terms_accepted_at: "2026-01-01T00:00:00Z",
      })
    ).toBe("ready");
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