import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { hex, resolve, tokensOf, MARKER, WITHOUT_LIGHT_DARK } from "../scripts/colour-fallback.js";
import { contrast } from "./fixtures/contrast.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const tokensCss = readFileSync(join(root, "src/foundation/tokens.css"), "utf8");
const before = tokensOf(readFileSync(join(root, "tests/fixtures/dark-tokens-before.css"), "utf8"));
const now = tokensOf(tokensCss);

/** @param {string} name @returns {[string, string]} */
function arms(name) {
  const value = now.get(name) ?? "";
  const inner = /^light-dark\(([\s\S]*)\)$/.exec(value)?.[1];
  if (inner === undefined) throw new Error(`${name} is not themed: ${value}`);
  let depth = 0;
  for (let i = 0; i < inner.length; i++) {
    if (inner[i] === "(") depth++;
    else if (inner[i] === ")") depth--;
    else if (inner[i] === "," && depth === 0) return [inner.slice(0, i).trim(), inner.slice(i + 1).trim()];
  }
  throw new Error(`no two arms in ${value}`);
}

/** @param {string} name */
const light = (name) => resolve(now.get(name) ?? "", now, "light");
/** @param {string} name */
const dark = (name) => resolve(now.get(name) ?? "", now, "dark");

/** @param {string} colour @returns {{ l: number, c: number, h: number, a: number } | null} */
function parts(colour) {
  const match = /^oklch\(([\d.]+)% ([\d.]+) ([\d.]+|none)(?: \/ ([\d.]+))?\)$/.exec(colour);
  if (!match) return null;
  return { l: Number(match[1]), c: Number(match[2]), h: match[3] === "none" ? 0 : Number(match[3]), a: match[4] === undefined ? 1 : Number(match[4]) };
}

/**
 * A value with each colour in it, a `var()` of a colour token included, written as its dark sRGB channels and alpha to
 * six decimals, or null when it holds no colour.
 * @param {string} value
 * @param {Map<string, string>} tokens
 */
