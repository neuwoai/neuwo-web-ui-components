import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { createRef, useState } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import "../src/index.js";
import { NeuwoButton } from "../src/components/button/neuwo-button.js";
import { buttonTemplate } from "../src/components/button/button.template.js";
import { renderElement } from "../src/core/adapters/html.js";
import { idScope } from "../src/core/ids.js";
import { normalizeProps } from "../src/core/template.js";
import { expand } from "../src/server/index.js";
import { jsx, jsxs } from "../src/react/jsx-runtime.js";
import { normalise } from "./fixtures/template-cases.js";
import { installPopovers } from "./fixtures/popover.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const buttonCss = readFileSync(join(__dirname, "../src/components/button/button.css"), "utf8");

const cleanup = [];
afterEach(() => {
  while (cleanup.length) cleanup.pop()();
  vi.restoreAllMocks();
});

function attach(node) {
  document.body.appendChild(node);
  cleanup.push(() => node.remove());
  return node;
}

function make(html) {
  const host = document.createElement("div");
  host.innerHTML = html;
  return attach(host).firstElementChild;
}

const control = (el) => el.querySelector(".neuwo-btn");
const text = (value) => ({ tag: null, attrs: {}, text: value, slot: "default", html: value });
const server = (attrs, label) => renderElement("neuwo-button", attrs, [text(label)], buttonTemplate, idScope("neuwo-s"));

function submitsOf(form) {
  const submits = [];
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    submits.push(e);
  });
  return submits;
}

