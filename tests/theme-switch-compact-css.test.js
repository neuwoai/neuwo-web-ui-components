// @vitest-environment jsdom
// happy-dom never matches :defined, which the recipe keys the selection on once the element runs.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { flatRules } from "./fixtures/css-rules.js";
import { expand } from "../src/server/index.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const css = readFileSync(join(root, "src/components/theme-switch/theme-switch.css"), "utf8");
const rules = flatRules(css);
const selectorsSetting = (/** @type {string} */ property, /** @type {string} */ value) => rules.filter((rule) => rule.declarations.get(property) === value).flatMap((rule) => rule.selectors);
const SHOWN = selectorsSetting("--neuwo-theme-switch-shown", "1");
const POINTER = selectorsSetting("pointer-events", "auto");
const THEMES = ["dark", "light", "auto"];

/**
 * The segment whose icon shows and the one the pointer reaches, in a compact switch as the page's theme and the checked
 * radio leave them.
 * @param {string} attrs
 * @param {string | null} theme
 * @param {string | null} checked
 */
function read(attrs, theme, checked) {
  if (theme === null) document.documentElement.removeAttribute("data-neuwo-theme");
  else document.documentElement.setAttribute("data-neuwo-theme", theme);
  document.body.innerHTML = expand(`<neuwo-theme-switch ${attrs}></neuwo-theme-switch>`, { prefix: "t" });
  for (const input of document.querySelectorAll(".neuwo-theme-switch__input")) /** @type {HTMLInputElement} */ (input).checked = input.getAttribute("value") === checked;
  const on = (/** @type {string[]} */ selectors) => THEMES.filter((theme) => {
    const option = document.querySelector(`.neuwo-theme-switch__option--${theme}`);
    return option !== null && selectors.some((selector) => option.matches(selector));
  });
  return { shown: on(SHOWN), pointer: on(POINTER) };
}

const CASES = /** @type {[string, string | null, string | null, string][]} */ ([
  ["compact", null, null, "dark"],
  ["compact", "light", null, "light"],
  ["compact", "auto", null, "auto"],
  ["compact", "sepia", null, "dark"],
  ["compact no-auto", null, null, "dark"],
  ["compact no-auto", "light", null, "light"],
  ["compact no-auto", "auto", null, "dark"],
]);

const DEFINED = /** @type {[string, string | null, string | null, string][]} */ ([
  ["compact", "light", "dark", "dark"],
  ["compact", "dark", "light", "light"],
  ["compact", "dark", "auto", "auto"],
  ["compact no-auto", "light", "dark", "dark"],
  ["compact no-auto", "dark", "light", "light"],
  ["compact no-auto", "auto", null, "dark"],
]);

describe("the compact theme switch's recipe", () => {
  it("shows one icon, which alone takes the pointer, so its title names the page's theme, keyed on <html> before the element runs", () => {
    for (const [attrs, theme, checked, shown] of CASES) {
      expect(read(attrs, theme, checked), `${attrs} on ${theme}`).toEqual({ shown: [shown], pointer: [shown] });
    }
  });

  it("keys both on the checked radio once the element runs, whatever <html> says", () => {
    customElements.define("neuwo-theme-switch", class extends HTMLElement {});
    for (const [attrs, theme, checked, shown] of DEFINED) {
      expect(read(attrs, theme, checked), `${attrs} with ${checked} checked`).toEqual({ shown: [shown], pointer: [shown] });
    }
  });

  it("leaves the pill alone: without compact no segment is set to show or to take the pointer", () => {
    expect(read("", null, null)).toEqual({ shown: [], pointer: [] });
  });

  it("stacks the segments in one cell, the pointer off them all but the shown one, and hides each icon one along, towards the inline end", () => {
    const outside = flatRules(css.replace(/@media[^{]*\{(?:[^{}]|\{[^{}]*\})*\}/g, ""));
    const of = (/** @type {string} */ selector) => Object.fromEntries(outside.filter((rule) => rule.selectors.includes(selector)).flatMap((rule) => [...rule.declarations]));
    expect(of(".neuwo-theme-switch--compact > .neuwo-theme-switch__option")).toMatchObject({ "grid-area": "1 / 1", overflow: "hidden", "pointer-events": "none" });
    const icon = of(".neuwo-theme-switch--compact .neuwo-theme-switch__icon");
    expect(icon).toMatchObject({
      background: "var(--neuwo-color-text-muted)",
      opacity: "var(--neuwo-theme-switch-shown, 0)",
      "--neuwo-theme-switch-side": "1",
      translate: "calc((1 - var(--neuwo-theme-switch-shown, 0)) * 200% * var(--neuwo-theme-switch-side))",
      transform: "translateX(calc((var(--neuwo-theme-switch-shown, 0) - 1) * 100% * var(--neuwo-theme-switch-side)))",
    });
    expect(of(".neuwo-theme-switch--compact .neuwo-theme-switch__icon:dir(rtl)")).toEqual({ "--neuwo-theme-switch-side": "-1" });
    expect(icon.transition).toBe("opacity var(--neuwo-transition-slow), transform var(--neuwo-transition-slow), translate var(--neuwo-theme-switch-drop, 0s var(--neuwo-transition-slow))");
    expect(rules.filter((rule) => rule.declarations.get("--neuwo-theme-switch-shown") === "1").every((rule) => rule.declarations.get("--neuwo-theme-switch-drop") === "var(--neuwo-transition-slow)")).toBe(true);
    expect(of(".neuwo-theme-switch--compact:hover .neuwo-theme-switch__icon")).toEqual({ background: "var(--neuwo-color-heading)" });
  });

  it("swaps at once under reduced motion and keeps the icon in forced colours", () => {
    const block = (/** @type {string} */ query) => {
      const at = css.indexOf(`@media ${query} {`);
      return flatRules(css.slice(css.indexOf("{", at) + 1));
    };
    const still = block("(prefers-reduced-motion: reduce)").find((rule) => rule.selectors.includes(".neuwo-theme-switch--compact .neuwo-theme-switch__icon"));
    expect(still?.declarations.get("transition")).toBe("none");
    const forced = block("(forced-colors: active)").find((rule) => rule.selectors.includes(".neuwo-theme-switch--compact .neuwo-theme-switch__icon"));
    expect(forced?.declarations.get("background")).toBe("CanvasText");
  });
});