function exact(value, tokens) {
  let out = "";
  let at = 0;
  let found = false;
  for (const match of value.matchAll(/(oklch|color-mix|light-dark|var)\(/g)) {
    if (match.index < at) continue;
    let depth = 0;
    let end = match.index + match[1].length;
    for (; end < value.length; end++) {
      if (value[end] === "(") depth++;
      else if (value[end] === ")" && --depth === 0) break;
    }
    const call = value.slice(match.index, end + 1);
    let colour;
    try {
      colour = resolve(call, tokens);
    } catch {
      continue;
    }
    found = true;
    out += value.slice(at, match.index) + `rgba(${[colour.r, colour.g, colour.b, colour.a].map((channel) => channel.toFixed(6)).join(", ")})`;
    at = end + 1;
  }
  return found ? out + value.slice(at) : null;
}

const LOGO_INKS = ["--neuwo-color-logo-neu", "--neuwo-color-logo-wo"];

const LIGHT_VALUES = {
  "--neuwo-color-body-bg": "oklch(98.1% 0.006 266.826)",
  "--neuwo-color-surface-solid": "oklch(100% 0 0)",
  "--neuwo-color-header-solid-bg": "oklch(98.1% 0.006 266.826 / 0.95)",
  "--neuwo-color-text": "oklch(34% 0.0198 252.894)",
  "--neuwo-color-text-muted": "oklch(47% 0.0351 256.788)",
  "--neuwo-color-heading": "oklch(25.2% 0.0069 247.896)",
  "--neuwo-glass-bg": "oklch(100% 0 0 / 0.6)",
  "--neuwo-glass-bg-light": "oklch(100% 0 0 / 0.4)",
  "--neuwo-glass-border": "oklch(47% 0.0351 256.788 / 0.12)",
  "--neuwo-glass-border-hover": "oklch(47% 0.0351 256.788 / 0.22)",
  "--neuwo-color-grid-line": "oklch(47% 0.0351 256.788 / 0.08)",
  "--neuwo-color-grid-line-light": "oklch(47% 0.0351 256.788 / 0.06)",
  "--neuwo-color-shimmer": "oklch(100% 0 none / 0.8)",
  "--neuwo-color-overlay": "oklch(25.2% 0.0069 247.896)",
  "--neuwo-color-code-bg": "oklch(95% 0.022 262.51)",
  "--neuwo-color-accent-mute": "oklch(88.7% 0.0368 260.031)",
};

describe("theme tokens", () => {
  it("keeps every token's dark value, each colour to six decimals of each channel, through var() and light-dark()", () => {
    let colours = 0;
    for (const [name, value] of before) {
      const was = exact(value, before);
      if (was === null) {
        expect(now.get(name), name).toBe(value);
        continue;
      }
      colours++;
      expect(exact(now.get(name) ?? "", now), name).toBe(was);
    }
    expect(colours).toBeGreaterThanOrEqual(80);
  });

  it("writes each themed light value as the table gives it", () => {
    for (const [name, value] of Object.entries(LIGHT_VALUES)) expect(arms(name)[0], name).toBe(value);
  });

  it("draws the light heading at the contrast of #222222 on the light page", () => {
    const page = light("--neuwo-color-body-bg");
    const grey = { r: 0x22 / 255, g: 0x22 / 255, b: 0x22 / 255, a: 1 };
    expect(Math.abs(contrast(light("--neuwo-color-heading"), page) - contrast(grey, page))).toBeLessThanOrEqual(0.05);
  });

  it("gives text and muted text their dark contrast relative to the heading, at the lightest tenth that reaches it", () => {
    const share = (/** @type {(name: string) => import("../scripts/colour-fallback.js").Rgba} */ pick, /** @type {string} */ name) =>
      contrast(pick(name), pick("--neuwo-color-body-bg")) / contrast(pick("--neuwo-color-heading"), pick("--neuwo-color-body-bg"));
    for (const name of ["--neuwo-color-text", "--neuwo-color-text-muted"]) {
      expect(share(light, name), name).toBeGreaterThanOrEqual(share(dark, name));
      const [l, rest] = /** @type {[string, string]} */ (arms(name)[0].replace("oklch(", "").split("% "));
      const lighter = resolve(`oklch(${(Number(l) + 0.1).toFixed(1)}% ${rest}`, now, "light");
      const page = light("--neuwo-color-body-bg");
      expect(contrast(lighter, page) / contrast(light("--neuwo-color-heading"), page), name).toBeLessThan(share(dark, name));
    }
  });

  it("keeps each themed colour's hue", () => {
    let checked = 0;
    for (const [name, value] of now) {
      if (!value.startsWith("light-dark(") || LOGO_INKS.includes(name) || name === "--neuwo-color-blue-ink-hover") continue;
      const [a, b] = arms(name).map((arm) => parts(/^var\((--neuwo-[\w-]+)\)$/.exec(arm) ? (now.get(arm.slice(4, -1)) ?? arm) : arm));
      if (!a || !b || a.c === 0 || b.c === 0) continue;
      checked++;
      expect(a.h, name).toBeCloseTo(b.h, 3);
      expect(a.c, name).toBeLessThanOrEqual(b.c);
    }
    expect(checked).toBeGreaterThan(0);
  });

  it("keeps raised surfaces above the page, the accent mute at its dark contrast and the code chip just below the light page, nearer it than in dark", () => {
    for (const scheme of ["light", "dark"]) {
      const pick = (/** @type {string} */ name) => resolve(now.get(name) ?? "", now, /** @type {"light" | "dark"} */ (scheme));
      const page = pick("--neuwo-color-body-bg");
      expect(contrast(pick("--neuwo-color-surface-solid"), { r: 0, g: 0, b: 0, a: 1 }) > contrast(page, { r: 0, g: 0, b: 0, a: 1 }), scheme).toBe(true);
    }
    const page = light("--neuwo-color-body-bg");
    const darkPage = dark("--neuwo-color-body-bg");
    const black = { r: 0, g: 0, b: 0, a: 1 };
    expect(Math.abs(contrast(light("--neuwo-color-accent-mute"), page) - contrast(dark("--neuwo-color-accent-mute"), darkPage))).toBeLessThanOrEqual(0.01);
    for (const name of ["--neuwo-color-code-bg", "--neuwo-color-accent-mute"]) expect(contrast(light(name), black), name).toBeLessThan(contrast(page, black));
    expect(contrast(light("--neuwo-color-code-bg"), page)).toBeLessThan(contrast(dark("--neuwo-color-code-bg"), darkPage));
  });

  it("keeps translucent layers at their alpha", () => {
    const names = ["--neuwo-glass-bg", "--neuwo-glass-bg-light", "--neuwo-glass-border", "--neuwo-glass-border-hover", "--neuwo-color-grid-line", "--neuwo-color-grid-line-light"];
    for (const name of names) {
      const [a, b] = arms(name).map(parts);
      expect(a?.a, name).toBeDefined();
      expect(a?.a, name).toBe(b?.a);
    }
  });

  it("draws light shadows in the page's hue at a third of the dark alpha", () => {
    for (const size of ["sm", "md", "lg", "xl"]) {
      const name = `--neuwo-shadow-${size}`;
      const darkAlpha = Number(/oklch\(0% 0 none \/ ([\d.]+)\)/.exec(before.get(name) ?? "")?.[1]);
      const lightAlpha = Math.round((darkAlpha / 3) * 1000) / 1000;
      const geometry = (before.get(name) ?? "").replace(/ oklch\(.*$/, "");
      expect(now.get(name), name).toBe(`${geometry} light-dark(oklch(25% 0.03 266.826 / ${lightAlpha}), oklch(0% 0 none / ${darkAlpha}))`);
    }
  });

  it("makes the overlay of the heading ink in light", () => {
    expect(arms("--neuwo-color-overlay")[0]).toBe(arms("--neuwo-color-heading")[0]);
    expect(arms("--neuwo-color-overlay")[1]).toBe("var(--neuwo-color-white)");
  });

  it("draws the shimmer white in both themes, stronger in light, where white shows over a pale tint only near opaque", () => {
    const [onLight, onDark] = arms("--neuwo-color-shimmer").map(parts);
    expect(onDark).toEqual({ l: 100, c: 0, h: 0, a: 0.25 });
    expect(onLight).toEqual({ l: 100, c: 0, h: 0, a: 0.8 });
  });

  it("sets on-brand to white without theming it", () => {
    expect(now.get("--neuwo-color-on-brand")).toBe("var(--neuwo-color-white)");
  });

  it("switches with zero specificity, the attribute after it, light and auto behind light-dark()", () => {
    const squashed = tokensCss.replace(/\s+/g, " ");
    const order = [
      ":where(:root) { color-scheme: dark; }",
      '[data-neuwo-theme="dark"] { color-scheme: dark; }',
      "@supports (color: light-dark(red, red)) { " + '[data-neuwo-theme="light"] { color-scheme: light; } ' + '[data-neuwo-theme="auto"] { color-scheme: light dark; } }',
    ].map((rule) => squashed.indexOf(rule));
    expect(order.every((at) => at > -1), String(order)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  it("declares color-scheme only in the switch and forced-colors blocks, and never prefers-color-scheme", () => {
    const sheets = readdirSync(join(root, "src"), { recursive: true, encoding: "utf8" }).filter((file) => file.endsWith(".css") && /^(components|foundation)/.test(file));
    expect(sheets.length).toBeGreaterThan(10);
    for (const sheet of sheets) {
      const css = readFileSync(join(root, "src", sheet), "utf8");
      const outside = css.replace(/@media \(forced-colors: active\) \{(?:[^{}]|\{[^{}]*\})*\}/g, "");
      expect(css, sheet).not.toContain("prefers-color-scheme");
      const count = outside.match(/color-scheme/g)?.length ?? 0;
      expect(count, sheet).toBe(sheet.endsWith("foundation/tokens.css") ? 4 : 0);
    }
  });

  it("gives every token holding light-dark() a line in both fallback blocks, neither holding light-dark()", () => {
    const block = tokensCss.slice(tokensCss.indexOf(MARKER)).replace(WITHOUT_LIGHT_DARK, "");
    const themed = [...now].filter(([, value]) => value.includes("light-dark(")).map(([name]) => name);
    expect(themed.length).toBeGreaterThan(15);
    for (const name of themed) expect(block.match(new RegExp(`^ {4}${name}:`, "gm")), name).toHaveLength(2);
    expect(block.slice(block.indexOf("  :root {"))).not.toContain("light-dark(");
  });

  it("draws the logo in the bg-light inks in light and the bg-dark inks in dark", () => {
    const blue = hex(resolve("var(--neuwo-color-blue)", now));
    expect(blue).toBe("#0aa5c3");
    expect(hex(light("--neuwo-color-logo-neu"))).toBe(blue);
    expect(hex(light("--neuwo-color-logo-wo"))).toBe("#1e1e0a");
    expect(hex(dark("--neuwo-color-logo-neu"))).toBe("#ffffff");
    expect(hex(dark("--neuwo-color-logo-wo"))).toBe(blue);
  });

  it("draws the logo's blue from --neuwo-color-blue, and its white and near-black, which no palette colour matches, as the files' own", () => {
    expect(now.get("--neuwo-color-logo-neu")).toBe("light-dark(var(--neuwo-color-blue), oklch(100% 0 0))");
    expect(now.get("--neuwo-color-logo-wo")).toBe("light-dark(oklch(22.93% 0.034 108.8), var(--neuwo-color-blue))");
    expect(hex(resolve("var(--neuwo-color-white)", now))).not.toBe("#ffffff");
  });

});
