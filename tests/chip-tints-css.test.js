import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { resolve, tokensOf } from "../scripts/colour-fallback.js";
import { contrast, over } from "./fixtures/contrast.js";
import { flatRules } from "./fixtures/css-rules.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (/** @type {string} */ path) => readFileSync(join(root, path), "utf8");
const tokens = tokensOf(read("src/foundation/tokens.css"));
const steps = [...tokens.keys()]
  .map((name) => /^--neuwo-tint-blue-(\d+)$/.exec(name)?.[1])
  .filter((step) => step !== undefined)
  .map(Number)
  .sort((a, b) => a - b);
const page = resolve("var(--neuwo-color-body-bg)", tokens, "light");
const PAIR = /^light-dark\(var\(--neuwo-tint-(blue|green)-(\d+)\), var\(--neuwo-tint-(blue|green)-(\d+)\)\)$/;

/**
 * Each light tint a sheet gives a chip, with the tint step light should take: 2.5 times the dark share, the largest
 * step up to 30%, and for a background under brand-coloured text the largest at which that text still reads 4.5 : 1.
 * @param {string} path
 */
function tints(path) {
  const found = [];
  const rules = flatRules(read(path));
  /** @type {Map<string, string>} */
  const colours = new Map();
  for (const rule of rules) for (const selector of rule.selectors) if (rule.declarations.has("color")) colours.set(selector, rule.declarations.get("color") ?? "");
  for (const rule of rules) {
    const text = colours.get(rule.selectors[0]);
    for (const [property, value] of rule.declarations) {
      const pair = PAIR.exec(value);
      if (!pair) continue;
      const [, hue, light, darkHue, dark] = pair;
      let allowed = steps.filter((step) => step <= Math.min(30, Number(dark) * 2.5));
      if (property === "background" && text?.includes("-ink)")) {
        const ink = resolve(text, tokens, "light");
        const brand = resolve(`var(--neuwo-color-${hue})`, tokens, "dark");
        allowed = allowed.filter((step) => contrast(ink, over(brand, step / 100, page)) >= 4.5);
      }
      found.push({ where: `${rule.selectors.join(", ")} { ${property} }`, hue, darkHue, light: Number(light), expected: Math.max(...allowed) });
    }
  }
  return found;
}

describe("badge and deal ID tints in light", () => {
  for (const path of ["src/components/badge/badge.css", "src/components/deal-id/deal-id.css"]) {
    it(`gives each tint in ${path} 2.5 times its dark share in light, the largest step up to 30% its text still reads on`, () => {
      const found = tints(path);
      expect(found.length).toBeGreaterThanOrEqual(2);
      for (const { where, hue, darkHue, light, expected } of found) {
        expect(hue, where).toBe(darkHue);
        expect(light, where).toBe(expected);
      }
    });
  }

  it("lets borderless clear the light border, which it follows", () => {
    const css = read("src/components/badge/badge.css");
    expect(css.indexOf("@supports (color: light-dark(red, red))")).toBeGreaterThan(-1);
    expect(css.indexOf(".neuwo-badge--borderless {")).toBeGreaterThan(css.indexOf("@supports (color: light-dark(red, red))"));
  });
});