describe("<neuwo-button>", () => {
  it("renders a solid button into its light DOM by default", () => {
    const el = make(`<neuwo-button>Go</neuwo-button>`);
    expect(el).toBeInstanceOf(NeuwoButton);
    expect(el.shadowRoot).toBeNull();
    const btn = control(el);
    expect(btn.localName).toBe("button");
    expect(btn.className).toBe("neuwo-btn neuwo-btn--solid");
    expect(btn.getAttribute("type")).toBe("button");
  });

  it("maps variant and size to prefixed BEM classes", () => {
    const el = make(`<neuwo-button variant="outline" size="lg">Go</neuwo-button>`);
    expect(control(el).className).toBe("neuwo-btn neuwo-btn--outline neuwo-btn--lg");
  });

  it("adds wide, xwide and block modifiers", () => {
    const cls = control(make(`<neuwo-button wide xwide block>Go</neuwo-button>`)).classList;
    expect(cls.contains("neuwo-btn--wide")).toBe(true);
    expect(cls.contains("neuwo-btn--xwide")).toBe(true);
    expect(cls.contains("neuwo-btn--block")).toBe(true);
  });

  it("renders an anchor when href is set", () => {
    const a = control(make(`<neuwo-button href="https://neuwo.ai">Go</neuwo-button>`));
    expect(a.localName).toBe("a");
    expect(a.getAttribute("href")).toBe("https://neuwo.ai");
  });

  it("stays a disabled button even with href", () => {
    const btn = control(make(`<neuwo-button href="https://neuwo.ai" disabled>Go</neuwo-button>`));
    expect(btn.localName).toBe("button");
    expect(btn.hasAttribute("disabled")).toBe(true);
  });

  it("exposes no part and no form association", () => {
    expect(control(make(`<neuwo-button>Go</neuwo-button>`)).hasAttribute("part")).toBe(false);
    expect(control(make(`<neuwo-button href="https://neuwo.ai">Go</neuwo-button>`)).hasAttribute("part")).toBe(false);
    expect(Object.hasOwn(NeuwoButton, "formAssociated")).toBe(false);
  });

  it("patches the same control when an attribute changes", () => {
    const el = make(`<neuwo-button>Go</neuwo-button>`);
    const btn = control(el);
    el.setAttribute("variant", "glass");
    el.setAttribute("block", "");
    expect(control(el)).toBe(btn);
    expect(btn.className).toBe("neuwo-btn neuwo-btn--glass neuwo-btn--block");
  });

  it("swaps the control between a button and a link as href comes and goes, keeping the label", () => {
    const el = make(`<neuwo-button><b slot="start">*</b>Go</neuwo-button>`);
    el.setAttribute("href", "/docs");
    expect(control(el).localName).toBe("a");
    expect(el.querySelector(".neuwo-btn__start").innerHTML).toBe('<b slot="start">*</b>');
    expect(el.querySelector(".neuwo-btn__label").textContent).toBe("Go");
    el.removeAttribute("href");
    expect(control(el).localName).toBe("button");
    expect(el.querySelector(".neuwo-btn__label").textContent).toBe("Go");
    expect(el.querySelectorAll(".neuwo-btn")).toHaveLength(1);
  });

  it("places the label, start and end children in their wrappers", () => {
    const el = make(`<neuwo-button><span slot="start">A</span>Go<span slot="end">B</span></neuwo-button>`);
    expect(el.querySelector("slot")).toBeNull();
    expect(Array.from(control(el).children, (child) => child.className)).toEqual(["neuwo-btn__start", "neuwo-btn__label", "neuwo-btn__end"]);
    expect(el.querySelector(".neuwo-btn__start").innerHTML).toBe('<span slot="start">A</span>');
    expect(el.querySelector(".neuwo-btn__label").innerHTML).toBe("Go");
    expect(el.querySelector(".neuwo-btn__end").innerHTML).toBe('<span slot="end">B</span>');
    expect(el.textContent).toBe("AGoB");
  });

  it("forwards target, rel and download to the anchor", () => {
    const a = control(make(`<neuwo-button href="https://neuwo.ai" target="_blank" rel="noopener" download>Go</neuwo-button>`));
    expect(a.getAttribute("target")).toBe("_blank");
    expect(a.getAttribute("rel")).toBe("noopener");
    expect(a.hasAttribute("download")).toBe(true);
  });

  it("forwards aria-* and title to the inner control and keeps data-* on the host alone", () => {
    const el = make(`<neuwo-button aria-label="Save" data-track="cta" title="Save now">Go</neuwo-button>`);
    const btn = control(el);
    expect(btn.getAttribute("aria-label")).toBe("Save");
    expect(btn.getAttribute("title")).toBe("Save now");
    expect(btn.hasAttribute("data-track")).toBe(false);
    expect(Array.from(document.querySelectorAll('[data-track="cta"]'))).toEqual([el]);
  });

  it("reflects the disabled property to the attribute and inner control", () => {
    const el = make(`<neuwo-button>Go</neuwo-button>`);
    expect(el.disabled).toBe(false);
    el.disabled = true;
    expect(el.hasAttribute("disabled")).toBe(true);
    expect(control(el).disabled).toBe(true);
    el.disabled = false;
    expect(el.hasAttribute("disabled")).toBe(false);
    expect(control(el).disabled).toBe(false);
  });

  it("maps hover intensity s/l to a modifier class; m/none add none", () => {
    expect(control(make(`<neuwo-button>Go</neuwo-button>`)).className).toBe("neuwo-btn neuwo-btn--solid");
    expect(control(make(`<neuwo-button hover="m">Go</neuwo-button>`)).className).toBe("neuwo-btn neuwo-btn--solid");
    expect(control(make(`<neuwo-button hover="s">Go</neuwo-button>`)).classList.contains("neuwo-btn--hover-s")).toBe(true);
    expect(control(make(`<neuwo-button hover="l">Go</neuwo-button>`)).classList.contains("neuwo-btn--hover-l")).toBe(true);
  });

  it("reflects the hover property to the attribute", () => {
    const el = make(`<neuwo-button>Go</neuwo-button>`);
    expect(el.hover).toBe("m");
    el.hover = "s";
    expect(el.getAttribute("hover")).toBe("s");
    expect(control(el).classList.contains("neuwo-btn--hover-s")).toBe(true);
    el.hover = "";
    expect(el.hasAttribute("hover")).toBe(false);
  });

  it("enters a loading state: spinner first, aria-busy, disabled control, class", () => {
    const el = make(`<neuwo-button type="submit" loading>Save</neuwo-button>`);
    const btn = control(el);
    expect(el.loading).toBe(true);
    expect(btn.classList.contains("neuwo-btn--loading")).toBe(true);
    expect(btn.getAttribute("aria-busy")).toBe("true");
    expect(btn.disabled).toBe(true);
    expect(btn.firstElementChild.className).toBe("neuwo-spinner neuwo-btn__spinner");
    expect(btn.firstElementChild.getAttribute("aria-hidden")).toBe("true");
  });

  it("keeps the focused control while loading toggles", () => {
    const el = make(`<neuwo-button>Save</neuwo-button>`);
    const btn = control(el);
    btn.focus();
    el.loading = true;
    expect(control(el)).toBe(btn);
    expect(btn.querySelector(".neuwo-btn__spinner")).toBe(btn.firstElementChild);
    expect(el.querySelector(".neuwo-btn__label").textContent).toBe("Save");
    el.loading = false;
    expect(control(el)).toBe(btn);
    expect(el.querySelector(".neuwo-btn__spinner")).toBeNull();
    expect(btn.hasAttribute("disabled")).toBe(false);
    expect(btn.hasAttribute("aria-busy")).toBe(false);
    expect(document.activeElement).toBe(btn);
  });

  it("treats href as a value, not markup (no injection)", () => {
    const el = make(`<neuwo-button href='"><img src=x onerror=1>'>Go</neuwo-button>`);
    const a = control(el);
    expect(a.localName).toBe("a");
    expect(el.querySelector("img")).toBeNull();
    expect(a.getAttribute("href")).toBe('"><img src=x onerror=1>');
  });

  it("adopts server markup without a single mutation", async () => {
    const holder = document.createElement("div");
    holder.innerHTML = server({ variant: "outline", loading: "" }, "Save");
    const records = [];
    const observer = new MutationObserver((list) => records.push(...list));
    observer.observe(holder, { subtree: true, childList: true, attributes: true, characterData: true });
    attach(holder);
    await Promise.resolve();
    records.push(...observer.takeRecords());
    observer.disconnect();
    expect(records).toEqual([]);
    expect(holder.querySelectorAll(".neuwo-btn")).toHaveLength(1);
  });
});

