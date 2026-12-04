import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { resolve, tokensOf } from "../scripts/colour-fallback.js";
import { contrast, over } from "./fixtures/contrast.js";
import { flatRules } from "./fixtures/css-rules.js";
import { compare, splitTopLevel, weight } from "./fixtures/specificity.js";
import { cases, renderHtml } from "./fixtures/template-cases.js";

// Off disk, since Vitest resolves a CSS `?raw` import to an empty string.
const __dirname = dirname(fileURLToPath(import.meta.url));
const css = readFileSync(join(__dirname, "../src/foundation/markdown.css"), "utf8");
const tokensCss = readFileSync(join(__dirname, "../src/foundation/tokens.css"), "utf8");
const typographyCss = readFileSync(join(__dirname, "../src/foundation/typography.css"), "utf8");
// Comments stripped, so a term a comment names cannot fail the assertions that it appears nowhere.
const declarations = css.replace(/\/\*[\s\S]*?\*\//g, "");

describe("markdown stylesheet", () => {
  // Scoped, so a list in a nav does not take the article treatment.
  it("scopes every element rule under .neuwo-markdown, and every other rule under a class", () => {
    const selectors = declarations
      .replace(/@supports \(color: light-dark\(red, red\)\) \{/g, "")
      .split("}")
      .map((block) => block.split("{")[0].trim())
      .filter(Boolean);
    expect(selectors.length).toBeGreaterThan(0);
    for (const selector of selectors) {
      for (const part of splitTopLevel(selector)) {
        expect(part).toMatch(/^\.neuwo-(markdown|callout)(?![a-zA-Z0-9])/);
      }
    }
  });

  it("never restates a heading or a paragraph typography.css already styles", () => {
    expect(declarations).not.toMatch(/\.neuwo-markdown h[1-6]\s*[,{]/);
    expect(declarations).not.toMatch(/\.neuwo-markdown p\s*\{/);
    expect(typographyCss).toMatch(/(?:^|\n)p \{/);
  });

  it("owns no box: no rule on the container itself, and no measure", () => {
    expect(declarations).not.toMatch(/\.neuwo-markdown \{/);
    const widths = [...declarations.matchAll(/max-width:\s*([^;]+);/g)].map((m) => m[1].trim());
    expect(widths).toEqual(["100%"]);
  });

  it("sets lists on the body rhythm and closes a nested list flush", () => {
    const lists = css.match(/\.neuwo-markdown ul:where\(:not\(\[class\*="neuwo-"\]\)\),\n\.neuwo-markdown ol:where\(:not\(\[class\*="neuwo-"\]\)\) \{[^}]*\}/)[0];
    expect(lists).toMatch(/color:\s*var\(--neuwo-color-text\)/);
    expect(lists).toMatch(/line-height:\s*var\(--neuwo-line-height-body\)/);
    expect(lists).toMatch(/padding-inline-start:\s*var\(--neuwo-space-6\)/);
    const nested = css.match(/\.neuwo-markdown li > ul:where\(:not\(\[class\*="neuwo-"\]\)\),\n\.neuwo-markdown li > ol:where\(:not\(\[class\*="neuwo-"\]\)\) \{[^}]*\}/)[0];
    expect(nested).toMatch(/margin-top:\s*var\(--neuwo-space-2\)/);
    expect(nested).toMatch(/margin-bottom:\s*0/);
  });

  describe("list markers", () => {
    const sheet = flatRules(css);
    // The reset neuwo.ai's sheet and Tailwind's Preflight carry.
    const hostReset = flatRules("ul, ol { list-style: none; }");

    /**
     * The list-style-type the cascade gives an element: the heaviest matching selector, the later one on a tie, else
     * its parent's, since the property inherits.
     * @param {Element} el
     * @param {ReturnType<typeof flatRules>} rules
     * @returns {string | undefined}
     */
    const markerOf = (el, rules) => {
      let best = null;
      for (const rule of rules) {
        const value = rule.declarations.get("list-style-type") ?? rule.declarations.get("list-style");
        if (value === undefined) continue;
        for (const selector of rule.selectors) {
          if (!el.matches(selector)) continue;
          if (!best || compare(weight(selector), best.weight) >= 0) best = { weight: weight(selector), value };
        }
      }
      return best?.value ?? (el.parentElement ? markerOf(el.parentElement, rules) : undefined);
    };

    it("keeps the bullets and numbers a host reset strips, as the browser varies them by depth, in either order", () => {
      document.body.innerHTML =
        `<ul id="outside"><li>Nav</li></ul>` +
        `<article class="neuwo-markdown">` +
        `<ul id="ul1"><li>1<ul id="ul2"><li>2<ul id="ul3"><li>3<ul id="ul4"><li>4</li></ul></li></ul></li></ul></li></ul>` +
        `<ol id="ol1"><li>1<ul id="mixed2"><li>2<ol id="ol3"><li>3<ul id="mixed4"><li>4</li></ul></li></ol></li></ul></li></ol>` +
        `</article>`;
      const expected = {
        outside: "none",
        ul1: "disc",
        ul2: "circle",
        ul3: "square",
        ul4: "square",
        ol1: "decimal",
        mixed2: "circle",
        ol3: "decimal",
        mixed4: "square",
      };
      for (const rules of [[...hostReset, ...sheet], [...sheet, ...hostReset]]) {
        const found = Object.fromEntries(Object.keys(expected).map((id) => [id, markerOf(document.getElementById(id), rules)]));
        expect(found).toEqual(expected);
      }
    });

    it("leaves a task list item bare, where its checkbox stands in for the bullet, and a plain sibling bulleted", () => {
      document.body.innerHTML =
        `<article class="neuwo-markdown"><ul class="contains-task-list">` +
        `<li class="task-list-item" id="task"><input type="checkbox" disabled> Done</li><li id="plain">Plain</li>` +
        `</ul></article>`;
      const rules = [...hostReset, ...sheet];
      expect(markerOf(document.getElementById("task"), rules)).toBe("none");
      expect(markerOf(document.getElementById("plain"), rules)).toBe("disc");
    });
  });

  // `.neuwo-markdown ul` outweighs the components reset and a recipe's single class, so a combobox in a document took its spacing.
  it("reaches no element a component renders, so a combobox or sidebar inside a document keeps its own lists", () => {
    const selectors = flatRules(css).flatMap((rule) => rule.selectors.filter((selector) => selector.startsWith(".neuwo-markdown")));
    expect(selectors.length).toBeGreaterThan(10);
    // One query per case: happy-dom parses a selector on every matches() call, which put this test past its timeout under load.
    const any = selectors.join(", ");
    const reached = new Set();
    for (const [tag, list] of Object.entries(cases)) {
      for (const testCase of list) {
        document.body.innerHTML = `<article class="neuwo-markdown">${renderHtml(tag, testCase)}</article>`;
        for (const el of document.querySelectorAll(any)) {
          if (!el.matches('[class*="neuwo-"]')) continue;
          for (const selector of selectors) if (el.matches(selector)) reached.add(`${tag}: ${el.localName}.${el.classList[0]} by ${selector}`);
        }
      }
    }
    expect([...reached]).toEqual([]);
  });

  it("lifts bold text to the heading ink at semibold", () => {
    const rule = css.match(/\.neuwo-markdown strong \{[^}]*\}/)[0];
    expect(rule).toMatch(/color:\s*var\(--neuwo-color-heading\)/);
    expect(rule).toMatch(/font-weight:\s*var\(--neuwo-font-weight-semibold\)/);
  });

  it("marks a quote with the brand blue edge and muted italic ink", () => {
    const rule = css.match(/\.neuwo-markdown blockquote \{[^}]*\}/)[0];
    expect(rule).toMatch(/border-inline-start:\s*3px solid var\(--neuwo-color-blue-ink\)/);
    expect(rule).toMatch(/color:\s*var\(--neuwo-color-text-muted\)/);
    expect(rule).toMatch(/font-style:\s*italic/);
  });

  it("draws the rule on the glass border", () => {
    const rule = css.match(/\.neuwo-markdown hr \{[^}]*\}/)[0];
    expect(rule).toMatch(/border:\s*none/);
    expect(rule).toMatch(/border-top:\s*1px solid var\(--neuwo-glass-border\)/);
  });

  it("blocks a standalone image but leaves an inline one alone", () => {
    const img = css.match(/\.neuwo-markdown img \{[^}]*\}/)[0];
    expect(img).toMatch(/max-width:\s*100%/);
    expect(img).toMatch(/height:\s*auto/);
    const standalone = css.match(/\.neuwo-markdown p > img:only-child \{[^}]*\}/)[0];
    expect(standalone).toMatch(/display:\s*block/);
    expect(standalone).toMatch(/border-radius:\s*var\(--neuwo-radius-lg\)/);
  });

  it("sets code in the mono token and confines the inline chrome to inline code", () => {
    const code = css.match(/\.neuwo-markdown code \{[^}]*\}/)[0];
    expect(code).toMatch(/font-family:\s*var\(--neuwo-font-mono\)/);
    expect(code).toMatch(/font-size:\s*var\(--neuwo-font-size-sm\)/);
    // The chrome must not double up on a sample already sitting on the panel.
    const inline = css.match(/\.neuwo-markdown :not\(pre\) > code \{[^}]*\}/)[0];
    expect(inline).toMatch(/background:\s*var\(--neuwo-color-code-bg\)/);
    expect(inline).toMatch(/border-radius:\s*var\(--neuwo-radius-sm\)/);
    // `anywhere` counts towards min-content width, so the box fits its column.
    expect(inline).toMatch(/overflow-wrap:\s*anywhere/);
  });

  it("scrolls a code panel rather than wrapping it, and shows its focus", () => {
    const pre = css.match(/\.neuwo-markdown pre \{[^}]*\}/)[0];
    expect(pre).toMatch(/background:\s*var\(--neuwo-glass-bg\)/);
    expect(pre).toMatch(/overflow-x:\s*auto/);
    expect(pre).toMatch(/tab-size:\s*2/);
    expect(pre).not.toMatch(/overflow-wrap/);
    expect(css).toMatch(/\.neuwo-markdown pre:focus-visible \{[^}]*border-color:\s*var\(--neuwo-color-blue-ink\)/);
  });

  it("rules the table on the glass border and sets its head in the heading face", () => {
    const table = css.match(/\.neuwo-markdown table \{[^}]*\}/)[0];
    expect(table).toMatch(/width:\s*100%/);
    expect(table).toMatch(/border-collapse:\s*collapse/);
    const cells = css.match(/\.neuwo-markdown th,\n\.neuwo-markdown td \{[^}]*\}/)[0];
    expect(cells).toMatch(/border-bottom:\s*1px solid var\(--neuwo-glass-border\)/);
    expect(cells).toMatch(/vertical-align:\s*top/);
    const head = css.match(/\.neuwo-markdown th \{[^}]*\}/)[0];
    expect(head).toMatch(/font-family:\s*var\(--neuwo-font-heading\)/);
    expect(head).toMatch(/color:\s*var\(--neuwo-color-heading\)/);
  });

  it("carries no !important, so a consumer can override any rule", () => {
    expect(declarations).not.toContain("!important");
  });

  it("carries no raw colour literal", () => {
    expect(declarations).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(declarations).not.toMatch(/rgba?\(/);
  });

  it("only uses tokens that tokens.css defines", () => {
    for (const token of [
      "--neuwo-space-1",
      "--neuwo-space-2",
      "--neuwo-space-3",
      "--neuwo-space-4",
      "--neuwo-space-5",
      "--neuwo-space-6",
      "--neuwo-space-8",
      "--neuwo-radius-sm",
      "--neuwo-radius-md",
      "--neuwo-radius-lg",
      "--neuwo-color-text",
      "--neuwo-color-text-muted",
      "--neuwo-color-heading",
      "--neuwo-color-blue-ink",
      "--neuwo-color-green-ink",
      "--neuwo-color-red-ink",
      "--neuwo-color-warning-500",
      "--neuwo-color-warning-800",
      "--neuwo-color-code-bg",
      "--neuwo-glass-bg",
      "--neuwo-glass-border",
      "--neuwo-font-mono",
      "--neuwo-font-heading",
      "--neuwo-font-size-sm",
      "--neuwo-font-size-base",
      "--neuwo-font-weight-semibold",
      "--neuwo-line-height-body",
    ]) {
      expect(css).toContain(`var(${token})`);
      expect(tokensCss).toContain(`${token}:`);
    }
  });
});

