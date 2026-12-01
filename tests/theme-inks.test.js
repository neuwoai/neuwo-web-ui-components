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
 */
function derive(name, c0, h, backgrounds) {
  for (let tenths = 800; tenths > 0; tenths--) {
    const l = tenths / 10;
    const c = chromaAt(l, c0, h);
    const ink = rgba(l, c, h);
    if (backgrounds(ink).every((ground) => contrast(ink, ground) >= 4.5)) return { l, c, h };
  }
  throw new Error(`no ink for ${name}`);
}

const blue = brand("blue");
const green = brand("green");
const red = brand("red");

const BACKGROUNDS = {
  blue: (/** @type {ReturnType<typeof rgba>} */ ink) => [page, surface, code, over(ink, 0.08, page), over(blue, 0.08, page), over(blue, 0.08, surface), over(blue, 0.1, surface), over(blue, 0.15, surface), over(blue, 0.1, page), over(blue, 0.2, page), over(blue, 0.2, surface)],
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
  it("derives each brand ink from the dark brand by the worst background", () => {
    const cases = [
      ["blue", 0.1177, 217.1],
      ["green", 0.1766, 131.692],
      ["red", 0.2089, 25.21],
    ];
    for (const [name, c0, h] of cases) {
      const expected = derive(String(name), Number(c0), Number(h), BACKGROUNDS[/** @type {"blue" | "green" | "red"} */ (name)]);
      expect(oklch(arms(`--neuwo-color-${name}-ink`)[0]), String(name)).toEqual(expected);
    }
  });

  it("keeps the brand colour itself as each ink's dark value", () => {
    expect(arms("--neuwo-color-blue-ink")[1]).toBe("var(--neuwo-color-blue)");
    expect(arms("--neuwo-color-green-ink")[1]).toBe("var(--neuwo-color-green)");
    expect(arms("--neuwo-color-red-ink")[1]).toBe("var(--neuwo-color-red)");
    expect(arms("--neuwo-color-blue-ink-hover")[1]).toBe("var(--neuwo-color-blue-dark)");
  });

  it("darkens the hover ink by the brand blue's hover step", () => {
    const l = Math.round((oklch(arms("--neuwo-color-blue-ink")[0]).l - (66.623 - 58.216)) * 10) / 10;
    expect(oklch(arms("--neuwo-color-blue-ink-hover")[0])).toEqual({ l, c: chromaAt(l, 0.1005, 212.646), h: 212.646 });
    expect(l).toBe(41.5);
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

  it("draws the accent text gradient as the accent gradient in dark and in the blue and green inks in light", () => {
    const fill = tokens.get("--neuwo-gradient-accent") ?? "";
    const stops = [...fill.matchAll(/color-mix\(in srgb, var\(--neuwo-color-(blue|green)\) 90%, var\(--neuwo-color-accent-mute\)\)/g)];
    expect(stops).toHaveLength(2);
    let expected = fill;
    for (const [stop, hue] of stops) expected = expected.replace(stop, `light-dark(var(--neuwo-color-${hue}-ink), ${stop})`);
    expect(tokens.get("--neuwo-gradient-accent-text")).toBe(expected);
    expect(inHex(tokens.get("--neuwo-gradient-accent-text") ?? "", tokens)).toBe(inHex(fill, tokens));
  });

  it("reads each stop of the accent text gradient at 4.5 : 1 on the light page and the white surface", () => {
    const text = tokens.get("--neuwo-gradient-accent-text") ?? "";
    const stops = [...text.matchAll(/light-dark\(var\(--neuwo-color-(?:blue|green)-ink\), color-mix\([^()]*\([^()]*\)[^()]*\([^()]*\)\)\)/g)].map(([stop]) => stop);
    expect(stops).toHaveLength(2);
    for (const stop of stops) {
      const colour = resolve(stop, tokens, "light");
      expect(contrast(colour, page), stop).toBeGreaterThanOrEqual(4.5);
      expect(contrast(colour, surface), stop).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("reads the warning callout's light step at 4.5 : 1 on its 8% tint over the light page", () => {
    const step = resolve(tokens.get("--neuwo-color-warning-500") ?? "", tokens, "light");
    expect(contrast(step, over(step, 0.08, page))).toBeGreaterThanOrEqual(4.5);
  });
});