describe("<neuwo-button> content set by script", () => {
  it("rebuilds a working control around text set through textContent", async () => {
    const f = document.createElement("form");
    f.innerHTML = `<neuwo-button type="submit">Save</neuwo-button>`;
    const el = attach(f).firstElementChild;
    el.textContent = "Saving";
    await Promise.resolve();
    const btn = control(el);
    expect(btn.localName).toBe("button");
    expect(btn.className).toBe("neuwo-btn neuwo-btn--solid");
    expect(el.querySelector(".neuwo-btn__label").textContent).toBe("Saving");
    expect(el.querySelectorAll(".neuwo-btn")).toHaveLength(1);
    const submits = submitsOf(f);
    btn.click();
    expect(submits).toHaveLength(1);
  });

  it("places start content and the label set through innerHTML", async () => {
    const el = make(`<neuwo-button>Go</neuwo-button>`);
    el.innerHTML = '<span slot="start">*</span>Go';
    await Promise.resolve();
    expect(el.querySelector(".neuwo-btn__start").innerHTML).toBe('<span slot="start">*</span>');
    expect(el.querySelector(".neuwo-btn__label").innerHTML).toBe("Go");
    expect(el.querySelectorAll(".neuwo-btn")).toHaveLength(1);
  });

  it("moves an appended end icon into the end wrapper", async () => {
    const el = make(`<neuwo-button>Go</neuwo-button>`);
    const btn = control(el);
    const icon = document.createElement("i");
    icon.slot = "end";
    el.append(icon);
    await Promise.resolve();
    expect(icon.parentElement.className).toBe("neuwo-btn__end");
    expect(control(el)).toBe(btn);
    expect(el.children).toHaveLength(1);
  });

  it("forwards aria-* and title a script sets later to the inner control", async () => {
    const el = make(`<neuwo-button>Go</neuwo-button>`);
    el.setAttribute("aria-pressed", "true");
    el.title = "Toggle";
    await Promise.resolve();
    expect(control(el).getAttribute("aria-pressed")).toBe("true");
    expect(control(el).getAttribute("title")).toBe("Toggle");
    el.removeAttribute("aria-pressed");
    await Promise.resolve();
    expect(control(el).hasAttribute("aria-pressed")).toBe(false);
  });

  it("places an end icon appended in the same task the button is moved", async () => {
    const el = make(`<neuwo-button>Go</neuwo-button>`);
    const other = attach(document.createElement("div"));
    const icon = document.createElement("i");
    icon.slot = "end";
    el.append(icon);
    other.append(el);
    await Promise.resolve();
    expect(icon.parentElement.className).toBe("neuwo-btn__end");
    expect(el.children).toHaveLength(1);
  });

  it("forwards an aria-label set in the same task the button is moved", () => {
    const el = make(`<neuwo-button>Delete</neuwo-button>`);
    const other = attach(document.createElement("div"));
    el.setAttribute("aria-label", "Delete row 2");
    other.append(el);
    expect(control(el).getAttribute("aria-label")).toBe("Delete row 2");
  });

  it("forwards a title set in the same task the button is removed, once it is back", () => {
    const el = make(`<neuwo-button>Go</neuwo-button>`);
    const parent = el.parentNode;
    el.title = "Later";
    el.remove();
    parent.append(el);
    expect(control(el).getAttribute("title")).toBe("Later");
  });

  it("places an end icon appended while the button was out of the document", async () => {
    const el = make(`<neuwo-button>Go</neuwo-button>`);
    const other = attach(document.createElement("div"));
    const icon = document.createElement("i");
    icon.slot = "end";
    el.remove();
    el.append(icon);
    other.append(el);
    await Promise.resolve();
    expect(icon.parentElement.className).toBe("neuwo-btn__end");
    expect(el.children).toHaveLength(1);
  });

  it("labels a button created and connected by script before it had content", async () => {
    const el = attach(document.createElement("neuwo-button"));
    expect(control(el)).not.toBeNull();
    el.textContent = "Save";
    await Promise.resolve();
    expect(control(el).localName).toBe("button");
    expect(el.querySelector(".neuwo-btn__label").textContent).toBe("Save");
    expect(el.querySelectorAll(".neuwo-btn")).toHaveLength(1);
  });
});

describe("<neuwo-button> in a form", () => {
  function form(html) {
    const el = document.createElement("form");
    el.innerHTML = html;
    return attach(el);
  }

  it("renders a native button whose form is the enclosing form", () => {
    const f = form(`<neuwo-button type="submit">Send</neuwo-button>`);
    const btn = control(f);
    expect(btn.form).toBe(f);
    expect(btn.type).toBe("submit");
  });

  it("submits its form natively when a type=submit button is activated", () => {
    const f = form(`<neuwo-button type="submit">Send</neuwo-button>`);
    const submits = submitsOf(f);
    control(f).click();
    expect(submits).toHaveLength(1);
    expect(submits[0].submitter).toBe(control(f));
  });

  it("does not submit its form from a click on the host itself", () => {
    const f = form(`<neuwo-button type="submit">Send</neuwo-button>`);
    const submits = submitsOf(f);
    f.querySelector("neuwo-button").click();
    expect(submits).toHaveLength(0);
  });

  it("submits a form it names with form= from outside it, carrying its name and value", () => {
    const signup = form("");
    signup.id = "signup";
    const host = make(`<neuwo-button type="submit" form="signup" name="plan" value="pro">Choose</neuwo-button>`);
    const btn = control(host);
    expect(btn.form).toBe(signup);
    expect(btn.name).toBe("plan");
    expect(btn.value).toBe("pro");
    const submits = submitsOf(signup);
    btn.click();
    expect(submits).toHaveLength(1);
    host.setAttribute("value", "team");
    host.removeAttribute("name");
    expect(control(host)).toBe(btn);
    expect(btn.value).toBe("team");
    expect(btn.hasAttribute("name")).toBe(false);
  });

  it("resets its form natively when a type=reset button is activated", () => {
    const f = form(`<input name="q" value="x"><neuwo-button type="reset">Reset</neuwo-button>`);
    const input = f.querySelector("input");
    input.value = "changed";
    control(f).click();
    expect(input.value).toBe("x");
  });

  it("does not submit its form when disabled, loading or a link", () => {
    for (const attrs of ["disabled", "loading", 'href="https://neuwo.ai"']) {
      const f = form(`<neuwo-button type="submit" ${attrs}>Send</neuwo-button>`);
      const submits = submitsOf(f);
      control(f).click();
      expect(submits, attrs).toHaveLength(0);
    }
  });
});