// Same sheet, since nothing about the callout is a component that would justify a second file to link.
describe("callout recipe", () => {
  const tokens = tokensOf(tokensCss);
  const share = Number(css.match(/background: color-mix\(in srgb, var\(--neuwo-callout-accent, var\(--neuwo-color-blue-ink\)\) (\d+)%, transparent\);/)[1]) / 100;
  /**
   * @param {string} value
   * @param {"dark" | "light"} [scheme]
   */
  const onTint = (value, scheme = "dark") => {
    const page = resolve(tokens.get("--neuwo-color-body-bg"), tokens, scheme);
    const accent = resolve(value, tokens, scheme);
    return contrast(accent, over(accent, share, page));
  };

  it("contains its children's margins so the padding holds", () => {
    const rule = css.match(/(?:^|\n)\.neuwo-callout \{[^}]*\}/)[0];
    expect(rule).toMatch(/display:\s*flow-root/);
    expect(rule).toMatch(/padding:\s*var\(--neuwo-space-4\) var\(--neuwo-space-5\)/);
    // The block's own padding is the bottom gap; the last child's would double it.
    expect(css).toMatch(/\.neuwo-callout > :last-child \{[^}]*margin-bottom:\s*0/);
  });

  // The two tie on specificity, so the callout must come later to keep its padding after a list.
  it("is ordered after the element rules it has to beat", () => {
    expect(css.indexOf(".neuwo-markdown ul")).toBeGreaterThan(-1);
    expect(css.indexOf(".neuwo-markdown ul")).toBeLessThan(css.indexOf(".neuwo-callout > :last-child"));
  });

  // A declaration on `.neuwo-callout` would beat a consumer's accent set on :root or a wrapper.
  it("reads the accent as a knob rather than declaring it on the block", () => {
    const rule = css.match(/(?:^|\n)\.neuwo-callout \{[^}]*\}/)[0];
    expect(rule).not.toMatch(/--neuwo-callout-accent:/);
    expect(rule).toMatch(/border-inline-start:\s*3px solid var\(--neuwo-callout-accent, var\(--neuwo-color-blue-ink\)\)/);
    expect(rule).toMatch(
      /background:\s*color-mix\(in srgb, var\(--neuwo-callout-accent, var\(--neuwo-color-blue-ink\)\) 8%, transparent\)/
    );
  });

  it("labels the block with a span-level title in the heading face", () => {
    const rule = css.match(/\.neuwo-callout__title \{[^}]*\}/)[0];
    expect(rule).toMatch(/display:\s*block/);
    expect(rule).toMatch(/color:\s*var\(--neuwo-callout-accent, var\(--neuwo-color-blue-ink\)\)/);
    expect(rule).toMatch(/font-family:\s*var\(--neuwo-font-heading\)/);
    expect(rule).toMatch(/font-weight:\s*var\(--neuwo-font-weight-semibold\)/);
  });

  it("drives all four intents through the one knob", () => {
    expect(css).toMatch(/\.neuwo-callout--info \{\s*--neuwo-callout-accent:\s*var\(--neuwo-color-blue-ink\);/);
    expect(css).toMatch(/\.neuwo-callout--tip \{\s*--neuwo-callout-accent:\s*var\(--neuwo-color-green-ink\);/);
    expect(css).toMatch(/\.neuwo-callout--warning \{\s*--neuwo-callout-accent:\s*var\(--neuwo-color-warning-800\);/);
    expect(css).toMatch(/@supports \(color: light-dark\(red, red\)\) \{\s*\.neuwo-callout--warning \{\s*--neuwo-callout-accent:\s*light-dark\(var\(--neuwo-color-warning-500\), var\(--neuwo-color-warning-800\)\);/);
    expect(css).toMatch(/\.neuwo-callout--danger \{\s*--neuwo-callout-accent:\s*var\(--neuwo-color-red-ink\);/);
    // Each modifier sets the knob and nothing else, so intent stays one axis.
    for (const intent of ["info", "tip", "warning", "danger"]) {
      const body = css.match(new RegExp(`\\.neuwo-callout--${intent} \\{([^}]*)\\}`))[1];
      const declared = body.split(";").filter((line) => line.trim());
      expect(declared).toHaveLength(1);
    }
  });

  it("keeps every callout accent the README shows readable on its own tint over the page in both themes", () => {
    const readme = readFileSync(join(__dirname, "../README.md"), "utf8");
    const blocks = [...readme.matchAll(/```css\n([\s\S]*?)```/g)].map(([, block]) => block).filter((block) => block.includes("--neuwo-callout-accent:"));
    expect(blocks.length).toBeGreaterThan(0);
    for (const block of blocks) {
      const guard = block.indexOf("@supports (color: light-dark(red, red))");
      for (const { 1: value, index } of block.matchAll(/--neuwo-callout-accent: ([^;]+);/g)) {
        const guarded = guard !== -1 && index > guard;
        if (value.includes("light-dark(")) expect(guarded, `${value} outside the light-dark() guard`).toBe(true);
        const fallback = guard !== -1 && !guarded;
        for (const scheme of /** @type {const} */ (fallback ? ["dark"] : ["dark", "light"])) {
          expect(onTint(value, scheme), `${value} ${scheme}`).toBeGreaterThanOrEqual(4.5);
        }
      }
    }
  });

  it("reads every intent's title at 4.5 : 1 or more on its own tint over the page", () => {
    for (const scheme of /** @type {const} */ (["dark", "light"])) {
      for (const intent of ["info", "tip", "warning", "danger"]) {
        const supported = scheme === "light" && intent === "warning" ? "@supports \\(color: light-dark\\(red, red\\)\\) \\{\\s*" : "";
        const value = css.match(new RegExp(`${supported}\\.neuwo-callout--${intent} \\{\\s*--neuwo-callout-accent:\\s*([^;]+);`))[1];
        expect(onTint(value, scheme), `${intent} ${scheme}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });
});
