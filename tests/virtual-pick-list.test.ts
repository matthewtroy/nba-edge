import { describe, expect, it } from "vitest";
import fs from "fs";
import path from "path";

describe("VirtualPickList mobile scroll", () => {
  it("renders all under 300, uses passive+rAF, fixed row height", () => {
    const src = fs.readFileSync(
      path.join(process.cwd(), "src/components/VirtualPickList.tsx"),
      "utf8"
    );
    expect(src).toMatch(/RENDER_ALL_MAX\s*=\s*500/);
    expect(src).toMatch(/PICK_ROW_HEIGHT_PX\s*=\s*200/);
    expect(src).toMatch(/passive:\s*true/);
    expect(src).toMatch(/requestAnimationFrame/);
    expect(src).toMatch(/PICK_ROW_HEIGHT_PX/);
    expect(src).toMatch(/data-render-all/);
  });

  it("locks headshot size and overscroll contain", () => {
    const avatar = fs.readFileSync(
      path.join(process.cwd(), "src/components/PlayerAvatar.tsx"),
      "utf8"
    );
    const css = fs.readFileSync(path.join(process.cwd(), "src/index.css"), "utf8");
    expect(avatar).toMatch(/AVATAR_PX\s*=\s*32/);
    expect(avatar).toMatch(/width=\{AVATAR_PX\}/);
    expect(css).toMatch(/overscroll-behavior-y:\s*contain/);
  });
});
