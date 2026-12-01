import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const __dirname = dirname(fileURLToPath(import.meta.url));
const css = readFileSync(join(__dirname, "../src/components/cta/cta.css"), "utf8");
const tokensCss = readFileSync(join(__dirname, "../src/foundation/tokens.css"), "utf8");
const declarations = css.replace(/\/\*[\s\S]*?\*\//g, "");
const rules = Array.from(declarations.matchAll(/([^{}]+)\{([^{}]*)\}/g), ([, head, body]) => ({
  selectors: head.split(",").map((selector) => selector.trim()),
  body,
}));
const ruleFor = (selector) => rules.find((rule) => rule.selectors.length === 1 && rule.selectors[0] === selector)?.body;
const blocks = (query) => [...declarations.matchAll(new RegExp(`@media \\(${query}\\) \\{[\\s\\S]*?\\n\\}`, "g"))].map((m) => m[0]);

const PULSE = "neuwo-cta[pulse] .neuwo-cta__actions > neuwo-button:first-of-type";

describe("cta.css recipe", () => {
  it("sweeps the scan line with transform, keeping its skew, and moves no layout property", () => {
    const [, scan] = css.match(/@keyframes neuwo-cta-scan\s*{([\s\S]*?)\n}/);
    expect(scan).toMatch(/transform:\s*translateX\([^)]*\)\s*skewX\(-15deg\)/);
    for (const [, frames] of css.matchAll(/@keyframes [\w-]+\s*{([\s\S]*?)\n}/g)) {
      expect(frames).not.toMatch(/(?<![\w-])(left|right|top|width|margin(-[a-z]+)?)\s*:/);
    }
  });

  it("registers the spotlight angle in the stylesheet so the hover frame paints before the script runs", () => {
    const [, body] = declarations.match(/@property --neuwo-cta-angle\s*{([^}]*)}/);
    expect(body).toMatch(/syntax:\s*"<angle>"/);
    expect(body).toMatch(/inherits:\s*false/);
    expect(body).toMatch(/initial-value:\s*0deg/);
  });

  it("keeps the element-name rules to the outer box and the pulse condition, with no shadow-only selectors", () => {
    expect(declarations).not.toMatch(/:host|::part|::slotted/);
    expect(ruleFor("neuwo-cta").trim()).toBe("display: block;");
    const named = rules.flatMap((rule) => rule.selectors).filter((selector) => /^neuwo-cta\b/.test(selector));
    for (const selector of named.filter((selector) => selector !== "neuwo-cta")) {
      expect(selector).toMatch(/^neuwo-cta\[pulse\](\[intensity="[sl]"\])?(:hover)?( \.neuwo-cta--spotlight(:hover)?)? \.neuwo-cta__actions > neuwo-button:first-of-type(:hover)?$/);
    }
  });

  it("styles both variants from tokens on the branded surface", () => {
    expect(ruleFor(".neuwo-cta--banner")).toContain("var(--neuwo-color-surface-solid)");
    expect(ruleFor(".neuwo-cta--banner")).toContain("var(--neuwo-radius-lg)");
    expect(ruleFor(".neuwo-cta--spotlight")).toContain("var(--neuwo-radius-2xl)");
    expect(ruleFor(":where(.neuwo-cta--spotlight) .neuwo-cta__inner")).toContain("var(--neuwo-color-surface-solid)");
  });

  it("lays out the shared inner panel per variant at one class's weight: a grid in the banner, the framed card in the spotlight", () => {
    expect(ruleFor(".neuwo-cta--banner")).not.toMatch(/display:\s*grid/);
    expect(ruleFor(":where(.neuwo-cta--banner) .neuwo-cta__inner")).toMatch(/display: grid;[\s\S]*grid-template-columns: 1fr auto/);
    expect(ruleFor(":where(.neuwo-cta--spotlight) .neuwo-cta__inner")).toMatch(/overflow: hidden/);
    expect(rules.flatMap((rule) => rule.selectors).filter((selector) => /^\.neuwo-cta__(inner|body)\b/.test(selector))).toEqual([]);
    expect(blocks("max-width: 40rem")[0]).toMatch(/:where\(\.neuwo-cta--banner\) \.neuwo-cta__inner\s*\{[^}]*grid-template-columns: 1fr;/);
  });

  it("isolates the spotlight, so the glow's negative z-index stays inside the card", () => {
    expect(ruleFor(".neuwo-cta--spotlight")).toMatch(/isolation: isolate/);
    expect(ruleFor(".neuwo-cta__glow")).toMatch(/z-index: -1/);
  });

  it("paints accent fragments anywhere in the headline with the accent text gradient, which reads the inks in light", () => {
    const accent = ruleFor(".neuwo-cta__headline [data-accent]");
    expect(accent).toContain("background: var(--neuwo-gradient-accent-text);");
    expect(accent).not.toContain("var(--neuwo-gradient-accent)");
    expect(accent).toContain("background-clip: text");
    expect(accent).toContain("color: transparent");
  });

  it("prefixes the shimmer, spin and pulse keyframes and drops the old names", () => {
    for (const name of ["neuwo-cta-scan", "neuwo-cta-spin", "neuwo-cta-button-pulse"]) {
      expect(declarations.match(new RegExp(`@keyframes ${name} `, "g")), name).toHaveLength(1);
    }
    expect(declarations).not.toMatch(/@keyframes cta-|animation: cta-/);
    expect(ruleFor(".neuwo-cta--banner::after")).toContain("animation: neuwo-cta-scan 5.5s");
    expect(ruleFor(":where(.neuwo-cta--spotlight) .neuwo-cta__inner::before")).toContain("animation: neuwo-cta-scan 5.5s");
    expect(declarations).toContain("var(--neuwo-cta-angle)");
    expect(declarations).toContain("conic-gradient");
  });

  it("rings the first action button with the synchronised pulse, through a descendant selector", () => {
    const pulse = ruleFor(PULSE);
    expect(pulse).toContain("animation: neuwo-cta-button-pulse 5.5s ease-in-out infinite");
    expect(pulse).toContain("--neuwo-cta-pulse-spread: 12px");
    expect(pulse).toContain("--neuwo-cta-pulse-alpha: 40%");
  });

  it("scales the ring from the intensity axis without a second keyframe block", () => {
    expect(ruleFor('neuwo-cta[pulse][intensity="s"] .neuwo-cta__actions > neuwo-button:first-of-type')).toContain("--neuwo-cta-pulse-spread: 8px");
    expect(ruleFor('neuwo-cta[pulse][intensity="l"] .neuwo-cta__actions > neuwo-button:first-of-type')).toContain("--neuwo-cta-pulse-spread: 18px");
    expect(declarations).toContain("var(--neuwo-cta-pulse-spread)");
    expect(declarations).toContain("var(--neuwo-cta-pulse-alpha)");
  });

  it("bursts the spotlight's first action button once when the card is hovered, never while the button itself is", () => {
    const [block] = [...declarations.matchAll(/@media \(hover: hover\) and \(prefers-reduced-motion: no-preference\) \{[\s\S]*?\n\}/g)].map((m) => m[0]);
    expect(block).toMatch(/neuwo-cta\[pulse\] \.neuwo-cta--spotlight:hover \.neuwo-cta__actions > neuwo-button:first-of-type \{\s*animation: neuwo-cta-button-burst 0\.6s ease-out;\s*\}/);
    expect(block).toMatch(/neuwo-cta\[pulse\] \.neuwo-cta--spotlight \.neuwo-cta__actions > neuwo-button:first-of-type:hover \{\s*animation: none;\s*\}/);
    expect(block.indexOf(":first-of-type:hover")).toBeGreaterThan(block.indexOf(".neuwo-cta--spotlight:hover"));
    const [, burst] = css.match(/@keyframes neuwo-cta-button-burst\s*{([\s\S]*?)\n}/);
    expect(burst).toMatch(/0%\s*\{ box-shadow: 0 0 0 0 color-mix\(in srgb, var\(--neuwo-color-blue\) var\(--neuwo-cta-pulse-alpha\), transparent\); \}/);
    expect(burst).toMatch(/100%\s*\{ box-shadow: 0 0 0 var\(--neuwo-cta-pulse-spread\) color-mix\(in srgb, var\(--neuwo-color-blue\) 0%, transparent\); \}/);
  });

  it("rings the first action button whatever its variant", () => {
    expect(declarations).not.toContain("neuwo-button[variant=");
  });

  // A tap leaves a touch screen in :hover for good, which shows only where a hover starts or stops an animation.
  it("guards every hover rule that starts or stops an animation", () => {
    const guarded = blocks("hover: hover");
    for (const selector of [
      "neuwo-cta[pulse]:hover .neuwo-cta__actions > neuwo-button:first-of-type",
      ".neuwo-cta--banner:hover::after",
      ".neuwo-cta--spotlight:hover {",
      ".neuwo-cta--spotlight:hover .neuwo-cta__glow",
      ".neuwo-cta--spotlight:hover .neuwo-cta__inner::before",
    ]) {
      expect(guarded.some((block) => block.includes(selector)), selector).toBe(true);
    }
  });

  it("leaves the plain colour and shadow hovers unguarded", () => {
    const outside = declarations.replace(/@media \(hover: hover\) \{[\s\S]*?\n\}/g, "");
    expect(outside).toMatch(/\.neuwo-cta--banner:hover \{[^}]*box-shadow/);
  });

  it("stills every animation, the pulse included, under reduced motion", () => {
    const [block] = blocks("prefers-reduced-motion: reduce");
    for (const selector of [".neuwo-cta--banner::after", ":where(.neuwo-cta--spotlight) .neuwo-cta__inner::before", ".neuwo-cta--spotlight:hover", ".neuwo-cta--spotlight:hover .neuwo-cta__glow", PULSE]) {
      expect(block, selector).toContain(selector);
    }
    expect(block).toMatch(/\{\s*animation: none;\s*\}/);
  });

  it("caps the field with a knob it never declares", () => {
    expect(ruleFor(".neuwo-cta__field")).toContain("max-width: var(--neuwo-cta-field-width, 24rem)");
    expect(declarations).not.toMatch(/--neuwo-cta-field-width:/);
    expect(ruleFor(".neuwo-cta__field--empty")).toMatch(/display:\s*none/);
    expect(blocks("max-width: 40rem")[0]).toMatch(/\.neuwo-cta--banner \.neuwo-cta__field\s*\{[^}]*margin-inline: auto/);
  });

  it("tokenises the three status states and costs no space when empty", () => {
    expect(ruleFor(".neuwo-cta__status")).toContain("color: var(--neuwo-color-text-muted)");
    expect(ruleFor(".neuwo-cta__status--success")).toContain("color: var(--neuwo-color-green-ink)");
    expect(ruleFor(".neuwo-cta__status--error")).toContain("color: var(--neuwo-color-red-ink)");
    expect(ruleFor(".neuwo-cta__status:empty")).toMatch(/margin-top:\s*0/);
  });

  it("uses no raw colour literals, and only tokens that tokens.css defines", () => {
    expect(declarations).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgba?\(/);
    const own = ["--neuwo-cta-angle", "--neuwo-cta-field-width", "--neuwo-cta-pulse-spread", "--neuwo-cta-pulse-alpha"];
    for (const [, token] of declarations.matchAll(/var\((--neuwo-[\w-]+)/g)) {
      if (own.includes(token)) continue;
      expect(tokensCss, token).toContain(`${token}:`);
    }
  });
});