describe("<neuwo-button> opening a menu", () => {
  beforeEach(() => {
    cleanup.push(installPopovers(document));
  });

  const ROWS = `<neuwo-menu id="rows"><neuwo-menu-item value="rename">Rename</neuwo-menu-item><neuwo-menu-item value="publish">Publish</neuwo-menu-item></neuwo-menu>`;
  const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
  const expanded = (...hosts) => hosts.map((host) => control(host).getAttribute("aria-expanded"));

  function page(html) {
    const holder = document.createElement("div");
    holder.innerHTML = html;
    attach(holder);
    return { buttons: Array.from(holder.querySelectorAll("neuwo-button")), menu: holder.querySelector("neuwo-menu") };
  }

  it("sets aria-expanded only on the button that opened a shared menu", async () => {
    const { buttons, menu } = page(`<neuwo-button icon-only menu="rows" aria-label="Row 1"></neuwo-button><neuwo-button icon-only menu="rows" aria-label="Row 2"></neuwo-button>${ROWS}`);
    const [first, second] = buttons;
    expect(expanded(first, second)).toEqual(["false", "false"]);

    control(first).click();
    await tick();
    expect([menu.isOpen, menu.trigger]).toEqual([true, first]);
    expect(expanded(first, second)).toEqual(["true", "false"]);

    control(second).click();
    await tick();
    expect([menu.isOpen, menu.trigger]).toEqual([true, second]);
    expect(expanded(first, second)).toEqual(["false", "true"]);

    menu.close();
    await tick();
    expect(expanded(first, second)).toEqual(["false", "false"]);
  });

  it("keeps aria-expanded on the open button through a re-render, and follows a menu named after it connected", async () => {
    const { buttons, menu } = page(`<neuwo-button>Export</neuwo-button>${ROWS}`);
    const [button] = buttons;
    button.menu = "rows";
    await Promise.resolve();
    expect(control(button).getAttribute("popovertarget")).toBe("rows-panel");
    control(button).click();
    await tick();
    expect(expanded(button)).toEqual(["true"]);

    button.iconOnly = true;
    button.setAttribute("variant", "glass");
    await Promise.resolve();
    expect(control(button).className).toBe("neuwo-btn neuwo-btn--glass neuwo-btn--icon-only");
    expect(button.querySelector(".neuwo-btn__chevron")).toBeNull();
    expect(expanded(button)).toEqual(["true"]);

    button.menu = "";
    await Promise.resolve();
    expect(control(button).hasAttribute("aria-expanded")).toBe(false);
    menu.close();
    await tick();
    expect(control(button).hasAttribute("aria-expanded")).toBe(false);
  });

  it("leaves a button naming a missing menu working, without errors", async () => {
    const errors = [];
    const onError = (event) => errors.push(event.error ?? event.message);
    window.addEventListener("error", onError);
    cleanup.push(() => window.removeEventListener("error", onError));
    const consoleError = vi.spyOn(console, "error");
    const { buttons, menu } = page(`<neuwo-button menu="nowhere">Export</neuwo-button><button popovertarget="rows-panel">Rows</button>${ROWS}`);
    const [button] = buttons;
    const clicks = [];
    button.addEventListener("click", (event) => clicks.push(event.target));

    expect(() => control(button).click()).not.toThrow();
    await tick();
    expect(clicks).toEqual([control(button)]);
    expect(expanded(button)).toEqual(["false"]);

    menu.parentElement.querySelector(":scope > button").click();
    await tick();
    expect(menu.isOpen).toBe(true);
    expect(expanded(button)).toEqual(["false"]);
    expect(errors).toEqual([]);
    expect(consoleError).not.toHaveBeenCalled();
  });

  it("reports the neuwo-button host as the trigger", async () => {
    const { buttons, menu } = page(`<neuwo-button menu="rows" data-row="7">Actions</neuwo-button>${ROWS}`);
    const [button] = buttons;
    const opened = [];
    const picked = [];
    menu.addEventListener("open", (event) => opened.push(event.detail.trigger));
    menu.addEventListener("select", (event) => picked.push([event.detail.trigger, event.detail.trigger.dataset.row]));

    control(button).click();
    await tick();
    expect(opened).toEqual([button]);
    menu.querySelector('neuwo-menu-item[value="rename"] .neuwo-menu-item__control').click();
    expect(picked).toEqual([[button, "7"]]);
  });

  it("adopts a served menu button and icon-only button with zero writes", async () => {
    const holder = document.createElement("div");
    holder.innerHTML = expand(
      `<neuwo-button variant="outline" menu="rows">Export</neuwo-button>` +
        `<neuwo-button icon-only menu="rows" aria-label="Actions"></neuwo-button>` +
        `<neuwo-button icon-only variant="glass" aria-label="Close"><svg viewBox="0 0 24 24"><path d="M6 6l12 12"></path></svg></neuwo-button>`,
    );
    const records = [];
    const observer = new MutationObserver((list) => records.push(...list));
    observer.observe(holder, { subtree: true, childList: true, attributes: true, characterData: true });
    attach(holder);
    await Promise.resolve();
    records.push(...observer.takeRecords());
    observer.disconnect();
    expect(records).toEqual([]);
    const [menuButton, dots, close] = holder.querySelectorAll("neuwo-button");
    expect(menuButton).toBeInstanceOf(NeuwoButton);
    expect([menuButton.menu, dots.iconOnly, close.iconOnly, close.menu]).toEqual(["rows", true, true, ""]);
    expect(holder.querySelectorAll(".neuwo-btn__chevron")).toHaveLength(1);
    expect(dots.querySelectorAll(".neuwo-btn__dots")).toHaveLength(1);
    expect(close.querySelector(".neuwo-btn__dots")).toBeNull();
  });

  it("lets only the main half's click reach the host", async () => {
    const form = attach(document.createElement("form"));
    form.innerHTML = `<neuwo-button split type="submit" menu="rows">Save</neuwo-button>`;
    const { menu } = page(ROWS);
    const button = form.querySelector("neuwo-button");
    const [main, toggle] = button.firstElementChild.children;
    const submits = submitsOf(form);
    const clicks = [];
    button.addEventListener("click", (event) => clicks.push(event.target));

    toggle.click();
    await tick();
    expect(menu.isOpen).toBe(true);
    toggle.querySelector(".neuwo-btn__chevron").click();
    await tick();
    expect(menu.isOpen).toBe(false);
    expect(clicks).toEqual([]);
    expect(submits).toHaveLength(0);

    main.click();
    expect(clicks).toEqual([main]);
    expect(submits).toHaveLength(1);
    expect(submits[0].submitter).toBe(main);
    expect(menu.isOpen).toBe(false);
  });

  it("keeps a click on the gap between the halves from the host's listeners, the page and the form", async () => {
    const form = attach(document.createElement("form"));
    form.innerHTML = `<neuwo-button split type="submit" menu="rows">Save</neuwo-button>`;
    const { menu } = page(ROWS);
    const button = form.querySelector("neuwo-button");
    const wrapper = button.querySelector(".neuwo-btn-split");
    const main = wrapper.querySelector(".neuwo-btn-split__main");
    const submits = submitsOf(form);
    const clicks = [];
    button.addEventListener("click", (event) => clicks.push(["host", event.target]));
    form.addEventListener("click", (event) => clicks.push(["form", event.target]));

    wrapper.click();
    await tick();
    expect([clicks, submits.length, menu.isOpen]).toEqual([[], 0, false]);

    button.click();
    expect(clicks).toEqual([["host", button], ["form", button]]);
    main.click();
    expect(clicks.slice(2)).toEqual([["host", main], ["form", main]]);
    expect(submits).toHaveLength(1);
  });

  it("reports the host as the trigger when the toggle half opens the menu", async () => {
    const { buttons, menu } = page(`<neuwo-button split menu="rows" data-row="3">Save</neuwo-button>${ROWS}`);
    const [button] = buttons;
    const [main, toggle] = button.firstElementChild.children;
    const opened = [];
    menu.addEventListener("open", (event) => opened.push(event.detail.trigger));

    toggle.click();
    await tick();
    expect([opened, menu.trigger]).toEqual([[button], button]);
    expect([main.getAttribute("aria-expanded"), toggle.getAttribute("aria-expanded")]).toEqual([null, "true"]);
    menu.close();
    await tick();
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(toggle);
  });

  it("adopts a served split button with zero writes", async () => {
    const holder = document.createElement("div");
    holder.innerHTML = expand(
      `<neuwo-button split variant="outline" menu="rows" menu-label="More Save Options"><svg slot="start" viewBox="0 0 24 24"><path d="M0 0"></path></svg>Save</neuwo-button>` +
        `<neuwo-button split menu="rows" href="/docs" loading>Opening</neuwo-button>` +
        `<neuwo-button split variant="glass">Plain</neuwo-button>`,
    );
    const records = [];
    const observer = new MutationObserver((list) => records.push(...list));
    observer.observe(holder, { subtree: true, childList: true, attributes: true, characterData: true });
    attach(holder);
    await Promise.resolve();
    records.push(...observer.takeRecords());
    observer.disconnect();
    expect(records).toEqual([]);
    const [split, link, plain] = holder.querySelectorAll("neuwo-button");
    expect(split).toBeInstanceOf(NeuwoButton);
    expect([split.split, split.menuLabel, link.split, plain.split, plain.menuLabel]).toEqual([true, "More Save Options", true, true, "More Options"]);
    expect(Array.from(holder.querySelectorAll(".neuwo-btn-split__main"), (main) => main.localName)).toEqual(["button", "a"]);
    expect(plain.firstElementChild.className).toBe("neuwo-btn neuwo-btn--glass");
  });

  it("switches between plain and split in place, keeping the label nodes", async () => {
    const { buttons } = page(`<neuwo-button menu="rows"><b slot="start">*</b>Save<i slot="end">!</i></neuwo-button>${ROWS}`);
    const [button] = buttons;
    const held = () => [".neuwo-btn__start", ".neuwo-btn__label", ".neuwo-btn__end"].map((wrapper) => button.querySelector(wrapper).firstChild);
    const nodes = held();
    expect(nodes.map((node) => node.textContent)).toEqual(["*", "Save", "!"]);
    expect(button.split).toBe(false);

    button.split = true;
    expect(button.getAttribute("split")).toBe("");
    const [main, toggle] = button.firstElementChild.children;
    expect(button.firstElementChild.className).toBe("neuwo-btn-split");
    expect([main.className, toggle.className]).toEqual(["neuwo-btn-split__main neuwo-btn neuwo-btn--solid", "neuwo-btn-split__toggle neuwo-btn neuwo-btn--solid"]);
    held().forEach((node, index) => expect(node).toBe(nodes[index]));
    expect(nodes.every((node) => main.contains(node))).toBe(true);
    expect(Array.from(button.querySelectorAll("[popovertarget]"))).toStrictEqual([toggle]);
    expect(toggle.querySelectorAll(".neuwo-btn__chevron")).toHaveLength(1);

    expect(toggle.getAttribute("aria-label")).toBe("More Options");
    button.menuLabel = "More Save Options";
    expect([button.getAttribute("menu-label"), toggle.getAttribute("aria-label")]).toEqual(["More Save Options", "More Save Options"]);
    button.menuLabel = "";
    expect([button.hasAttribute("menu-label"), button.menuLabel, toggle.getAttribute("aria-label")]).toEqual([false, "More Options", "More Options"]);

    button.split = false;
    expect(button.hasAttribute("split")).toBe(false);
    expect(button.firstElementChild.className).toBe("neuwo-btn neuwo-btn--solid");
    held().forEach((node, index) => expect(node).toBe(nodes[index]));
    expect(button.querySelectorAll(".neuwo-btn__chevron")).toHaveLength(1);
    expect(button.querySelector(".neuwo-btn-split")).toBeNull();
  });

  it("swaps the dots for an icon the page adds, and back when it goes", async () => {
    const { buttons } = page(`<neuwo-button icon-only menu="rows" aria-label="Actions"></neuwo-button>`);
    const [button] = buttons;
    expect(button.querySelector(".neuwo-btn__dots")).not.toBeNull();
    const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    button.querySelector(".neuwo-btn__label").append(icon);
    await Promise.resolve();
    expect(button.querySelector(".neuwo-btn__dots")).toBeNull();
    icon.remove();
    await Promise.resolve();
    expect(button.querySelector(".neuwo-btn__dots")).not.toBeNull();
  });
});

