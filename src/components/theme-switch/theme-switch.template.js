import { h, has } from "../../core/template.js";

/** @typedef {"dark" | "light" | "auto"} Theme */

/** @type {Record<Theme, string>} */
const NAMES = { dark: "Dark", light: "Light", auto: "Auto" };

/**
 * The theme switch: a radiogroup of one radio per theme, the sliding pill, then one label per radio holding its icon
 * and its visually hidden name. `compact` drops the sliding pill, and the recipe stacks the labels in one cell. Every radio's name and form are the group's id: the group is no form, so the radios
 * have no form owner and a site's form never submits or resets them. No radio is checked in the markup: the selected
 * look is CSS keyed on the page's `data-neuwo-theme` until the element runs, and on the checked radio after.
 * @param {Record<string, string>} attrs
 * @param {import("../../core/template.js").TemplateContext} ctx
 * @returns {import("../../core/template.js").TemplateNode}
 */
export function themeSwitchTemplate(attrs, ctx) {
  const noAuto = has(attrs, "no-auto");
  const compact = has(attrs, "compact");
  /** @type {Theme[]} */
  const themes = noAuto ? ["dark", "light"] : ["dark", "light", "auto"];
  /** @param {Theme} theme */
  const nameOf = (theme) => attrs[`${theme}-label`] || NAMES[theme];
  const group = ctx.id("group");
  return h(
    "div",
    {
      class: ["neuwo-theme-switch", noAuto && "neuwo-theme-switch--no-auto", compact && "neuwo-theme-switch--compact"].filter(Boolean).join(" "),
      id: group,
      role: "radiogroup",
      "aria-label": attrs.label || "Theme",
    },
    themes.map((theme) =>
      h("input", {
        class: `neuwo-theme-switch__input neuwo-theme-switch__input--${theme}`,
        type: "radio",
        id: ctx.id(theme),
        name: group,
        value: theme,
        form: group,
      }),
    ),
    compact ? null : h("span", { class: "neuwo-theme-switch__indicator", "aria-hidden": "true" }),
    themes.map((theme) =>
      h(
        "label",
        { class: `neuwo-theme-switch__option neuwo-theme-switch__option--${theme}`, for: ctx.id(theme), title: nameOf(theme) },
        h("span", { class: "neuwo-theme-switch__icon", "aria-hidden": "true" }),
        h("span", { class: "neuwo-theme-switch__label" }, nameOf(theme)),
      ),
    ),
  );
}
