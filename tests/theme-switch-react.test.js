import { afterEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import "../src/index.js";
import { jsx } from "../src/react/jsx-runtime.js";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const THEME = "data-neuwo-theme";
const page = document.documentElement;

const cleanup = [];
afterEach(() => {
  while (cleanup.length) cleanup.pop()();
  page.removeAttribute(THEME);
  vi.restoreAllMocks();
});

function attach(node) {
  document.body.appendChild(node);
  cleanup.push(() => node.remove());
  return node;
}

// Synchronous act() and microtasks only: happy-dom holds an observer's callback in a WeakRef, which a GC between tasks drops.
async function settled() {
  for (let turn = 0; turn < 3; turn++) await Promise.resolve();
}

function watch(target) {
  const records = [];
  const observer = new MutationObserver((list) => records.push(...list));
  observer.observe(target, { subtree: true, childList: true, attributes: true, attributeOldValue: true, characterData: true });
  cleanup.push(() => observer.disconnect());
  return () => {
    records.push(...observer.takeRecords());
    return records.splice(0);
  };
}

/** @param {unknown} element */
function render(element) {
  const container = attach(document.createElement("div"));
  const root = createRoot(container);
  cleanup.push(() => act(() => root.unmount()));
  act(() => root.render(element));
  return { container, host: container.querySelector("neuwo-theme-switch") };
}

/** @param {MutationRecord} record */
const changes = (record) => record.type !== "attributes" || record.oldValue !== /** @type {Element} */ (record.target).getAttribute(/** @type {string} */ (record.attributeName));

const inputsOf = (host) => Array.from(host.querySelectorAll(".neuwo-theme-switch__input"));
const labelOf = (host, theme) => host.querySelector(`.neuwo-theme-switch__option--${theme}`);
const checkedOf = (host) => inputsOf(host).filter((input) => input.checked).map((input) => input.value);

describe("<neuwo-theme-switch> under React", () => {
  it("checks the input <html> names and follows a change to it, writing nothing in the markup React rendered", async () => {
    const errors = vi.spyOn(console, "error");
    page.setAttribute(THEME, "light");
    const { host } = render(jsx("neuwo-theme-switch", {}));
    expect(checkedOf(host)).toEqual(["light"]);
    const records = watch(host);
    page.setAttribute(THEME, "auto");
    await settled();
    expect(checkedOf(host)).toEqual(["auto"]);
    page.removeAttribute(THEME);
    await settled();
    expect(checkedOf(host)).toEqual(["dark"]);
    expect(records()).toEqual([]);
    expect(errors).not.toHaveBeenCalled();
  });

  it("checks a radio React re-creates, such as the Auto segment back on a page set to auto, by property, never the attribute", async () => {
    const errors = vi.spyOn(console, "error");
    page.setAttribute(THEME, "auto");
    const container = attach(document.createElement("div"));
    const root = createRoot(container);
    cleanup.push(() => act(() => root.unmount()));
    act(() => root.render(jsx("neuwo-theme-switch", { "no-auto": true })));
    const host = container.querySelector("neuwo-theme-switch");
    expect(checkedOf(host)).toEqual([]);
    act(() => root.render(jsx("neuwo-theme-switch", {})));
    await settled();
    expect(inputsOf(host).map((input) => input.value)).toEqual(["dark", "light", "auto"]);
    expect(checkedOf(host)).toEqual(["auto"]);
    const records = watch(host);
    act(() => root.render(jsx("neuwo-theme-switch", { "no-auto": true })));
    act(() => root.render(jsx("neuwo-theme-switch", {})));
    await settled();
    expect(checkedOf(host)).toEqual(["auto"]);
    expect(records().filter((record) => record.type === "attributes" && record.attributeName === "checked")).toEqual([]);
    expect(errors).not.toHaveBeenCalled();
  });

  it("hands onchange the host's event once per pick, never a radio's", () => {
    const errors = vi.spyOn(console, "error");
    const seen = [];
    const { host } = render(jsx("neuwo-theme-switch", { "no-auto": true, onchange: (event) => void seen.push([event.type, event.target, event.currentTarget.value]) }));
    expect(inputsOf(host).map((input) => input.value)).toEqual(["dark", "light"]);
    act(() => labelOf(host, "light").click());
    expect(seen).toEqual([["change", host, "light"]]);
    expect(page.getAttribute(THEME)).toBe("light");
    expect(checkedOf(host)).toEqual(["light"]);
    expect(errors).not.toHaveBeenCalled();
  });

  it("hydrates server markup with no warning, and the element writes nothing", async () => {
    const errors = vi.spyOn(console, "error");
    page.setAttribute(THEME, "light");
    const tree = () => jsx("neuwo-theme-switch", { "dark-label": "Tumma" });
    const parsed = document.createElement("div");
    parsed.innerHTML = renderToString(tree());
    const container = attach(document.createElement("div"));
    const records = watch(container);
    container.append(...parsed.childNodes);
    const host = container.querySelector("neuwo-theme-switch");
    expect(checkedOf(host)).toEqual(["light"]);
    const recoverable = [];
    let root;
    act(() => {
      root = hydrateRoot(container, tree(), { onRecoverableError: (thrown) => void recoverable.push(String(thrown?.message ?? thrown)) });
    });
    cleanup.push(() => act(() => root.unmount()));
    await settled();
    expect(recoverable).toEqual([]);
    expect(container.querySelector("neuwo-theme-switch")).toBe(host);
    expect(checkedOf(host)).toEqual(["light"]);
    // React's own setup of each input on hydration sets its type, value and name again, to the values they had.
    expect(records().filter((record) => changes(record) && record.target !== container)).toEqual([]);
    expect(errors).not.toHaveBeenCalled();
  });
});
