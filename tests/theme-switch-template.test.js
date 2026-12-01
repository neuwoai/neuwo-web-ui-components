import { describe, expect, it } from "vitest";
import { themeSwitchTemplate } from "../src/components/theme-switch/theme-switch.template.js";
import { templates } from "../src/templates.js";

const ctx = { id: (suffix) => `c-${suffix}`, children: [], within: null };
const isNode = (child) => typeof child === "object" && "tag" in child;
const classesOf = (node) => String(node.props.class ?? "").split(" ").filter(Boolean);

function all(node, out = []) {
  out.push(node);
  for (const child of node.children.filter(isNode)) all(child, out);
  return out;
}

const render = (attrs = {}) => themeSwitchTemplate(attrs, ctx);
const inputsOf = (root) => root.children.filter((child) => isNode(child) && child.tag === "input");
const labelsOf = (root) => root.children.filter((child) => isNode(child) && child.tag === "label");
const textOf = (node) => node.children.map((child) => (typeof child === "string" ? child : isNode(child) ? textOf(child) : "")).join("");
const nameOf = (label) => textOf(label.children.find((child) => isNode(child) && classesOf(child).includes("neuwo-theme-switch__label")));

describe("themeSwitchTemplate()", () => {
  it("is registered under its tag", () => {
    expect(templates["neuwo-theme-switch"]).toBe(themeSwitchTemplate);
  });

  it("renders a radiogroup named Theme holding the inputs, then the indicator, then the labels", () => {
    const root = render();
    expect(root.tag).toBe("div");
    expect(root.props).toEqual({ class: "neuwo-theme-switch", id: "c-group", role: "radiogroup", "aria-label": "Theme" });
    expect(root.children.map((child) => `${child.tag}.${classesOf(child)[0]}`)).toEqual([
      "input.neuwo-theme-switch__input",
      "input.neuwo-theme-switch__input",
      "input.neuwo-theme-switch__input",
      "span.neuwo-theme-switch__indicator",
      "label.neuwo-theme-switch__option",
      "label.neuwo-theme-switch__option",
      "label.neuwo-theme-switch__option",
    ]);
    expect(root.children[3]).toEqual({ tag: "span", props: { class: "neuwo-theme-switch__indicator", "aria-hidden": "true" }, children: [] });
  });

  it("renders three radios in the order dark, light, auto, sharing one name, each with its own id", () => {
    const inputs = inputsOf(render());
    expect(inputs.map((input) => input.props.value)).toEqual(["dark", "light", "auto"]);
    expect(inputs.map((input) => input.props.type)).toEqual(["radio", "radio", "radio"]);
    expect(inputs.map((input) => classesOf(input))).toEqual([
      ["neuwo-theme-switch__input", "neuwo-theme-switch__input--dark"],
      ["neuwo-theme-switch__input", "neuwo-theme-switch__input--light"],
      ["neuwo-theme-switch__input", "neuwo-theme-switch__input--auto"],
    ]);
    expect(new Set(inputs.map((input) => input.props.name)).size).toBe(1);
    expect(inputs[0].props.name).toBe("c-group");
    const ids = inputs.map((input) => input.props.id);
    expect(new Set(ids).size).toBe(3);
    expect(ids).toEqual(["c-dark", "c-light", "c-auto"]);
  });

  it("points each label at its own input", () => {
    const root = render();
    expect(labelsOf(root).map((label) => label.props.for)).toEqual(inputsOf(root).map((input) => input.props.id));
    expect(labelsOf(root).map((label) => classesOf(label))).toEqual([
      ["neuwo-theme-switch__option", "neuwo-theme-switch__option--dark"],
      ["neuwo-theme-switch__option", "neuwo-theme-switch__option--light"],
      ["neuwo-theme-switch__option", "neuwo-theme-switch__option--auto"],
    ]);
  });

  it("names the group, which is no form, as every radio's name and form, so the radios have no form owner", () => {
    for (const attrs of [{}, { "no-auto": "" }]) {
      const root = render(attrs);
      expect(root.tag).toBe("div");
      expect(root.props.id).toBe("c-group");
      for (const input of inputsOf(root)) expect([input.props.name, input.props.form]).toEqual(["c-group", "c-group"]);
    }
  });

  it("checks no input and sets no checked attribute anywhere", () => {
    for (const attrs of [{}, { "no-auto": "" }, { "dark-label": "Tumma" }]) {
      for (const node of all(render(attrs))) expect(node.props, `<${node.tag}>`).not.toHaveProperty("checked");
    }
  });

  it("names the segments Dark, Light and Auto by default, in the visually hidden label text and the title", () => {
    const labels = labelsOf(render());
    expect(labels.map((label) => label.props.title)).toEqual(["Dark", "Light", "Auto"]);
    expect(labels.map(nameOf)).toEqual(["Dark", "Light", "Auto"]);
    expect(labels[0].children).toEqual([
      { tag: "span", props: { class: "neuwo-theme-switch__icon", "aria-hidden": "true" }, children: [] },
      { tag: "span", props: { class: "neuwo-theme-switch__label" }, children: ["Dark"] },
    ]);
  });

  it("carries the renamed group and segment names", () => {
    const root = render({ label: "Teema", "dark-label": "Tumma", "light-label": "Vaalea", "auto-label": "Automaattinen" });
    expect(root.props["aria-label"]).toBe("Teema");
    expect(labelsOf(root).map((label) => label.props.title)).toEqual(["Tumma", "Vaalea", "Automaattinen"]);
    expect(labelsOf(root).map(nameOf)).toEqual(["Tumma", "Vaalea", "Automaattinen"]);
  });

  it("falls back to the default names for empty values", () => {
    const root = render({ label: "", "dark-label": "" });
    expect(root.props["aria-label"]).toBe("Theme");
    expect(labelsOf(root)[0].props.title).toBe("Dark");
  });

  it("marks the root compact and renders no sliding pill, keeping every radio and label", () => {
    const root = render({ compact: "" });
    expect(classesOf(root)).toEqual(["neuwo-theme-switch", "neuwo-theme-switch--compact"]);
    expect(all(root).some((node) => classesOf(node).includes("neuwo-theme-switch__indicator"))).toBe(false);
    expect(inputsOf(root).map((input) => input.props.value)).toEqual(["dark", "light", "auto"]);
    expect(labelsOf(root).map(nameOf)).toEqual(["Dark", "Light", "Auto"]);
    expect(classesOf(render({ compact: "", "no-auto": "" }))).toEqual(["neuwo-theme-switch", "neuwo-theme-switch--no-auto", "neuwo-theme-switch--compact"]);
  });

  it("drops every auto part with no-auto and marks the root", () => {
    const root = render({ "no-auto": "" });
    expect(classesOf(root)).toEqual(["neuwo-theme-switch", "neuwo-theme-switch--no-auto"]);
    expect(inputsOf(root).map((input) => input.props.value)).toEqual(["dark", "light"]);
    expect(labelsOf(root).map(nameOf)).toEqual(["Dark", "Light"]);
    expect(all(root).some((node) => classesOf(node).some((name) => name.endsWith("--auto")))).toBe(false);
  });
});
