// @vitest-environment jsdom
// happy-dom gives a radio whose form attribute names no element the enclosing form as its owner anyway.
import { afterEach, describe, expect, it } from "vitest";
import "../src/index.js";
import { NeuwoElement } from "../src/core/element.js";
import { NeuwoThemeSwitch } from "../src/components/theme-switch/neuwo-theme-switch.js";
import { expand } from "../src/server/index.js";

const THEME = "data-neuwo-theme";
const page = document.documentElement;

const cleanup = [];
afterEach(() => {
  while (cleanup.length) cleanup.pop()();
  page.removeAttribute(THEME);
});

function attach(node) {
  document.body.appendChild(node);
  cleanup.push(() => node.remove());
  return node;
}

function make(html) {
  const holder = document.createElement("div");
  holder.innerHTML = html;
  return attach(holder).firstElementChild;
}

async function settled() {
  for (let turn = 0; turn < 3; turn++) await Promise.resolve();
}

function watch(target) {
  const records = [];
  const observer = new MutationObserver((list) => records.push(...list));
  observer.observe(target, { subtree: true, childList: true, attributes: true, characterData: true });
  return () => {
    records.push(...observer.takeRecords());
    observer.disconnect();
    return records;
  };
}

function listen(target, types = ["change"]) {
  const heard = [];
  const listener = (event) => heard.push(event);
  for (const type of types) target.addEventListener(type, listener);
  cleanup.push(() => types.forEach((type) => target.removeEventListener(type, listener)));
  return heard;
}

function key(target, name) {
  const event = new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true });
  target.dispatchEvent(event);
  return event;
}

const inputsOf = (el) => Array.from(el.querySelectorAll(":scope > .neuwo-theme-switch > .neuwo-theme-switch__input"));
const inputOf = (el, theme) => el.querySelector(`:scope > .neuwo-theme-switch > .neuwo-theme-switch__input--${theme}`);
const labelOf = (el, theme) => el.querySelector(`:scope > .neuwo-theme-switch > .neuwo-theme-switch__option--${theme}`);
const checkedOf = (el) => inputsOf(el).filter((input) => input.checked).map((input) => input.value);

