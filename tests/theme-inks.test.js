import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { inHex, oklchToSrgb, resolve, tokensOf } from "../scripts/colour-fallback.js";
import { contrast, over } from "./fixtures/contrast.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const tokens = tokensOf(readFileSync(join(root, "src/foundation/tokens.css"), "utf8"));

const page = resolve(tokens.get("--neuwo-color-body-bg") ?? "", tokens, "light");
const surface = resolve(tokens.get("--neuwo-color-surface-solid") ?? "", tokens, "light");
const code = resolve(tokens.get("--neuwo-color-code-bg") ?? "", tokens, "light");
const brand = (/** @type {string} */ name) => resolve(`var(--neuwo-color-${name})`, tokens, "dark");

/** @param {number[]} rgb */
const inGamut = (rgb) => rgb.every((channel) => channel >= -1e-6 && channel <= 1 + 1e-6);

/** @param {number} l percent @param {number} c @param {number} h */
const rgba = (l, c, h) => {
  const [r, g, b] = oklchToSrgb(l / 100, c, h);
  return { r, g, b, a: 1 };
};

/**
 * @param {number} l percent
 * @param {number} c0 the dark chroma
 * @param {number} h
 */
function chromaAt(l, c0, h) {
  if (inGamut(oklchToSrgb(l / 100, c0, h))) return c0;
  let low = 0;
  let high = c0;
  for (let i = 0; i < 40; i++) {
    const mid = (low + high) / 2;
    if (inGamut(oklchToSrgb(l / 100, mid, h))) low = mid;
    else high = mid;
  }
  return Math.floor(low * 1000) / 1000;
}

/**
 * @param {string} name
 * @param {number} c0
 * @param {number} h
 * @param {(ink: ReturnType<typeof rgba>) => ReturnType<typeof rgba>[]} backgrounds
 * @param {number} [ratio] 4.5 : 1 for text, 3 : 1 for large text
 */
function derive(name, c0, h, backgrounds, ratio = 4.5) {
  for (let tenths = 800; tenths > 0; tenths--) {
    const l = tenths / 10;
    const c = chromaAt(l, c0, h);
    const ink = rgba(l, c, h);
    if (backgrounds(ink).every((ground) => contrast(ink, ground) >= ratio)) return { l, c, h };
  }
  throw new Error(`no ink for ${name}`);
}

const blue = brand("blue");
const green = brand("green");
const red = brand("red");

/** Each scale's steps, lightest first. */
const STEPS = ["900", "800", "700", "550", "500", "400"];

const BACKGROUNDS = {
  blue: (/** @type {ReturnType<typeof rgba>} */ ink) => [page, surface, code, over(ink, 0.08, page), over(blue, 0.08, page), over(blue, 0.08, surface), over(blue, 0.1, surface), over(blue, 0.15, surface), over(blue, 0.1, page), over(blue, 0.15, page)],
  green: (/** @type {ReturnType<typeof rgba>} */ ink) => [page, surface, code, over(ink, 0.08, page), over(green, 0.08, page), over(green, 0.08, surface), over(green, 0.1, surface), over(green, 0.2, page), over(green, 0.2, surface)],
  red: (/** @type {ReturnType<typeof rgba>} */ ink) => [page, surface, over(ink, 0.08, page), over(red, 0.12, surface), over(red, 0.12, page)],
};

/** @param {string} name */
function arms(name) {
  const inner = /^light-dark\(([\s\S]*)\)$/.exec(tokens.get(name) ?? "")?.[1];
  if (inner === undefined) throw new Error(`${name} is not themed`);
  let depth = 0;
  for (let i = 0; i < inner.length; i++) {
    if (inner[i] === "(") depth++;
    else if (inner[i] === ")") depth--;
    else if (inner[i] === "," && depth === 0) return [inner.slice(0, i).trim(), inner.slice(i + 1).trim()];
  }
  throw new Error(`no two arms in ${name}`);
}

/** @param {string} text */
function oklch(text) {
  const match = /^oklch\(([\d.]+)% ([\d.]+) ([\d.]+)\)$/.exec(text);
  if (!match) throw new Error(`not an oklch colour: ${text}`);
  return { l: Number(match[1]), c: Number(match[2]), h: Number(match[3]) };
}

