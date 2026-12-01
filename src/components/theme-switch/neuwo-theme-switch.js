import { NeuwoElement, define } from "../../core/element.js";
import { themeSwitchTemplate } from "./theme-switch.template.js";

const THEME = "data-neuwo-theme";
const INPUTS = ":scope > .neuwo-theme-switch > .neuwo-theme-switch__input";

/**
 * @param {string | null} value
 * @returns {import("./theme-switch.template.js").Theme}
 */
const themeOf = (value) => (value === "light" || value === "auto" ? value : "dark");

/**
 * Theme switch: a pill of icon segments, Dark, Light and Auto, tied to the `data-neuwo-theme` attribute on `<html>`.
 * It shows the page's theme, Dark when the attribute is absent or unknown, and follows every later change to the
 * attribute, whoever makes it. A pick sets the attribute on `<html>` and fires `change`; storing the choice and
 * applying it before the first paint are the site's, for example with
 * `onchange="localStorage.setItem('neuwo-theme', this.value)"` and a head script. Served or React-rendered markup
 * shows the page's theme from the first frame, before the script runs, and the element writes nothing in its own
 * markup: native radios with no form owner carry the selection, so a site's form never submits or resets them. The
 * arrow keys move and pick as on any radio group, and Home and End pick the first and last segment. `no-auto` drops
 * the Auto segment; on a page set to `auto` such a switch shows no segment selected, and a pick sets `dark` or `light`.
 * `compact` shows one icon, the page's theme, in place of the pill: a click, or Space or Enter, moves to the next theme,
 * Dark, Light, Auto and round (Dark and Light with `no-auto`, from Light on a page set to `auto`), and the old icon
 * slides out as the new one slides in from the inline end; the hover title names the page's theme.
 *
 * @summary Neuwo theme switch. Public classes: `.neuwo-theme-switch` on the radiogroup pill, with `--no-auto`; `.neuwo-theme-switch__input` on each native radio, with `--dark`, `--light` and `--auto`; `.neuwo-theme-switch__indicator` on the sliding pill; `.neuwo-theme-switch__option` on each segment's `<label>`, with `--dark`, `--light` and `--auto`; `.neuwo-theme-switch__icon` on its icon and `.neuwo-theme-switch__label` on its visually hidden name.
 * @customElement neuwo-theme-switch
 * @attr {string} label - accessible name of the radiogroup (default Theme).
 * @attr {string} dark-label - name and hover title of the Dark segment (default Dark).
 * @attr {string} light-label - name and hover title of the Light segment (default Light).
 * @attr {string} auto-label - name and hover title of the Auto segment (default Auto).
 * @attr {boolean} no-auto - drop the Auto segment, for a site that offers only dark and light.
 * @attr {boolean} compact - one icon of the page's theme instead of the pill; a click, Space or Enter picks the next theme.
 * @fires {Event} change - the visitor picked a theme; read it from value
 * @cssprop --neuwo-color-blue - the sliding pill behind the selected segment; re-theme on :root.
 * @cssprop --neuwo-color-on-brand - the selected segment's icon, on the pill.
 * @cssprop --neuwo-color-text-muted - the other segments' icons.
 * @cssprop --neuwo-color-heading - a segment's icon on hover.
 * @cssprop --neuwo-pill-gap - the space between segments (default 0.125rem); set it on the pill's class after the library's stylesheet, since the pill declares it.
 */
export class NeuwoThemeSwitch extends NeuwoElement {
  static template = themeSwitchTemplate;
  static observedAttributes = ["label", "dark-label", "light-label", "auto-label", "no-auto", "compact"];

  /** @type {MutationObserver | null} */
  #observer = null;

  /**
   * The page's theme: the `data-neuwo-theme` attribute of `<html>`, `light` and `auto` as they are and anything
   * else, none included, `dark`. A pick changes it; set the attribute on `<html>` to change it from a script.
   * @returns {import("./theme-switch.template.js").Theme}
   */
  get value() {
    return themeOf(this.ownerDocument.documentElement.getAttribute(THEME));
  }