describe("<neuwo-button> under React", () => {
  it("matches buttonTemplate through every re-render, with nothing for the element to patch and no React warning", () => {
    const error = vi.spyOn(console, "error");
    const warn = vi.spyOn(console, "warn");
    const container = attach(document.createElement("div"));
    const root = createRoot(container);
    cleanup.push(() => root.unmount());
    const observer = new MutationObserver(() => {});
    observer.observe(container, { subtree: true, childList: true, attributes: true, characterData: true });
    cleanup.push(() => observer.disconnect());

    const show = (props) => {
      observer.takeRecords();
      flushSync(() => root.render(jsx("neuwo-button", { ...props, children: "Save" })));
      const host = container.firstElementChild;
      expect(host).toBeInstanceOf(NeuwoButton);
      expect(normalise(container.innerHTML, false)).toBe(normalise(server(normalizeProps(props), "Save"), true));
      const records = observer.takeRecords();
      expect(records.length, `React wrote nothing for ${JSON.stringify(props)}`).toBeGreaterThan(0);
      const last = records.at(-1);
      const reactWroteLast = last.target === container || (last.target === host && last.type === "attributes");
      expect(reactWroteLast, `the element patched after React rendered ${JSON.stringify(props)}`).toBe(true);
      return control(host);
    };

    const base = { variant: "outline", type: "submit", name: "plan", value: "pro" };
    show(base);
    expect(show({ ...base, href: "https://neuwo.ai" }).localName).toBe("a");
    const btn = show(base);
    expect(btn.localName).toBe("button");
    expect(show({ ...base, loading: true })).toBe(btn);
    expect(btn.firstElementChild.className).toBe("neuwo-spinner neuwo-btn__spinner");
    expect(show(base)).toBe(btn);
    expect(btn.querySelector(".neuwo-btn__spinner")).toBeNull();

    expect(error).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
  });

  function counterApp() {
    const error = vi.spyOn(console, "error");
    const warn = vi.spyOn(console, "warn");
    const container = attach(document.createElement("div"));
    const root = createRoot(container);
    cleanup.push(() => root.unmount());
    let increment = () => {};
    function Counter({ slot }) {
      const [count, setCount] = useState(0);
      increment = () => setCount((n) => n + 1);
      return jsx("span", { slot, className: "counter", children: count });
    }
    const show = (props, slot) => flushSync(() => root.render(jsxs("neuwo-button", { ...props, children: [jsx(Counter, { slot }), "Save"] })));
    const counter = () => container.querySelector(".counter");
    return { error, warn, container, show, counter, increment: () => flushSync(() => increment()) };
  }

  it.each([
    ["in the label", undefined, "neuwo-btn__label"],
    ['in slot="start"', "start", "neuwo-btn__start"],
  ])("keeps a stateful child %s, and its DOM node, while loading toggles on and off", (_, slot, wrapper) => {
    const { error, warn, container, show, counter, increment } = counterApp();
    show({}, slot);
    increment();
    const node = counter();
    expect(node.parentElement.className).toBe(wrapper);
    expect(node.textContent).toBe("1");

    show({ loading: true }, slot);
    expect(container.querySelector(".neuwo-btn").firstElementChild.className).toBe("neuwo-spinner neuwo-btn__spinner");
    expect(counter()).toBe(node);
    expect(node.parentElement.className).toBe(wrapper);
    expect(node.textContent).toBe("1");

    show({}, slot);
    expect(container.querySelector(".neuwo-btn__spinner")).toBeNull();
    expect(counter()).toBe(node);
    expect(node.parentElement.className).toBe(wrapper);
    expect(node.textContent).toBe("1");

    expect(error).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
  });

  it("keeps a start child that does not forward its slot prop in place across a variant change, and removes it cleanly", () => {
    const error = vi.spyOn(console, "error");
    const warn = vi.spyOn(console, "warn");
    const container = attach(document.createElement("div"));
    const root = createRoot(container);
    cleanup.push(() => root.unmount());
    const Icon = () => jsx("svg", { className: "icon", children: jsx("path", { d: "M0 0" }) });
    const show = (variant, icon) =>
      flushSync(() => root.render(jsxs("neuwo-button", { variant, children: [icon && jsx(Icon, { slot: "start" }), "Label"] })));

    show("solid", true);
    const svg = container.querySelector("svg");
    expect(svg.parentElement.className).toBe("neuwo-btn__start");
    show("outline", true);
    expect(container.querySelector("svg")).toBe(svg);
    expect(svg.parentElement.className).toBe("neuwo-btn__start");
    expect(() => show("outline", false)).not.toThrow();
    expect(container.querySelector("svg")).toBeNull();
    expect(container.querySelector(".neuwo-btn__label").textContent).toBe("Label");

    expect(error).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
  });

  it("hands the author's ref the host element, and marks the host as React's", () => {
    const container = attach(document.createElement("div"));
    const root = createRoot(container);
    cleanup.push(() => root.unmount());
    const ref = createRef();
    const calls = [];
    const callback = (el) => {
      calls.push(el);
    };

    flushSync(() => root.render(jsx("neuwo-button", { ref, children: "Save" })));
    const host = container.firstElementChild;
    expect(host).toBeInstanceOf(NeuwoButton);
    expect(ref.current).toBe(host);
    expect(host[Symbol.for("neuwo.react")]).toBe(true);
    expect(host.hasAttribute("ref")).toBe(false);

    flushSync(() => root.render(jsx("neuwo-button", { ref: callback, children: "Save" })));
    expect(ref.current).toBeNull();
    flushSync(() => root.render(jsx("neuwo-button", { ref: callback, variant: "outline", children: "Save" })));
    flushSync(() => root.render(null));
    expect(calls).toEqual([host, null]);
  });

  it("renders a stateful child inside the link when href is added, without asserting identity because the root tag changes", () => {
    const { error, warn, container, show, counter } = counterApp();
    show({});
    show({ href: "https://neuwo.ai" });
    expect(counter().closest(".neuwo-btn").localName).toBe("a");
    show({});
    expect(counter().closest(".neuwo-btn").localName).toBe("button");
    expect(container.querySelectorAll(".counter")).toHaveLength(1);
    expect(error).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
  });
});

