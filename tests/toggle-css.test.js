import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { flatRules } from "./fixtures/css-rules.js";
import { compare, splitTopLevel, weight } from "./fixtures/specificity.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const read = (path) => readFileSync(join(__dirname, path), "utf8");
const css = read("../src/components/selection/toggle/toggle.css");
const reset = read("../src/components/reset.css");

/** @param {string} source */
const rulesIn = (source) =>
  Array.from(source.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{([^{}]*)\}/g), ([, selectors, body]) => ({
    selectors: splitTopLevel(selectors.trim()),
    declarations: new Map(
      body
        .split(";")
        .map((declaration) => declaration.split(":").map((part) => part.trim()))
        .filter(([property]) => property)
        .map(([property, ...value]) => [property, value.join(":")]),
    ),
  }));

/**
 * The value the reset then the recipe give the element: the heaviest matching selector, the later one on a tie.
 * @param {Element} el
 * @param {string} property
 */
function winner(el, property) {
  let best = null;
  for (const rule of [...flatRules(reset), ...rulesIn(css)]) {
    if (!rule.declarations.has(property)) continue;
    for (const selector of rule.selectors) {
      if (/::?(before|after)$/.test(selector) || !el.matches(selector)) continue;
      if (!best || compare(weight(selector), best.weight) >= 0) best = { weight: weight(selector), value: rule.declarations.get(property) };
    }
  }
  return best?.value;
}

