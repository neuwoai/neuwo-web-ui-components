import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { MARKER, WITHOUT_COLOUR, WITHOUT_LIGHT_DARK, colourFallbackCss, darkArm, hex, inHex, resolve, tokensOf } from "../scripts/colour-fallback.js";
import { distFile } from "./setup/dist.js";

const tokensCss = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../src/foundation/tokens.css"), "utf8");
const tokens = tokensOf(tokensCss);
const block = tokensCss.slice(tokensCss.indexOf(WITHOUT_COLOUR), tokensCss.indexOf(WITHOUT_LIGHT_DARK));
const lightless = tokensCss.slice(tokensCss.indexOf(WITHOUT_LIGHT_DARK));
/** @param {string} name */
const fallback = (name) => block.match(new RegExp(`^ {4}${name}: ([^;]+);$`, "m"))?.[1];

describe("colour token fallbacks", () => {
  it("end tokens.css with the block `npm run tokens:fallback` computes", () => {
    expect(tokensCss.endsWith(colourFallbackCss(tokensCss))).toBe(true);
  });

  it("apply only where oklch(), color-mix() or light-dark() is missing, choosing by @supports since a custom property never falls back", () => {
    expect(WITHOUT_COLOUR).toBe("@supports not ((color: oklch(0% 0 0)) and (color: color-mix(in srgb, red, red))) {");
    expect(WITHOUT_LIGHT_DARK).toBe("@supports (color: oklch(0% 0 0)) and (color: color-mix(in srgb, red, red)) and (not (color: light-dark(red, red))) {");
    expect(tokensCss.indexOf(MARKER)).toBeLessThan(tokensCss.indexOf(WITHOUT_COLOUR));
    expect(block.startsWith(`${WITHOUT_COLOUR}\n  :root {\n`)).toBe(true);
    expect(lightless.startsWith(`${WITHOUT_LIGHT_DARK}\n  :root {\n`)).toBe(true);
  });

  it("gives every token holding light-dark() its dark arm as written where only light-dark() is missing, and no other token", () => {
    const themed = [...tokens].filter(([, value]) => value.includes("light-dark(")).map(([name]) => name);
    expect(themed.length).toBeGreaterThan(20);
    expect([...lightless.matchAll(/^ {4}(--neuwo-[\w-]+): ([^;]+);$/gm)].map(([, name, value]) => [name, value])).toEqual(
      themed.map((name) => [name, darkArm(tokens.get(name) ?? "")]),
    );
    expect(lightless).not.toContain("light-dark(color");
    expect(lightless.replace(WITHOUT_LIGHT_DARK, "")).not.toContain("light-dark(");
  });

  it("leaves a brand colour's tints, focus ring and fill gradient to read it where only light-dark() is missing, so a root re-theme reaches them", () => {
    const value = (/** @type {string} */ name) => lightless.match(new RegExp(`^ {4}${name}: ([^;]+);$`, "m"))?.[1];
    expect(value("--neuwo-tint-blue-20")).toBeUndefined();
    expect(value("--neuwo-shadow-focus-ring")).toBeUndefined();
    expect(value("--neuwo-gradient-accent")).toBeUndefined();
    expect(tokens.get("--neuwo-shadow-focus-ring")).toContain("var(--neuwo-color-blue-ink)");
    expect(value("--neuwo-color-blue-ink")).toBe("var(--neuwo-color-blue)");
    expect(value("--neuwo-color-accent-mute")).toBe("var(--neuwo-color-grey-200)");
  });

  it("takes each light-dark() in a value to its dark arm, nested ones included", () => {
    expect(darkArm("0 1px light-dark(oklch(100% 0 0), var(--b)), 0 0 light-dark(red, light-dark(blue, green))")).toBe("0 1px var(--b), 0 0 green");
    expect(darkArm("var(--a)")).toBe("var(--a)");
  });

  it("resolves light-dark() to its light arm in light and its dark arm in dark, through var() and color-mix()", () => {
    const themed = new Map([["--a", "light-dark(oklch(100% 0 0), oklch(0% 0 0))"]]);
    expect(hex(resolve("var(--a)", themed, "light"))).toBe("#ffffff");
    expect(hex(resolve("var(--a)", themed))).toBe("#000000");
    expect(hex(resolve("color-mix(in srgb, var(--a) 50%, transparent)", themed, "light"))).toBe("#ffffff80");
  });

  it("writes a light-dark() value's dark arm into the fallback", () => {
    const themed = new Map([["--b", "oklch(0% 0 0)"]]);
    expect(inHex("0 1px light-dark(oklch(100% 0 0), var(--b))", themed)).toBe("0 1px #000000");
  });

  it("includes a token built from light-dark() in the fallback block", () => {
    expect(colourFallbackCss(":root {\n  --neuwo-c: light-dark(oklch(100% 0 0), oklch(0% 0 0));\n}\n")).toContain("--neuwo-c: #000000;");
  });

  it("keeps a light-dark() value's bare var() dark arm as var(), so a re-themed colour on :root reaches the token", () => {
    const css = ":root {\n  --neuwo-b: oklch(0% 0 0);\n  --neuwo-c: light-dark(oklch(100% 0 0), var(--neuwo-b));\n  --neuwo-d: light-dark(oklch(100% 0 0), color-mix(in srgb, var(--neuwo-b) 50%, transparent));\n}\n";
    const out = colourFallbackCss(css);
    expect(out).toContain("--neuwo-b: #000000;");
    expect(out).toContain("--neuwo-c: var(--neuwo-b);");
    expect(out).toContain("--neuwo-d: #00000080;");
  });

  it("give every token built from oklch(), color-mix() or light-dark() a value with none of them in it, a bare var() dark arm kept as it is", () => {
    const built = [...tokens].filter(([, value]) => /(oklch|color-mix|light-dark)\(/.test(value)).map(([name]) => name);
    expect(built.length).toBeGreaterThan(0);
    /** @type {Record<string, string>} */
    const kept = {};
    for (const name of built) {
      expect(fallback(name), name).toBeDefined();
      expect(fallback(name), name).not.toMatch(/oklch|color-mix|light-dark/);
      if (fallback(name)?.includes("var(")) kept[name] = fallback(name) ?? "";
    }
    expect(kept).toEqual({
      "--neuwo-color-blue-ink": "var(--neuwo-color-blue)",
      "--neuwo-color-blue-ink-hover": "var(--neuwo-color-blue-dark)",
      "--neuwo-color-green-ink": "var(--neuwo-color-green)",
      "--neuwo-color-red-ink": "var(--neuwo-color-red)",
      "--neuwo-color-logo-wo": "var(--neuwo-color-blue)",
      "--neuwo-color-overlay": "var(--neuwo-color-white)",
      "--neuwo-color-code-bg": "var(--neuwo-color-grey-100)",
      "--neuwo-color-accent-mute": "var(--neuwo-color-grey-200)",
    });
    for (const [name, value] of Object.entries(kept)) {
      expect(tokens.get(name), name).toMatch(new RegExp(`^light-dark\\(.*, ${value.replace(/[()]/g, "\\$&")}\\)$`));
      const target = /^var\((--neuwo-[\w-]+)\)$/.exec(value)?.[1] ?? "";
      expect(tokens.has(target), target).toBe(true);
      expect(fallback(target) ?? tokens.get(target), name).toBe(inHex(tokens.get(name) ?? "", tokens));
    }
    expect([...block.matchAll(/^ {4}(--neuwo-[\w-]+):/gm)].map(([, name]) => name)).toEqual(built);
  });

  it.each([
    ["--neuwo-color-blue", "#0aa5c3"],
    ["--neuwo-color-white", "#f1f5f9"],
    ["--neuwo-color-grey-50", "#0f172a"],
    ["--neuwo-color-grey-200", "#1e293b"],
    ["--neuwo-color-grey-300", "#334155"],
    ["--neuwo-color-grey-400", "#94a3b8"],
    ["--neuwo-color-grey-500", "#64748b"],
    ["--neuwo-color-grey-600", "#cbd5e1"],
    ["--neuwo-color-grey-700", "#e2e8f0"],
    ["--neuwo-color-grey-800", "#f1f5f9"],
    ["--neuwo-color-grey-900", "#f8fafc"],
  ])("converts %s to %s, the hex the brand and Tailwind's slate scale publish", (name, expected) => {
    expect(fallback(name)).toBe(expected);
  });

  it("mixes a tint as its colour at the tint's alpha, as color-mix with transparent does", () => {
    expect(fallback("--neuwo-tint-blue-20")).toBe("#0aa5c333");
    expect(fallback("--neuwo-tint-red-20")).toBe(`${fallback("--neuwo-color-red")}33`);
    expect(fallback("--neuwo-tint-green-5")).toBe(`${fallback("--neuwo-color-green")}0d`);
  });

  it("keeps a gradient's and a shadow's shape, swapping only the colours", () => {
    expect(fallback("--neuwo-gradient-accent")).toBe("linear-gradient(135deg, #0c99b5 0 10%, #7fbb45 90% 100%)");
    expect(fallback("--neuwo-gradient-accent-text")).toBe(fallback("--neuwo-gradient-accent"));
    expect(fallback("--neuwo-shadow-sm")).toBe("0 0.0625rem 0.125rem #0000004d");
    expect(fallback("--neuwo-color-shimmer")).toBe("#ffffff40");
  });

  it("finds every colour inside sRGB, so no fallback is clipped", () => {
    for (const [name, value] of tokens) {
      if (!/^(oklch|color-mix)\(/.test(value)) continue;
      const colour = resolve(value, tokens);
      for (const channel of [colour.r, colour.g, colour.b]) {
        expect(channel, name).toBeGreaterThan(-0.0005);
        expect(channel, name).toBeLessThan(1.0005);
      }
    }
  });

  it("writes opaque colours as six digits and translucent ones as eight", () => {
    expect(hex({ r: 1, g: 0, b: 0.5, a: 1 })).toBe("#ff0080");
    expect(hex({ r: 0, g: 0, b: 0, a: 0.3 })).toBe("#0000004d");
  });

  it("ships in every sheet that carries the tokens", () => {
    for (const sheet of ["neuwo.css", "neuwo-components.css", "foundation/tokens.css"]) {
      expect(readFileSync(distFile(sheet), "utf8"), sheet).toContain(MARKER);
    }
  });
});