describe("<neuwo-theme-switch>", () => {
  it("registers a light DOM element on the base, with a read-only value", () => {
    expect(customElements.get("neuwo-theme-switch")).toBe(NeuwoThemeSwitch);
    expect(NeuwoThemeSwitch.prototype).toBeInstanceOf(NeuwoElement);
    expect(NeuwoThemeSwitch.observedAttributes).toEqual(["label", "dark-label", "light-label", "auto-label", "no-auto", "compact"]);
    const el = make(`<neuwo-theme-switch></neuwo-theme-switch>`);
    expect(el.shadowRoot).toBeNull();
    expect(el.firstElementChild.className).toBe("neuwo-theme-switch");
    expect(Object.getOwnPropertyDescriptor(NeuwoThemeSwitch.prototype, "value")?.set).toBeUndefined();
  });

  it("reflects its attributes through properties", () => {
    const el = make(`<neuwo-theme-switch></neuwo-theme-switch>`);
    expect([el.label, el.darkLabel, el.lightLabel, el.autoLabel, el.noAuto]).toEqual(["Theme", "Dark", "Light", "Auto", false]);
    el.label = "Teema";
    el.darkLabel = "Tumma";
    el.lightLabel = "Vaalea";
    el.autoLabel = "Automaattinen";
    el.noAuto = true;
    expect(["label", "dark-label", "light-label", "auto-label", "no-auto"].map((name) => el.getAttribute(name))).toEqual(["Teema", "Tumma", "Vaalea", "Automaattinen", ""]);
    el.label = null;
    el.noAuto = false;
    expect([el.hasAttribute("label"), el.hasAttribute("no-auto")]).toEqual([false, false]);
    expect(el.compact).toBe(false);
    el.compact = true;
    expect(el.getAttribute("compact")).toBe("");
    expect(el.querySelector(".neuwo-theme-switch")?.classList.contains("neuwo-theme-switch--compact")).toBe(true);
    el.compact = false;
    expect(el.hasAttribute("compact")).toBe(false);
  });

  it("shows Dark when <html> has no data-neuwo-theme", () => {
    const el = make(`<neuwo-theme-switch></neuwo-theme-switch>`);
    expect(checkedOf(el)).toEqual(["dark"]);
    expect(el.value).toBe("dark");
    expect(page.hasAttribute(THEME)).toBe(false);
  });

  it("follows an attribute set before it connects", () => {
    page.setAttribute(THEME, "light");
    const el = make(`<neuwo-theme-switch></neuwo-theme-switch>`);
    expect(checkedOf(el)).toEqual(["light"]);
    expect(el.value).toBe("light");
  });

  it("follows a change made after it, by anyone", async () => {
    const el = make(`<neuwo-theme-switch></neuwo-theme-switch>`);
    page.setAttribute(THEME, "auto");
    await settled();
    expect(checkedOf(el)).toEqual(["auto"]);
    expect(el.value).toBe("auto");
  });

  it("treats an unknown or removed value as dark", async () => {
    page.setAttribute(THEME, "light");
    const el = make(`<neuwo-theme-switch></neuwo-theme-switch>`);
    page.setAttribute(THEME, "sepia");
    await settled();
    expect(el.value).toBe("dark");
    expect(checkedOf(el)).toEqual(["dark"]);
    page.setAttribute(THEME, "auto");
    await settled();
    page.removeAttribute(THEME);
    await settled();
    expect(el.value).toBe("dark");
    expect(checkedOf(el)).toEqual(["dark"]);
  });

  it("a pick sets <html> and fires change once", () => {
    const el = make(`<neuwo-theme-switch></neuwo-theme-switch>`);
    const heard = listen(el);
    const reached = listen(document, ["change", "input"]);
    const stop = watch(el);
    labelOf(el, "light").click();
    expect(page.getAttribute(THEME)).toBe("light");
    expect(heard).toHaveLength(1);
    expect(heard[0].target).toBe(el);
    expect(heard[0].bubbles).toBe(true);
    expect(heard[0]).not.toBeInstanceOf(CustomEvent);
    expect(reached.filter((event) => event.target instanceof HTMLInputElement)).toEqual([]);
    expect(reached.map((event) => [event.type, event.target])).toEqual([["change", el]]);
    expect(el.value).toBe("light");
    expect(checkedOf(el)).toEqual(["light"]);
    expect(stop()).toEqual([]);
  });

  it("fires nothing for a click on the segment already shown", () => {
    page.setAttribute(THEME, "light");
    const el = make(`<neuwo-theme-switch></neuwo-theme-switch>`);
    const heard = listen(el);
    labelOf(el, "light").click();
    expect(heard).toEqual([]);
    expect(page.getAttribute(THEME)).toBe("light");
  });

  it("Home and End pick the first and the last segment", () => {
    page.setAttribute(THEME, "light");
    const el = make(`<neuwo-theme-switch></neuwo-theme-switch>`);
    const heard = listen(el);
    const end = key(inputOf(el, "light"), "End");
    expect(end.defaultPrevented).toBe(true);
    expect(page.getAttribute(THEME)).toBe("auto");
    expect(checkedOf(el)).toEqual(["auto"]);
    expect(document.activeElement).toBe(inputOf(el, "auto"));
    const home = key(inputOf(el, "auto"), "Home");
    expect(home.defaultPrevented).toBe(true);
    expect(page.getAttribute(THEME)).toBe("dark");
    expect(checkedOf(el)).toEqual(["dark"]);
    expect(document.activeElement).toBe(inputOf(el, "dark"));
    expect(heard.map((event) => event.target)).toEqual([el, el]);
    key(inputOf(el, "dark"), "Home");
    expect(heard).toHaveLength(2);
    expect(key(inputOf(el, "dark"), "a").defaultPrevented).toBe(false);
    const two = make(`<neuwo-theme-switch no-auto></neuwo-theme-switch>`);
    key(inputOf(two, "dark"), "End");
    expect(page.getAttribute(THEME)).toBe("light");
    expect(document.activeElement).toBe(inputOf(two, "light"));
  });

  it("compact: Space and Enter on the shown segment pick the next theme, Dark, Light, Auto and round, focus following", () => {
    const el = make(`<neuwo-theme-switch compact></neuwo-theme-switch>`);
    const heard = listen(el);
    const seen = [];
    for (const name of [" ", "Enter", " "]) {
      const [shown] = checkedOf(el);
      const event = key(inputOf(el, /** @type {"dark" | "light" | "auto"} */ (shown)), name);
      expect(event.defaultPrevented).toBe(true);
      seen.push(page.getAttribute(THEME));
      expect(document.activeElement).toBe(inputOf(el, page.getAttribute(THEME)));
    }
    expect(seen).toEqual(["light", "auto", "dark"]);
    expect(heard.map((event) => event.target)).toEqual([el, el, el]);
    expect(key(inputOf(el, "dark"), "a").defaultPrevented).toBe(false);
  });

  it("compact: a click on the shown segment, whose title names the page's theme, picks the next theme", () => {
    const el = make(`<neuwo-theme-switch compact></neuwo-theme-switch>`);
    const heard = listen(el);
    const reached = listen(document, ["change", "input"]);
    const seen = [];
    for (let turn = 0; turn < 3; turn++) {
      const shown = el.value;
      expect(labelOf(el, shown).title).toBe({ dark: "Dark", light: "Light", auto: "Auto" }[shown]);
      labelOf(el, shown).click();
      seen.push(page.getAttribute(THEME));
      expect(checkedOf(el)).toEqual([page.getAttribute(THEME)]);
    }
    expect(seen).toEqual(["light", "auto", "dark"]);
    expect(heard.map((event) => event.target)).toEqual([el, el, el]);
    expect(reached.map((event) => [event.type, event.target])).toEqual([["change", el], ["change", el], ["change", el]]);
    const two = make(`<neuwo-theme-switch compact no-auto></neuwo-theme-switch>`);
    labelOf(two, "dark").click();
    expect(page.getAttribute(THEME)).toBe("light");
    labelOf(two, "light").click();
    expect(page.getAttribute(THEME)).toBe("dark");
  });

  it("compact with no-auto cycles Dark and Light, and from a page on auto picks Light", () => {
    page.setAttribute(THEME, "auto");
    const el = make(`<neuwo-theme-switch compact no-auto></neuwo-theme-switch>`);
    expect(checkedOf(el)).toEqual([]);
    key(inputOf(el, "dark"), "Enter");
    expect(page.getAttribute(THEME)).toBe("light");
    key(inputOf(el, "light"), " ");
    expect(page.getAttribute(THEME)).toBe("dark");
    key(inputOf(el, "dark"), " ");
    expect(page.getAttribute(THEME)).toBe("light");
  });

  it("leaves Space and Enter to the radios without compact", () => {
    const el = make(`<neuwo-theme-switch></neuwo-theme-switch>`);
    expect(key(inputOf(el, "dark"), "Enter").defaultPrevented).toBe(false);
    expect(page.getAttribute(THEME)).toBe(null);
  });

  it("no-auto selects nothing while the page is on auto, and a pick sets dark or light", () => {
    page.setAttribute(THEME, "auto");
    const el = make(`<neuwo-theme-switch no-auto></neuwo-theme-switch>`);
    expect(inputsOf(el).map((input) => input.value)).toEqual(["dark", "light"]);
    expect(checkedOf(el)).toEqual([]);
    expect(el.value).toBe("auto");
    labelOf(el, "dark").click();
    expect(page.getAttribute(THEME)).toBe("dark");
    labelOf(el, "light").click();
    expect(page.getAttribute(THEME)).toBe("light");
    expect(checkedOf(el)).toEqual(["light"]);
  });

  it("two switches on one page stay in step", async () => {
    const holder = attach(document.createElement("div"));
    holder.innerHTML = `<neuwo-theme-switch></neuwo-theme-switch><neuwo-theme-switch no-auto></neuwo-theme-switch>`;
    const [three, two] = holder.children;
    labelOf(three, "light").click();
    await settled();
    expect([checkedOf(three), checkedOf(two)]).toEqual([["light"], ["light"]]);
    labelOf(three, "auto").click();
    await settled();
    expect([checkedOf(three), checkedOf(two)]).toEqual([["auto"], []]);
    labelOf(two, "dark").click();
    await settled();
    expect([checkedOf(three), checkedOf(two)]).toEqual([["dark"], ["dark"]]);
    expect([three.value, two.value]).toEqual(["dark", "dark"]);
  });

  it("a switch inside a form adds nothing to its data and survives its reset", async () => {
    page.setAttribute(THEME, "light");
    const form = attach(document.createElement("form"));
    form.innerHTML = `<input name="email" value="a@example.com"><neuwo-theme-switch></neuwo-theme-switch>`;
    const el = form.querySelector("neuwo-theme-switch");
    expect(inputsOf(el).map((input) => input.getAttribute("form"))).toEqual(Array(3).fill(el.firstElementChild.id));
    expect(inputsOf(el).map((input) => input.form)).toEqual([null, null, null]);
    expect([...new FormData(form)]).toEqual([["email", "a@example.com"]]);
    form.reset();
    await settled();
    expect(checkedOf(el)).toEqual(["light"]);
  });

  it("adopts server markup with zero writes", () => {
    page.setAttribute(THEME, "light");
    const holder = document.createElement("div");
    holder.innerHTML = expand(`<neuwo-theme-switch></neuwo-theme-switch><neuwo-theme-switch no-auto></neuwo-theme-switch>`);
    const [three, two] = holder.children;
    const inputs = inputsOf(three);
    const stop = watch(holder);
    attach(holder);
    expect(stop()).toEqual([]);
    expect(inputsOf(three)).toEqual(inputs);
    expect(inputs[0].id).toBe("neuwo-s1-dark");
    expect([checkedOf(three), checkedOf(two)]).toEqual([["light"], ["light"]]);
  });

  it("works from a shadow root", () => {
    page.setAttribute(THEME, "light");
    const outer = attach(document.createElement("div"));
    const shadow = outer.attachShadow({ mode: "open" });
    shadow.innerHTML = `<neuwo-theme-switch></neuwo-theme-switch>`;
    const el = shadow.querySelector("neuwo-theme-switch");
    expect(el.value).toBe("light");
    expect(checkedOf(el)).toEqual(["light"]);
    const heard = listen(el);
    labelOf(el, "auto").click();
    expect(page.getAttribute(THEME)).toBe("auto");
    expect(el.value).toBe("auto");
    expect(heard).toHaveLength(1);
  });

  it("re-syncs after its names change", async () => {
    page.setAttribute(THEME, "auto");
    const el = make(`<neuwo-theme-switch></neuwo-theme-switch>`);
    el.setAttribute("dark-label", "Tumma");
    expect(labelOf(el, "dark").title).toBe("Tumma");
    expect(checkedOf(el)).toEqual(["auto"]);
    el.setAttribute("no-auto", "");
    expect(inputsOf(el).map((input) => input.value)).toEqual(["dark", "light"]);
    expect(checkedOf(el)).toEqual([]);
    el.removeAttribute("no-auto");
    expect(checkedOf(el)).toEqual(["auto"]);
  });

  it("re-syncs served markup after its names change, its radios still one group", () => {
    page.setAttribute(THEME, "light");
    const holder = document.createElement("div");
    holder.innerHTML = expand(`<neuwo-theme-switch></neuwo-theme-switch>`);
    const el = holder.firstElementChild;
    attach(holder);
    el.setAttribute("light-label", "Vaalea");
    expect(labelOf(el, "light").title).toBe("Vaalea");
    expect(new Set(inputsOf(el).map((input) => input.name)).size).toBe(1);
    expect(checkedOf(el)).toEqual(["light"]);
    labelOf(el, "dark").click();
    expect(checkedOf(el)).toEqual(["dark"]);
  });

  for (const [source, html] of [
    ["rendered by the element", `<neuwo-theme-switch></neuwo-theme-switch>`],
    ["served", expand(`<neuwo-theme-switch></neuwo-theme-switch>`)],
  ]) {
    it(`gives a copy of a switch ${source}, made with cloneNode(true), its own radio group`, async () => {
      page.setAttribute(THEME, "light");
      const holder = attach(document.createElement("div"));
      holder.innerHTML = html;
      const original = holder.firstElementChild;
      const copy = /** @type {Element} */ (original.cloneNode(true));
      holder.append(copy);
      const nameOf = (el) => Array.from(new Set(inputsOf(el).map((input) => input.name)));
      expect(nameOf(copy)).toHaveLength(1);
      expect(nameOf(copy)).not.toEqual(nameOf(original));
      expect([checkedOf(original), checkedOf(copy)]).toEqual([["light"], ["light"]]);
      labelOf(copy, "auto").click();
      await settled();
      expect(page.getAttribute(THEME)).toBe("auto");
      expect([checkedOf(original), checkedOf(copy)]).toEqual([["auto"], ["auto"]]);
      labelOf(original, "dark").click();
      await settled();
      expect(page.getAttribute(THEME)).toBe("dark");
      expect([checkedOf(original), checkedOf(copy)]).toEqual([["dark"], ["dark"]]);
    });
  }

  it("stops following the page once removed, and catches up when it returns", async () => {
    const el = make(`<neuwo-theme-switch></neuwo-theme-switch>`);
    const parent = el.parentNode;
    el.remove();
    page.setAttribute(THEME, "light");
    await settled();
    expect(checkedOf(el)).toEqual(["dark"]);
    parent.append(el);
    expect(checkedOf(el)).toEqual(["light"]);
    page.setAttribute(THEME, "auto");
    await settled();
    expect(checkedOf(el)).toEqual(["auto"]);
  });
});
