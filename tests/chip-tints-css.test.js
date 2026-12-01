import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { tokensOf } from "../scripts/colour-fallback.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (/** @type {string} */ path) => readFileSync(join(root, path), "utf8");
const steps = [...tokensOf(read("src/foundation/tokens.css")).keys()]
  .map((name) => /^--neuwo-tint-blue-(\d+)$/.exec(name)?.[1])
  .filter((step) => step !== undefined)
  .map(Number);

describe("badge and deal ID tints in light", () => {
  for (const path of ["src/components/badge/badge.css", "src/components/deal-id/deal-id.css"]) {
    it(`gives each tint in ${path} 2.5 times its dark share in light, the largest step up to 30%`, () => {
      const pairs = [...read(path).matchAll(/light-dark\(var\(--neuwo-tint-(blue|green)-(\d+)\), var\(--neuwo-tint-(blue|green)-(\d+)\)\)/g)];
      expect(pairs.length).toBeGreaterThanOrEqual(2);
      for (const [pair, lightHue, light, darkHue, dark] of pairs) {
        const most = Math.min(30, Number(dark) * 2.5);
        expect(lightHue, pair).toBe(darkHue);
        expect(Number(light), pair).toBe(Math.max(...steps.filter((step) => step <= most)));
      }
    });
  }

  it("lets borderless clear the light border, which it follows", () => {
    const css = read("src/components/badge/badge.css");
    expect(css.indexOf("@supports (color: light-dark(red, red))")).toBeGreaterThan(-1);
    expect(css.indexOf(".neuwo-badge--borderless {")).toBeGreaterThan(css.indexOf("@supports (color: light-dark(red, red))"));
  });
});