describe("toggle.css recipe", () => {
  it("builds the track and thumb from tokens and fills the checked track solid blue", () => {
    expect(css).toContain(".neuwo-form-toggle__track");
    expect(css).toContain(".neuwo-form-toggle__track::after");
    expect(css).toContain("var(--neuwo-glass-bg-light)");
    expect(css).toContain("var(--neuwo-color-heading)");
    expect(css).toContain(".neuwo-form-toggle__input:checked + .neuwo-form-toggle__track");
    expect(css).toContain("var(--neuwo-color-blue)");
  });

  it("rings an unchecked switch when the pulse axis is on", () => {
    // Only while off, so switching it on ends the animation through the selector rather than script.
    expect(css).toMatch(/\.neuwo-form-toggle--pulse \.neuwo-form-toggle__input:not\(:checked\) \+ \.neuwo-form-toggle__track::before/);
    expect(css).toContain("animation: neuwo-toggle-pulse 3s ease-in-out infinite");
    expect(css).toContain("@keyframes neuwo-toggle-pulse");
    expect(css).not.toMatch(/@keyframes toggle-pulse/);
    // In the brand accent, since the track's own muted colour barely registers against the glass.
    expect(css).toMatch(/@keyframes neuwo-toggle-pulse[\s\S]*var\(--neuwo-color-blue\)/);
    expect(css).toContain("var(--neuwo-toggle-pulse-spread, 12px)");
    expect(css).toContain("var(--neuwo-toggle-pulse-alpha, 40%)");
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\)[\s\S]*\.neuwo-form-toggle--pulse[\s\S]*animation: none/);
  });

  it("moves the thumb by transform alone, from a physical anchor that a right-to-left context mirrors", () => {
    const body = (selector) => css.match(new RegExp(`(?<![\\w,]\\s*)${selector.replace(/[.[\]()+:-]/g, "\\$&")}\\s*\\{([^}]*)\\}`))?.[1] ?? "";
    const thumb = body(".neuwo-form-toggle__track::after");
    expect(thumb).toMatch(/\bleft: calc\(0\.25rem - 1px\);/);
    expect(thumb).toMatch(/\binset-block-start: calc\(0\.25rem - 1px\);/);
    expect(css).not.toMatch(/translateY|top: 50%/);
    expect(thumb).toMatch(/transition: transform var\(--neuwo-transition-fast\);/);
    expect(body(".neuwo-form-toggle__input:checked + .neuwo-form-toggle__track::after")).toMatch(/^\s*background: var\(--neuwo-color-on-brand\);\s*transform: translateX\(1\.625rem\);\s*$/);
    expect(body(".neuwo-form-toggle__track:dir(rtl)::after")).toMatch(/^\s*left: auto;\s*right: calc\(0\.25rem - 1px\);\s*$/);
    expect(body(".neuwo-form-toggle__input:checked + .neuwo-form-toggle__track:dir(rtl)::after")).toMatch(/^\s*transform: translateX\(-1\.625rem\);\s*$/);
    for (const [, transition] of css.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/transition:\s*([^;]+);/g)) {
      expect(transition, transition).not.toMatch(/\b(left|right|inset[\w-]*|top|width|margin[\w-]*)\b/);
    }
  });

  it("stands the thumb as far from the track's ends, off and on, as from its top and bottom, placed by layout so a browser rounds it with the border", () => {
    const body = (/** @type {string} */ selector) => css.match(new RegExp(`(?<![\\w,]\\s*)${selector.replace(/[.[\]()+:-]/g, "\\$&")}\\s*\\{([^}]*)\\}`))?.[1] ?? "";
    const px = (/** @type {string} */ name, /** @type {string} */ text) => {
      const value = new RegExp(`${name}: ([^;]+);`).exec(text)?.[1] ?? "";
      const rem = /^([\d.]+)rem$/.exec(value);
      if (rem) return Number(rem[1]) * 16;
      const less = /^calc\(([\d.]+)rem - (\d+)px\)$/.exec(value);
      if (less) return Number(less[1]) * 16 - Number(less[2]);
      throw new Error(`${name}: ${value}`);
    };
    const track = body(".neuwo-form-toggle__track");
    const thumb = body(".neuwo-form-toggle__track::after");
    expect(track).toContain("border: 1px solid var(--neuwo-glass-border);");
    const inner = { width: px("width", track) - 2, height: px("height", track) - 2 };
    const size = px("width", thumb);
    const travel = Number(/translateX\(([\d.]+)rem\)/.exec(body(".neuwo-form-toggle__input:checked + .neuwo-form-toggle__track::after"))?.[1]) * 16;
    const edge = (inner.height - size) / 2;
    expect(px("inset-block-start", thumb)).toBe(edge);
    expect(px("left", thumb)).toBe(edge);
    expect(inner.width - (px("left", thumb) + travel) - size).toBe(edge);
  });

  it("draws the thumb in CanvasText under forced colours, checked included, where the forced Canvas background would hide it", () => {
    const forced = css.match(/@media \(forced-colors: active\) \{([\s\S]*?\})\s*\}/)?.[1] ?? "";
    expect(forced).toMatch(/^\s*\.neuwo-form-toggle__track::after,\s*\.neuwo-form-toggle__input:checked \+ \.neuwo-form-toggle__track::after\s*\{\s*background: CanvasText;\s*\}$/);
  });

  it("lets the forced-colours thumb rule outweigh or follow every other thumb background", () => {
    const start = css.indexOf("@media (forced-colors: active)");
    const forcedSelectors = splitTopLevel(css.slice(start).match(/\{\s*([^{]*?)\s*\{/)[1]);
    const outside = flatRules(css.slice(0, start)).filter((rule) => rule.declarations.has("background") && rule.selectors.some((selector) => selector.endsWith("::after")));
    expect(outside.length).toBeGreaterThan(0);
    for (const rule of outside) {
      for (const selector of rule.selectors.filter((candidate) => candidate.endsWith("::after"))) {
        expect(forcedSelectors.some((forcedSelector) => compare(weight(forcedSelector), weight(selector)) >= 0), selector).toBe(true);
      }
    }
  });

  it("uses tokens for focus/disabled/error and guards reduced motion", () => {
    expect(css).toContain("var(--neuwo-shadow-focus)");
    expect(css).toContain("var(--neuwo-opacity-disabled)");
    expect(css).toContain(".neuwo-form-toggle--error > .neuwo-form-toggle__track");
    expect(css).toContain("var(--neuwo-shadow-danger)");
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\)[\s\S]*\.neuwo-form-toggle__track,\s*\.neuwo-form-toggle__track::after\s*\{\s*transition: none;/);
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });

  it("lays the element out as an inline box unless it is hidden", () => {
    expect(css).toMatch(/neuwo-toggle:not\(\[hidden\]\)\s*\{\s*display: inline-flex;\s*\}/);
  });

  it("keeps the native switch visually hidden over the components reset", () => {
    document.body.innerHTML =
      `<neuwo-toggle><div class="neuwo-choice"><label class="neuwo-form-toggle">` +
      `<input class="neuwo-form-toggle__input" type="checkbox" role="switch"><span class="neuwo-form-toggle__track"></span>` +
      `</label></div></neuwo-toggle>`;
    const input = document.querySelector("input");
    expect(winner(input, "position")).toBe("absolute");
    expect(winner(input, "width")).toBe("1px");
    expect(winner(input, "height")).toBe("1px");
    expect(winner(input, "margin")).toBe("-1px");
    expect(winner(input, "white-space")).toBe("nowrap");
    expect(winner(input, "clip")).toBe("rect(0, 0, 0, 0)");
    document.body.innerHTML = "";
  });

  it("is in the reset's tag and block lists", () => {
    expect(reset).toContain("neuwo-toggle)");
    expect(reset).toContain('.neuwo-form-toggle, [class*="neuwo-form-toggle__"], [class*="neuwo-form-toggle--"]');
  });
});