describe("button.css", () => {
  it("draws a keyboard focus ring on .neuwo-btn::after from the shadow-focus-ring token", () => {
    expect(buttonCss).toContain(".neuwo-btn:focus-visible::after");
    expect(buttonCss).toContain("var(--neuwo-shadow-focus-ring)");
  });

  it("defines the hover-emphasis presets from tokens", () => {
    expect(buttonCss).toContain(".neuwo-btn--hover-s:hover");
    expect(buttonCss).toContain(".neuwo-btn--hover-l:hover");
    expect(buttonCss).toContain("var(--neuwo-shadow-glow)");
  });

  it("keeps a solid link button white on hover over typography's a:hover", () => {
    expect(buttonCss).toMatch(/\.neuwo-btn--solid:hover \{[^}]*color: var\(--neuwo-color-on-brand\);/);
  });

  it("lays the control out with a gap token for icons", () => {
    expect(buttonCss).toContain("gap: var(--neuwo-space-2)");
  });

  it("keeps the region wrappers out of the flex layout", () => {
    expect(buttonCss).toMatch(/\.neuwo-btn__start,\s*\.neuwo-btn__label,\s*\.neuwo-btn__end\s*\{\s*display: contents;/);
  });

  it("styles the outer box on the element name and stretches block buttons", () => {
    expect(buttonCss).toMatch(/(^|\n)neuwo-button \{[^}]*display: inline-flex;/);
    expect(buttonCss).toMatch(/neuwo-button\[disabled\] \{[^}]*cursor: not-allowed;/);
    expect(buttonCss).toMatch(/neuwo-button\[block\]:not\(\[hidden\]\) \{[^}]*display: flex;[^}]*width: 100%;/);
    expect(buttonCss).not.toMatch(/neuwo-button\[block\] \{/);
    expect(buttonCss).toMatch(/\.neuwo-btn--block \{[^}]*width: 100%;/);
  });

  it("draws the loading ring with the shared spinner, keeping only the icon-only size", () => {
    expect(buttonCss).not.toContain("neuwo-button-spin");
    expect(buttonCss).not.toMatch(/(^|\n)\.neuwo-btn__spinner \{/);
    expect(buttonCss).not.toMatch(/\.neuwo-btn__spinner \{[^}]*animation/);
    const reduced = buttonCss.slice(buttonCss.indexOf("@media (prefers-reduced-motion: reduce)"));
    expect(reduced).not.toContain(".neuwo-btn__spinner");
  });

  it("pads an icon-only button by its font size, after the size and width modifiers it overrides", () => {
    expect(buttonCss).toMatch(/\.neuwo-btn--icon-only \{\s*padding: 0\.5em;\s*\}/);
    for (const modifier of ["--sm", "--lg", "--wide", "--xwide"]) {
      expect(buttonCss.indexOf(".neuwo-btn--icon-only {"), modifier).toBeGreaterThan(buttonCss.indexOf(`.neuwo-btn${modifier} {`));
    }
  });

  it("draws the chevron from the chevron token in the text colour, turned while the menu is open", () => {
    const chevron = /\.neuwo-btn__chevron \{([^}]*)\}/.exec(buttonCss)?.[1] ?? "";
    expect(chevron).toContain("inline-size: 1em;");
    expect(chevron).toContain("block-size: 1em;");
    expect(chevron).toContain("background-color: currentColor;");
    expect(chevron).toContain("mask: var(--neuwo-icon-chevron) center / contain no-repeat;");
    expect(chevron).toContain("transition: transform var(--neuwo-transition-fast);");
    expect(buttonCss).toMatch(/\.neuwo-btn\[aria-expanded="true"\] > \.neuwo-btn__chevron \{\s*transform: rotate\(180deg\);/);
  });

  it("draws three dots as a mask in the text colour", () => {
    const dots = /\.neuwo-btn__dots \{([^}]*)\}/.exec(buttonCss)?.[1] ?? "";
    expect(dots).toContain("inline-size: 1.125em;");
    expect(dots).toContain("block-size: 1.125em;");
    expect(dots).toContain("background-color: currentColor;");
    expect(dots.match(/circle/g)).toHaveLength(6);
  });

  it("paints both glyphs in ButtonText under forced colours, and stops the chevron's turn under reduced motion", () => {
    expect(buttonCss).toMatch(/@media \(forced-colors: active\) \{\s*\.neuwo-btn__chevron,\s*\.neuwo-btn__dots \{\s*background-color: ButtonText;/);
    expect(buttonCss).toMatch(/@media \(prefers-reduced-motion: reduce\) \{[^@]*\.neuwo-btn__chevron \{\s*transition: none;/);
  });

  it("hides a loading icon-only button's content for a spinner the size of the dots, so it stays round", () => {
    expect(buttonCss).toMatch(/\.neuwo-btn--icon-only\.neuwo-btn--loading > :is\(\.neuwo-btn__start, \.neuwo-btn__label, \.neuwo-btn__end\) \{\s*display: none;\s*\}/);
    expect(buttonCss).toMatch(/\.neuwo-btn--icon-only > \.neuwo-btn__spinner \{\s*inline-size: 1\.125em;\s*block-size: 1\.125em;\s*\}/);
  });

  describe("split", () => {
    const body = (selector) => new RegExp(`(?:^|\\n)${selector.replace(/[.()>+:]/g, "\\$&")} \\{([^}]*)\\}`).exec(buttonCss)?.[1] ?? "";

    it("joins the halves into one pill, with the mock's padding, after the modifiers it overrides", () => {
      expect(body(".neuwo-btn-split")).toMatch(/display: inline-flex;/);
      const main = body(".neuwo-btn-split__main");
      expect(main).toContain("border-start-end-radius: 0;");
      expect(main).toContain("border-end-end-radius: 0;");
      expect(main).toContain("padding-inline-end: var(--neuwo-space-4);");
      const toggle = body(".neuwo-btn-split__toggle");
      expect(toggle).toContain("border-start-start-radius: 0;");
      expect(toggle).toContain("border-end-start-radius: 0;");
      expect(toggle).toContain("padding-inline: var(--neuwo-space-3) var(--neuwo-space-4);");
      for (const modifier of ["--sm", "--lg", "--wide", "--xwide", "--icon-only"]) {
        expect(buttonCss.indexOf(".neuwo-btn-split__main {"), modifier).toBeGreaterThan(buttonCss.indexOf(`.neuwo-btn${modifier} {`));
      }
    });

    it("parts the solid halves by 1px, and lays the outline and glass halves on one border line", () => {
      expect(body(".neuwo-btn-split__toggle")).toContain("margin-inline-start: 1px;");
      expect(body(".neuwo-btn-split__toggle:is(.neuwo-btn--outline, .neuwo-btn--glass)")).toMatch(/^\s*margin-inline-start: -1px;\s*$/);
    });

    it("keeps the halves level and lifts the hovered or focused half above the other", () => {
      expect(buttonCss).toMatch(/\.neuwo-btn-split > \.neuwo-btn:hover,\s*\.neuwo-btn-split > \.neuwo-btn:focus \{\s*z-index: 1;\s*\}/);
      expect(body(".neuwo-btn-split > .neuwo-btn:hover")).toMatch(/^\s*transform: none;\s*$/);
    });

    it("keeps the toggle half at full colour while the main half loads", () => {
      expect(body(".neuwo-btn--loading + .neuwo-btn-split__toggle:disabled")).toMatch(/^\s*opacity: 1;\s*$/);
    });
  });

  it("uses tokens, not raw colours, and no shadow-only selectors", () => {
    expect(buttonCss).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(buttonCss).not.toMatch(/:host|::part|::slotted/);
    expect(buttonCss).not.toMatch(/\.btn\b/);
  });
});