  get label() { return this.getAttribute("label") || "Theme"; }
  set label(value) {
    if (value == null || value === "") this.removeAttribute("label");
    else this.setAttribute("label", String(value));
  }
  get darkLabel() { return this.getAttribute("dark-label") || "Dark"; }
  set darkLabel(value) {
    if (value == null || value === "") this.removeAttribute("dark-label");
    else this.setAttribute("dark-label", String(value));
  }
  get lightLabel() { return this.getAttribute("light-label") || "Light"; }
  set lightLabel(value) {
    if (value == null || value === "") this.removeAttribute("light-label");
    else this.setAttribute("light-label", String(value));
  }
  get autoLabel() { return this.getAttribute("auto-label") || "Auto"; }
  set autoLabel(value) {
    if (value == null || value === "") this.removeAttribute("auto-label");
    else this.setAttribute("auto-label", String(value));
  }
  get noAuto() { return this.hasAttribute("no-auto"); }
  set noAuto(value) { this.toggleAttribute("no-auto", Boolean(value)); }
  get compact() { return this.hasAttribute("compact"); }
  set compact(value) { this.toggleAttribute("compact", Boolean(value)); }

  connect() {
    this.#sync();
    // A copy's checked radio joins the same-named group as it connects, unchecking the original's before the copy is renamed.
    for (const other of /** @type {Document | ShadowRoot} */ (this.getRootNode()).querySelectorAll("neuwo-theme-switch")) {
      if (other !== this && other instanceof NeuwoThemeSwitch) other.#sync();
    }
    this.#observer ??= new MutationObserver(this.#sync);
    this.#observer.observe(this.ownerDocument.documentElement, { attributes: true, attributeFilter: [THEME] });
    // React re-creates radios without telling the element, as when it adds the Auto segment back.
    this.#observer.observe(this, { childList: true, subtree: true });
    // Captured, so a radio's own input and change stop before a listener React put on the host hears them.
    this.addEventListener("input", this.#onPick, true);
    this.addEventListener("change", this.#onPick, true);
    this.addEventListener("keydown", this.#onKeydown);
    this.addEventListener("click", this.#onClick);
  }

  disconnect() {
    this.#observer?.disconnect();
    this.removeEventListener("input", this.#onPick, true);
    this.removeEventListener("change", this.#onPick, true);
    this.removeEventListener("keydown", this.#onKeydown);
    this.removeEventListener("click", this.#onClick);
  }

  updated() {
    this.#sync();
  }

  /** @returns {HTMLInputElement[]} */
  #inputs() {
    return Array.from(this.querySelectorAll(INPUTS));
  }

  /** @param {EventTarget | null} target */
  #inputOf(target) {
    return this.#inputs().find((input) => input === target);
  }

  #sync = () => {
    const value = this.value;
    for (const input of this.#inputs()) {
      const checked = input.value === value;
      if (input.checked !== checked) input.checked = checked;
    }
  };

  /** @param {Event} event */
  #onPick = (event) => {
    const input = this.#inputOf(event.target);
    if (!input) return;
    event.stopPropagation();
    if (event.type !== "change") return;
    const root = this.ownerDocument.documentElement;
    if (root.getAttribute(THEME) !== input.value) root.setAttribute(THEME, input.value);
    this.dispatchEvent(new Event("change", { bubbles: true }));
  };

  /** The radio after the checked one, round the cycle; nothing checked counts as Dark. */
  #next() {
    const inputs = this.#inputs();
    return inputs[(Math.max(0, inputs.findIndex((input) => input.checked)) + 1) % inputs.length];
  }

  /**
   * A compact switch shows only the page's theme, whose label takes the pointer so its title names it; a click there
   * moves on instead of re-picking it.
   * @param {MouseEvent} event
   */
  #onClick = (event) => {
    if (!this.compact || !(event.target instanceof Element)) return;
    const label = event.target.closest("label");
    if (!label || !this.contains(label)) return;
    event.preventDefault();
    this.#next()?.click();
  };

  /** @param {KeyboardEvent} event */
  #onKeydown = (event) => {
    if (!this.#inputOf(event.target)) return;
    const inputs = this.#inputs();
    let next;
    if (event.key === "Home") next = inputs[0];
    else if (event.key === "End") next = inputs[inputs.length - 1];
    else if ((event.key === " " || event.key === "Enter") && this.compact) next = this.#next();
    if (!next) return;
    event.preventDefault();
    next.focus();
    next.click();
  };
}

define("neuwo-theme-switch", NeuwoThemeSwitch);
