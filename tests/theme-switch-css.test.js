import { afterEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { LIGHT_COMPONENT_CSS } from "../scripts/light-css.js";
import { expand } from "../src/server/index.js";
import { flatRules } from "./fixtures/css-rules.js";
import { closing } from "./fixtures/specificity.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const read = (path) => readFileSync(join(__dirname, path), "utf8");
const css = read("../src/components/theme-switch/theme-switch.css");
const pill = read("../src/components/pill.css");
const reset = read("../src/components/reset.css");

const strip = (source) => source.replace(/\/\*[\s\S]*?\*\//g, "");

/** @param {string} source @param {string} query */
function inMedia(source, query) {
  const code = strip(source);
  const opener = `@media ${query} {`;
  const at = code.indexOf(opener);
  if (at < 0) return [];
  const open = at + opener.length - 1;
  return flatRules(code.slice(open + 1, closing(code, open, "{", "}")));
}

/** @param {string} source */
function outsideMedia(source) {
  let code = strip(source);
  for (let at = code.indexOf("@media"); at >= 0; at = code.indexOf("@media")) code = code.slice(0, at) + code.slice(closing(code, code.indexOf("{", at), "{", "}") + 1);
  return flatRules(code);
}

const rules = outsideMedia(css);
const reduced = inMedia(css, "(prefers-reduced-motion: reduce)");
const forced = inMedia(css, "(forced-colors: active)");
/** @param {import("./fixtures/css-rules.js").Rule[]} list @param {string} selector */
const ruleOf = (list, selector) => list.find((rule) => rule.selectors.includes(selector));
/** @param {import("./fixtures/css-rules.js").Rule | undefined} rule */
const declared = (rule) => Object.fromEntries(rule?.declarations ?? []);

const THEMES = ["dark", "light", "auto"];
const BEFORE = {
  dark: ':root:not([data-neuwo-theme="light"]):not([data-neuwo-theme="auto"]) neuwo-theme-switch:not(:defined)',
  light: ':root[data-neuwo-theme="light"] neuwo-theme-switch:not(:defined)',
  auto: ':root[data-neuwo-theme="auto"] neuwo-theme-switch:not(:defined)',
};
const DEFINED = (theme) => `neuwo-theme-switch:defined .neuwo-theme-switch__input--${theme}:checked`;
const OPTIONS = [...THEMES.map((theme) => `${BEFORE[theme]} .neuwo-theme-switch__option--${theme}`), ...THEMES.map((theme) => `${DEFINED(theme)} ~ .neuwo-theme-switch__option--${theme}`)];
const INDICATORS = (theme) => [`${BEFORE[theme]} .neuwo-theme-switch__input--${theme} ~ .neuwo-theme-switch__indicator`, `${DEFINED(theme)} ~ .neuwo-theme-switch__indicator`];
/** @param {string} selector */
const placed = (selector) => selector.endsWith(" ~ .neuwo-theme-switch__indicator");
const FOCUS = THEMES.map((theme) => `.neuwo-theme-switch__input--${theme}:focus-visible ~ .neuwo-theme-switch__option--${theme}`);
const PILL = /:is\(\.neuwo-segmented, \.neuwo-theme-switch\)\s*\{([^}]*)\}/.exec(strip(pill))?.[1] ?? "";
const GAP = "var(--neuwo-pill-gap)";

const DRAWINGS = {
  dark: "%3Cpath d='M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z'/%3E",
  light: "%3Ccircle cx='12' cy='12' r='4'/%3E%3Cpath d='M12 2.5v2M12 19.5v2M4.6 4.6l1.4 1.4M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4L6 18M18 6l1.4-1.4'/%3E",
  auto: "%3Ccircle cx='12' cy='12' r='8.5'/%3E%3Cpath d='M12 3.5a8.5 8.5 0 0 1 0 17z' fill='black'/%3E",
};
const SVG = "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E";

afterEach(() => {
  document.body.innerHTML = "";
  document.documentElement.removeAttribute("data-neuwo-theme");
});

/**
 * The served switches with the page on `theme`, before the element is defined, and the selectors that match them.
 * @param {string | null} theme
 * @param {string} [attrs]
 */
function served(theme, attrs = "") {
  if (theme !== null) document.documentElement.setAttribute("data-neuwo-theme", theme);
  document.body.innerHTML = expand(`<neuwo-theme-switch${attrs}></neuwo-theme-switch>`);
  const matching = (property, value) =>
    rules.filter((rule) => rule.declarations.get(property) === value).flatMap((rule) => rule.selectors).flatMap((selector) => Array.from(document.querySelectorAll(selector)));
  const themeOf = (el) => THEMES.find((each) => el.classList.contains(`neuwo-theme-switch__option--${each}`));
  const indicator = document.querySelector(".neuwo-theme-switch__indicator");
  const translate = rules.filter((rule) => rule.declarations.has("translate") && rule.selectors.some((selector) => indicator.matches(selector)));
  return {
    selected: matching("color", "var(--neuwo-color-on-brand)").map(themeOf),
    shown: matching("display", "block").includes(indicator),
    translate: translate.map((rule) => rule.declarations.get("translate")),
  };
}

describe("theme-switch.css recipe", () => {
  it("lays the element out as an inline box unless it is hidden", () => {
    expect(css).toMatch(/^neuwo-theme-switch:not\(\[hidden\]\) \{\s*display: inline-flex;\s*\}/m);
  });

  it("lays the pill out as one row of equal columns, the radios and the names out of it", () => {
    expect(declared(ruleOf(rules, ".neuwo-theme-switch"))).toEqual({ display: "grid", "grid-auto-flow": "column", "grid-auto-columns": "1fr" });
    const hidden = ruleOf(rules, ".neuwo-theme-switch__input");
    expect(hidden.selectors).toEqual([".neuwo-theme-switch__input", ".neuwo-theme-switch__label"]);
    expect(declared(hidden)).toEqual({ position: "absolute", "inline-size": "1px", "block-size": "1px", overflow: "hidden", "clip-path": "inset(50%)", "white-space": "nowrap" });
    expect(declared(ruleOf(rules, ".neuwo-theme-switch__option"))).toMatchObject({ "grid-row": "1", padding: "0" });
  });

  it("makes each segment a square, so the selection is a circle with equal room round its icon", () => {
    const option = declared(ruleOf(rules, ".neuwo-theme-switch__option"));
    expect(option["inline-size"]).toBe("1.75rem");
    expect(option["block-size"]).toBe(option["inline-size"]);
    expect(option).toMatchObject({ display: "flex", "align-items": "center", "justify-content": "center" });
    expect(declared(ruleOf(rules, ".neuwo-theme-switch__icon"))).toMatchObject({ "inline-size": "1rem", "block-size": "1rem" });
    expect(declared(ruleOf(rules, ".neuwo-theme-switch__indicator"))).toMatchObject({ "border-radius": "var(--neuwo-radius-full)" });
  });

  it("joins the pill sheet's container, option and reduced-motion lists", () => {
    expect(pill).toMatch(/:is\(\.neuwo-segmented, \.neuwo-theme-switch\)\s*\{[^}]*position: relative;/);
    expect(pill).toMatch(/:is\(\.neuwo-segmented__option, \.neuwo-theme-switch__option\)\s*\{[^}]*color: var\(--neuwo-color-text-muted\);/);
    expect(inMedia(pill, "(prefers-reduced-motion: reduce)").flatMap((rule) => rule.selectors)).toEqual([":is(.neuwo-segmented__option, .neuwo-theme-switch__option)"]);
  });

  it("selects the segment the page names before definition, with these selectors exactly, and the checked one after", () => {
    const selected = rules.filter((rule) => rule.declarations.get("color") === "var(--neuwo-color-on-brand)");
    expect(selected).toHaveLength(1);
    expect(selected[0].selectors).toEqual(OPTIONS);
    expect(OPTIONS.filter((selector) => selector.includes(":not(:defined)"))).toEqual([
      ':root:not([data-neuwo-theme="light"]):not([data-neuwo-theme="auto"]) neuwo-theme-switch:not(:defined) .neuwo-theme-switch__option--dark',
      ':root[data-neuwo-theme="light"] neuwo-theme-switch:not(:defined) .neuwo-theme-switch__option--light',
      ':root[data-neuwo-theme="auto"] neuwo-theme-switch:not(:defined) .neuwo-theme-switch__option--auto',
    ]);
  });

  it("keys every selected and placed rule on exactly one of :defined and :not(:defined), so the two never both apply", () => {
    const keyed = rules.filter(
      (rule) =>
        rule.declarations.get("color") === "var(--neuwo-color-on-brand)" ||
        (rule.declarations.has("translate") && rule.selectors.every((selector) => selector.includes("__indicator"))) ||
        rule.declarations.get("--neuwo-theme-switch-shown") === "1" ||
        rule.declarations.get("pointer-events") === "auto" ||
        rule.selectors.every(placed),
    );
    expect(keyed.length).toBeGreaterThan(3);
    for (const selector of keyed.flatMap((rule) => rule.selectors)) {
      expect([selector.includes("neuwo-theme-switch:not(:defined)"), selector.includes("neuwo-theme-switch:defined")], selector).toEqual(expect.arrayContaining([true, false]));
    }
  });

  it("shows the page's theme in served markup before definition: none or an unknown value is Dark", () => {
    expect(served(null)).toEqual({ selected: ["dark"], shown: true, translate: [] });
    expect(served("dark")).toEqual({ selected: ["dark"], shown: true, translate: [] });
    expect(served("sepia")).toEqual({ selected: ["dark"], shown: true, translate: [] });
    expect(served("light")).toEqual({ selected: ["light"], shown: true, translate: [`calc(100% + ${GAP})`] });
    expect(served("auto")).toEqual({ selected: ["auto"], shown: true, translate: [`calc(2 * (100% + ${GAP}))`] });
  });

  it("shows nothing selected, and no pill, in a switch with no Auto on a page set to auto", () => {
    expect(served("auto", " no-auto")).toEqual({ selected: [], shown: false, translate: [] });
    expect(served("light", " no-auto")).toEqual({ selected: ["light"], shown: true, translate: [`calc(100% + ${GAP})`] });
  });

  it("draws the selected segment on the brand-blue pill, hidden until a selection places it, sliding a column and the pill's gap per step", () => {
    expect(PILL).toMatch(/--neuwo-pill-gap: 0\.125rem;/);
    expect(PILL).toMatch(/(?<![\w-])gap: var\(--neuwo-pill-gap\);/);
    expect(strip(css)).not.toContain("0.125rem");
    expect(declared(ruleOf(rules, ".neuwo-theme-switch__indicator"))).toEqual({
      position: "absolute",
      "z-index": "0",
      "grid-area": "1 / 1 / 2 / 2",
      inset: "0",
      display: "none",
      background: "var(--neuwo-color-blue)",
      "border-radius": "var(--neuwo-radius-full)",
      "pointer-events": "none",
      transition: "translate var(--neuwo-transition-base)",
    });
    const shown = rules.filter((rule) => rule.declarations.get("display") === "block" && rule.selectors.every(placed));
    expect(shown.flatMap((rule) => rule.selectors)).toEqual([0, 1].flatMap((key) => THEMES.map((theme) => INDICATORS(theme)[key])));
    expect(declared(rules.find((rule) => rule.selectors.join() === INDICATORS("light").join()))).toEqual({ translate: `calc(100% + ${GAP})` });
    expect(declared(rules.find((rule) => rule.selectors.join() === INDICATORS("auto").join()))).toEqual({ translate: `calc(2 * (100% + ${GAP}))` });
  });

  it("mirrors the slide in a right-to-left context", () => {
    const rtl = (theme) => INDICATORS(theme).map((selector) => `${selector}:dir(rtl)`);
    expect(declared(rules.find((rule) => rule.selectors.join() === rtl("light").join()))).toEqual({ translate: `calc(-1 * (100% + ${GAP}))` });
    expect(declared(rules.find((rule) => rule.selectors.join() === rtl("auto").join()))).toEqual({ translate: `calc(-2 * (100% + ${GAP}))` });
  });

  it("dims the other segments, brightens one on hover, and rings the focused one", () => {
    expect(pill).toMatch(/:is\(\.neuwo-segmented__option, \.neuwo-theme-switch__option\)\s*\{[^}]*color: var\(--neuwo-color-text-muted\);/);
    expect(declared(ruleOf(rules, ".neuwo-theme-switch__option:hover"))).toEqual({ color: "var(--neuwo-color-heading)" });
    const focus = ruleOf(rules, FOCUS[0]);
    expect(focus.selectors).toEqual(FOCUS);
    expect(declared(focus)).toEqual({ outline: "var(--neuwo-outline-focus)", "outline-offset": "var(--neuwo-outline-focus-offset)", "box-shadow": "var(--neuwo-shadow-focus)" });
  });

  it("draws each icon as a mask over currentColor, with a -webkit- twin", () => {
    expect(declared(ruleOf(rules, ".neuwo-theme-switch__icon"))).toEqual({ display: "block", "inline-size": "1rem", "block-size": "1rem", background: "currentColor" });
    for (const theme of THEMES) {
      const icon = declared(ruleOf(rules, `.neuwo-theme-switch__option--${theme} .neuwo-theme-switch__icon`));
      expect(icon.mask, theme).toBe(`${SVG}${DRAWINGS[theme]}%3C/svg%3E") center / contain no-repeat`);
      expect(icon["-webkit-mask"], theme).toBe(icon.mask);
    }
  });

  it("stops the slide under reduced motion", () => {
    expect(declared(ruleOf(reduced, ".neuwo-theme-switch__indicator"))).toEqual({ transition: "none" });
  });

  it("marks the selection in the highlight colours in forced colours, keeping the icons and the focus ring visible", () => {
    const selected = forced.find((rule) => rule.declarations.get("forced-color-adjust") === "none");
    expect(selected.selectors).toEqual(OPTIONS);
    expect(declared(selected)).toEqual({ "forced-color-adjust": "none", background: "Highlight", color: "HighlightText" });
    expect(declared(ruleOf(forced, ".neuwo-theme-switch__indicator"))).toEqual({ background: "Highlight" });
    expect(declared(ruleOf(forced, ".neuwo-theme-switch__icon"))).toEqual({ background: "CanvasText" });
    const icons = ruleOf(forced, `${OPTIONS[0]} .neuwo-theme-switch__icon`);
    expect(icons.selectors).toEqual(OPTIONS.map((selector) => `${selector} .neuwo-theme-switch__icon`));
    expect(declared(icons)).toEqual({ background: "HighlightText" });
    const focus = ruleOf(forced, FOCUS[0]);
    expect(focus.selectors).toEqual(FOCUS);
    expect(declared(focus)).toEqual({ "outline-color": "CanvasText", "box-shadow": "none" });
  });

  it("uses tokens and system colours only, with no colour literal and no shadow selectors", () => {
    expect(strip(css)).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(|oklch\(/);
    expect(css).not.toMatch(/:host|::part|::slotted/);
  });

  it("follows the segmented recipe in the light stylesheets, after the pill sheet", () => {
    const at = LIGHT_COMPONENT_CSS.indexOf("src/components/theme-switch/theme-switch.css");
    expect(LIGHT_COMPONENT_CSS[at - 1]).toBe("src/components/selection/segmented/segmented.css");
    expect(at).toBeGreaterThan(LIGHT_COMPONENT_CSS.indexOf("src/components/pill.css"));
  });

  it("joins the reset's tag and block lists", () => {
    expect(reset).toContain("neuwo-textarea, neuwo-theme-switch, neuwo-toggle");
    expect(reset).toContain('.neuwo-theme-switch, [class*="neuwo-theme-switch__"], [class*="neuwo-theme-switch--"]');
  });
});
