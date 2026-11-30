import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { flatRules } from "./fixtures/css-rules.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SKIPPED = new Set(["tokens.css", "fonts.css"]);

/** @param {string} dir @returns {string[]} */
function sheets(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sheets(path);
    return name.endsWith(".css") && !SKIPPED.has(name) ? [path] : [];
  });
}

const FILES = [...sheets(join(ROOT, "src/components")), ...sheets(join(ROOT, "src/foundation"))];
const NEUTRAL = /var\(--neuwo-color-(white|grey-[\w-]+)\)/;
const BRAND = /var\(--neuwo-color-(blue|blue-light|blue-dark|green|green-dark|red)\)/;
const FILL_PROPERTIES = new Set(["background", "background-color", "background-image", "box-shadow"]);
const DOT = new Set([".neuwo-status-dot", ".neuwo-status-dot--blue"]);

describe("recipes read theme roles", () => {
  it("covers the sheets", () => {
    expect(FILES.length).toBeGreaterThan(20);
  });

  for (const file of FILES) {
    const name = relative(ROOT, file);
    const rules = flatRules(readFileSync(file, "utf8"));

    it(`${name} never reads a neutral primitive`, () => {
      const found = rules.flatMap((rule) => [...rule.declarations].filter(([, value]) => NEUTRAL.test(value)).map(([property, value]) => `${rule.selectors.join(", ")} { ${property}: ${value} }`));
      expect(found).toEqual([]);
    });

    it(`${name} reads a brand primitive only as a fill`, () => {
      const found = [];
      for (const rule of rules) {
        for (const [property, value] of rule.declarations) {
          const match = BRAND.exec(value);
          if (!match) continue;
          if (FILL_PROPERTIES.has(property)) continue;
          if (property === "border-color") {
            const fill = rule.declarations.get("background") ?? rule.declarations.get("background-color");
            if (fill && fill.includes(match[0])) continue;
          }
          if (property === "color" && rule.selectors.every((selector) => DOT.has(selector))) continue;
          found.push(`${rule.selectors.join(", ")} { ${property}: ${value} }`);
        }
      }
      expect(found).toEqual([]);
    });
  }
});
