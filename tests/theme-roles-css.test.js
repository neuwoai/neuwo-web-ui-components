import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { flatRules } from "./fixtures/css-rules.js";
import { closing } from "./fixtures/specificity.js";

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
const MARKS = new Set([".neuwo-status-dot", ".neuwo-status-dot--blue", ".neuwo-spinner--blue", ".neuwo-spinner--green"]);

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
          if (property === "color" && rule.selectors.every((selector) => MARKS.has(selector))) continue;
          found.push(`${rule.selectors.join(", ")} { ${property}: ${value} }`);
        }
      }
      expect(found).toEqual([]);
    });
  }

  for (const file of FILES) {
    const name = relative(ROOT, file);
    it(`${name} reads light-dark() only inside a feature query`, () => {
      const code = readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
      const guarded = [...code.matchAll(/@supports \(color: light-dark\(red, red\)\) \{/g)].map((match) => [match.index, closing(code, match.index + match[0].length - 1, "{", "}")]);
      const stray = [...code.matchAll(/light-dark\(/g)].filter((match) => !guarded.some(([from, to]) => match.index > from && match.index < to));
      expect(stray.map((match) => code.slice(code.lastIndexOf("\n", match.index) + 1, code.indexOf("\n", match.index)).trim())).toEqual([]);
    });
  }
});
