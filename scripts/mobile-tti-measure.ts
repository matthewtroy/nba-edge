/**
 * Mobile TTI proxy: CPU 4×, 390×844 viewport, time until tab content is interactive.
 * Usage: npm run build && npx tsx scripts/mobile-tti-measure.ts [--base http://127.0.0.1:4173/nba-edge/]
 */
import { spawn } from "child_process";
import path from "path";
import { fileURLToPath } from "url";
import { chromium, type Browser, type Page } from "playwright";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");

type TabId = "today" | "picks" | "results";

interface TabProbe {
  tab: TabId;
  label: string;
  ready: (page: Page) => Promise<void>;
}

const PROBES: TabProbe[] = [
  {
    tab: "today",
    label: "Home (Today)",
    ready: async (page) => {
      await page
        .waitForFunction(() => !document.body.innerText.includes("Loading…"), undefined, {
          timeout: 60000,
        })
        .catch(() => undefined);
      await page.getByRole("button", { name: "Home" }).waitFor({ timeout: 60000 });
      await page
        .locator(
          '[data-testid="multi-card-footer"], [data-testid="multi-card-leg-rows"], [data-testid="slate-building"]'
        )
        .first()
        .waitFor({ timeout: 60000 });
    },
  },
  {
    tab: "picks",
    label: "Picks",
    ready: async (page) => {
      await page.getByRole("button", { name: "Picks" }).click();
      await page.getByTestId("picks-filters").waitFor({ state: "visible", timeout: 60000 });
      await page.getByTestId("pick-leg-row").first().waitFor({ state: "visible", timeout: 60000 });
    },
  },
  {
    tab: "results",
    label: "Results",
    ready: async (page) => {
      await page.getByRole("button", { name: "Results" }).click();
      await page.getByRole("heading", { name: "Results" }).waitFor({ timeout: 60000 });
      await page
        .getByText(/Main Play|Official track record/)
        .first()
        .waitFor({ timeout: 60000 });
    },
  },
];

function waitForServer(url: string, timeoutMs = 45000): Promise<void> {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const tick = async () => {
      try {
        const res = await fetch(url);
        if (res.ok) return resolve();
      } catch {
        /* retry */
      }
      if (Date.now() - start > timeoutMs) {
        reject(new Error(`Server not ready: ${url}`));
        return;
      }
      setTimeout(tick, 400);
    };
    tick();
  });
}

async function measureTab(browser: Browser, baseUrl: string, probe: TabProbe): Promise<number> {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  const page = await context.newPage();
  const client = await context.newCDPSession(page);
  await client.send("Emulation.setCPUThrottlingRate", { rate: 4 });

  const t0 = Date.now();
  await page.goto(`${baseUrl}?tab=${probe.tab}`, { waitUntil: "commit" });
  await probe.ready(page);
  const wallMs = Date.now() - t0;
  await context.close();
  return wallMs;
}

async function withPreview(fn: (baseUrl: string) => Promise<void>): Promise<void> {
  const argBase = process.argv.find((a) => a.startsWith("--base="))?.slice("--base=".length);
  if (argBase) {
    await fn(argBase.endsWith("/") ? argBase : `${argBase}/`);
    return;
  }
  const preview = spawn("npm", ["run", "preview", "--", "--host", "127.0.0.1", "--port", "4173"], {
    cwd: root,
    stdio: "ignore",
    env: { ...process.env, BROWSER: "none" },
  });
  const baseUrl = "http://127.0.0.1:4173/nba-edge/";
  try {
    await waitForServer(baseUrl);
    await fn(baseUrl);
  } finally {
    preview.kill("SIGTERM");
  }
}

async function main(): Promise<void> {
  const browser = await chromium.launch({ headless: true });
  try {
    await withPreview(async (baseUrl) => {
      const out: Record<string, number> = {};
      for (const probe of PROBES) {
        const ms = await measureTab(browser, baseUrl, probe);
        out[probe.tab] = ms;
        console.log(`${probe.label}\t${ms}ms`);
      }
      console.log(JSON.stringify({ baseUrl, cpuThrottle: 4, viewport: "390x844", ttiMs: out }));
    });
  } finally {
    await browser.close();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});