describe("brand inks", () => {
  it("takes each brand ink's light value from its status scale: the lightest step that reads at 4.5 : 1 on every background it is drawn on", () => {
    /** @type {["blue" | "green" | "red", string][]} */
    const cases = [
      ["blue", "info"],
      ["green", "success"],
      ["red", "error"],
    ];
    for (const [name, scale] of cases) {
      const lightest = STEPS.map((step) => `--neuwo-color-${scale}-${step}`).find((step) => {
        const colour = resolve(`var(${step})`, tokens, "light");
        return BACKGROUNDS[name](colour).every((ground) => contrast(colour, ground) >= 4.5);
      });
      expect(arms(`--neuwo-color-${name}-ink`)[0], name).toBe(`var(${lightest})`);
    }
  });

  it("keeps the brand colour itself as each ink's dark value", () => {
    expect(arms("--neuwo-color-blue-ink")[1]).toBe("var(--neuwo-color-blue)");
    expect(arms("--neuwo-color-green-ink")[1]).toBe("var(--neuwo-color-green)");
    expect(arms("--neuwo-color-red-ink")[1]).toBe("var(--neuwo-color-red)");
    expect(arms("--neuwo-color-blue-ink-hover")[1]).toBe("var(--neuwo-color-blue-dark)");
  });

  it("darkens the hover ink to the next step down its status scale, at the brand blue's hue as the scale is", () => {
    expect(arms("--neuwo-color-blue-ink")[0]).toBe("var(--neuwo-color-info-500)");
    expect(arms("--neuwo-color-blue-ink-hover")[0]).toBe("var(--neuwo-color-info-400)");
  });

  it("reads the hover ink at 4.5 : 1 on every background the blue ink is drawn on", () => {
    const hover = resolve("var(--neuwo-color-blue-ink-hover)", tokens, "light");
    for (const ground of BACKGROUNDS.blue(hover)) expect(contrast(hover, ground)).toBeGreaterThanOrEqual(4.5);
  });

  it("reads each link ink at 4.5 : 1 on the light inline code chip, which a link around inline code draws it on", () => {
    for (const name of ["--neuwo-color-blue-ink", "--neuwo-color-blue-ink-hover", "--neuwo-color-green-ink"]) {
      expect(contrast(resolve(`var(${name})`, tokens, "light"), code), name).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("draws the focus ring in the blue ink", () => {
    const ring = tokens.get("--neuwo-shadow-focus-ring") ?? "";
    expect(ring.match(/--neuwo-color-blue-ink\)/g)).toHaveLength(2);
    expect(ring).not.toMatch(/--neuwo-color-blue\)/);
  });

  it("draws the accent text gradient as the accent gradient in dark and in large-text inks in light", () => {
    const fill = tokens.get("--neuwo-gradient-accent") ?? "";
    const stops = [...fill.matchAll(/color-mix\(in srgb, var\(--neuwo-color-(blue|green)\) 90%, var\(--neuwo-color-accent-mute\)\)/g)];
    expect(stops).toHaveLength(2);
    const hues = { blue: [0.1177, 217.1], green: [0.1766, 131.692] };
    let expected = fill;
    for (const [stop, hue] of stops) {
      const [c0, h] = hues[/** @type {"blue" | "green"} */ (hue)];
      const { l, c } = derive(`${hue} large text`, c0, h, () => [page, surface], 3);
      expected = expected.replace(stop, `light-dark(oklch(${l}% ${c} ${h}), ${stop})`);
    }
    expect(tokens.get("--neuwo-gradient-accent-text")).toBe(expected);
    expect(inHex(tokens.get("--neuwo-gradient-accent-text") ?? "", tokens)).toBe(inHex(fill, tokens));
  });

  it("sets the CTA's accent words, which the gradient draws, at large-text size and bold", () => {
    const cta = readFileSync(join(root, "src/components/cta/cta.css"), "utf8");
    const headline = /\.neuwo-cta__headline \{([^}]*)\}/.exec(cta)?.[1] ?? "";
    expect(headline).toContain("font-weight: var(--neuwo-font-weight-bold);");
    expect(headline).toContain("font-size: var(--neuwo-font-size-2xl);");
    expect(tokens.get("--neuwo-font-size-2xl")).toBe("1.5rem");
    expect(cta).toMatch(/\.neuwo-cta__headline \[data-accent\] \{\s*background: var\(--neuwo-gradient-accent-text\);/);
  });

  it("reads the warning callout's light step at 4.5 : 1 on its 8% tint over the light page", () => {
    const step = resolve(tokens.get("--neuwo-color-warning-500") ?? "", tokens, "light");
    expect(contrast(step, over(step, 0.08, page))).toBeGreaterThanOrEqual(4.5);
  });
});
