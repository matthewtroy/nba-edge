import fs from "fs";
import path from "path";
import { describe, expect, it } from "vitest";
import { resolveBuildSite, resolveCiRunMode } from "../lib/ci-run-mode";

const BUILD_IF = "steps.mode.outputs.build_site == '1'";
const DEPLOY_IF =
  "needs.pipeline.result == 'success' && needs.pipeline.outputs.build_site == '1'";

function stepIf(yml: string, stepName: string): string | undefined {
  const re = new RegExp(
    `- name: ${stepName.replace(/[()]/g, "\\$&")}\\n\\s+if: ([^\\n]+)`,
    "m"
  );
  return re.exec(yml)?.[1]?.trim();
}

describe("pipeline pages build gate", () => {
  const yml = fs.readFileSync(
    path.join(process.cwd(), ".github/workflows/pipeline.yml"),
    "utf8"
  );

  it("build, upload, and deploy share build_site gating", () => {
    expect(stepIf(yml, "Build site")).toBe(BUILD_IF);
    expect(stepIf(yml, "Upload Pages artifact")).toBe(BUILD_IF);
    expect(yml).toMatch(
      new RegExp(
        `deploy:\\s*\\n\\s*needs: pipeline\\s*\\n\\s*if: ${DEPLOY_IF.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`
      )
    );
    expect(yml).toMatch(/outputs:\s*\n\s*build_site: \$\{\{ steps\.mode\.outputs\.build_site \}\}/);
  });

  it("resolveBuildSite skips idle, backfill, and history probe", () => {
    const idle = resolveCiRunMode({
      event_name: "schedule",
      schedule: "35 10 * * *",
    });
    idle.run_pipeline = "0";
    expect(resolveBuildSite(idle, "")).toBe("0");

    const backfill = resolveCiRunMode({
      event_name: "workflow_dispatch",
      inputs: { backfill_history_from: "2026-11-01" },
    });
    expect(resolveBuildSite(backfill, "")).toBe("0");

    const probe = resolveCiRunMode({
      event_name: "workflow_dispatch",
      inputs: { history_probe_date: "2026-11-26" },
    });
    expect(resolveBuildSite(probe, "")).toBe("0");
  });

  it("resolveBuildSite allows restore-card-only dispatch", () => {
    const mode = resolveCiRunMode({
      event_name: "workflow_dispatch",
      inputs: { restore_card_from: "abc1234" },
    });
    expect(resolveBuildSite(mode, "abc1234")).toBe("1");
  });
});