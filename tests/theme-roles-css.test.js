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
const NEUTRAL = /var\(--neuwo-color-(white|grey-[\w-]+)\s*[,)]/;
const BRAND = /var\(--neuwo-color-(blue|blue-light|blue-dark|green|green-dark|red)\s*[,)]/g;
const FILL_PROPERTIES = new Set(["background", "background-color", "background-image", "box-shadow"]);
const MARKS = new Set([".neuwo-status-dot", ".neuwo-status-dot--blue", ".neuwo-spinner--blue", ".neuwo-spinner--green"]);

/** @param {ReturnType<typeof flatRules>} rules */
const neutralReads = (rules) =>
  rules.flatMap((rule) => [...rule.declarations].filter(([, value]) => NEUTRAL.test(value)).map(([property, value]) => `${rule.selectors.join(", ")} { ${property}: ${value} }`));

/**
 * Each brand primitive a rule reads other than as a fill: a border is a fill's edge only beside that very fill, and a
 * colour only on a mark, the status dot or a spinner.
 * @param {ReturnType<typeof flatRules>} rules
 */
function brandReads(rules) {
  const found = [];
  for (const rule of rules) {
    const fill = rule.declarations.get("background") ?? rule.declarations.get("background-color");
    for (const [property, value] of rule.declarations) {
      if (FILL_PROPERTIES.has(property)) continue;
      for (const [, name] of value.matchAll(BRAND)) {
        if (property === "border-color" && fill === `var(--neuwo-color-${name})`) continue;
        if (property === "color" && rule.selectors.every((selector) => MARKS.has(selector))) continue;
        found.push(`${rule.selectors.join(", ")} { ${property}: ${value} }`);
      }
    }
  }
  return found;
}

describe("recipes read theme roles", () => {
  it("covers the sheets", () => {
    expect(FILES.length).toBeGreaterThan(20);
  });

  it("catches a primitive read with a fallback, a border beside a mere tint and every brand read in a value", () => {
    expect(neutralReads(flatRules(".a { color: var(--neuwo-color-grey-400, #888); }"))).toHaveLength(1);
    expect(neutralReads(flatRules(".a { color: var(--neuwo-color-white ); }"))).toHaveLength(1);
    expect(neutralReads(flatRules(".a { color: var(--neuwo-color-text-muted); }"))).toEqual([]);
    expect(brandReads(flatRules(".a { background: var(--neuwo-tint-blue-10); border-color: var(--neuwo-color-blue); }"))).toHaveLength(1);
    expect(brandReads(flatRules(".a { background: var(--neuwo-color-blue); border-color: var(--neuwo-color-blue); }"))).toEqual([]);
    expect(brandReads(flatRules(".a { background: var(--neuwo-color-blue); border-color: var(--neuwo-color-blue) var(--neuwo-color-green); }"))).toHaveLength(1);
    expect(brandReads(flatRules(".a { outline: 1px solid var(--neuwo-color-blue, red); }"))).toHaveLength(1);
    expect(brandReads(flatRules(".a { color: var(--neuwo-color-blue-ink); }"))).toEqual([]);
    expect(brandReads(flatRules(".neuwo-spinner--blue { color: var(--neuwo-color-blue); }"))).toEqual([]);
  });

  for (const file of FILES) {
    const name = relative(ROOT, file);
    const rules = flatRules(readFileSync(file, "utf8"));

    it(`${name} never reads a neutral primitive`, () => {
      expect(neutralReads(rules)).toEqual([]);
    });

    it(`${name} reads a brand primitive only as a fill`, () => {
      expect(brandReads(rules)).toEqual([]);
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
