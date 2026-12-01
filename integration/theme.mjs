import { UnsupportedOperation } from "puppeteer-core";
import { VIEWPORT, inTab, layoutShift, poll, ready } from "./checks.mjs";

/** @typedef {import("./checks.mjs").CheckResult} CheckResult */
/**
 * @template T
 * @typedef {import("./checks.mjs").Reading<T>} Reading
 */
/** @typedef {number[]} Pixel red, green, blue and alpha, each 0 to 255 */
/** @typedef {"dark" | "light" | "auto"} Theme */

const NAVIGATION_TIMEOUT = 60_000;
const FRAME_LIMIT = 600;
const DARK_BODY = [8, 13, 26];
const LIGHT_BODY = [247, 249, 253];
const LIGHT_SURFACE = [255, 255, 255];
const DARK_SURFACE = [11, 17, 32];
const FOLLOWING = 3;
const BRAND_BLUE = [10, 165, 195];
/** @type {Record<Theme, string>} */
const NAMES = { dark: "Dark", light: "Light", auto: "Auto" };
const SWITCH = "neuwo-theme-switch";
const EXPORT_TRIGGER = 'button[popovertarget="export-panel"]';

/** Everything the theme checks read off a page, its iframes included, with each colour painted to sRGB. */
function readTheme() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  // Computed oklch() and light-dark() colours serialise as oklch() or color(), so a canvas turns them into sRGB.
  const paint = (element) => {
    if (!element) return null;
    context.clearRect(0, 0, 1, 1);
    // A colour the canvas cannot parse leaves fillStyle as it was, which would read back the previous colour.
    context.fillStyle = "transparent";
    context.fillStyle = element.ownerDocument.defaultView.getComputedStyle(element).backgroundColor;
    context.fillRect(0, 0, 1, 1);
    return Array.from(context.getImageData(0, 0, 1, 1).data);
  };
  const box = (element) => {
    const rect = element?.getBoundingClientRect();
    return rect?.width && rect.height ? { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom } : null;
  };
  const frame = (iframe) => ({
    src: iframe.getAttribute("src"),
    theme: iframe.contentDocument?.documentElement.getAttribute("data-neuwo-theme") ?? null,
    body: paint(iframe.contentDocument?.body),
  });
  const root = document.documentElement;
  const host = document.querySelector("neuwo-theme-switch");
  const indicator = host?.querySelector(".neuwo-theme-switch__indicator");
  const menu = document.getElementById("export-panel");
  let stored = null;
  try {
    stored = localStorage.getItem("neuwo-theme");
  } catch {}
  return {
    theme: root.getAttribute("data-neuwo-theme"),
    body: paint(document.body),
    styled: getComputedStyle(root).getPropertyValue("--neuwo-color-body-bg") !== "",
    prefersDark: matchMedia("(prefers-color-scheme: dark)").matches,
    stored,
    indicator: indicator ? { background: paint(indicator), box: box(indicator), light: box(host.querySelector(".neuwo-theme-switch__option--light")) } : null,
    follow: Array.from(document.querySelectorAll('iframe[src="iframes/sidebar.html"], iframe[src="iframes/menu-narrow.html"]'), frame),
    pinned: Array.from(document.querySelectorAll('iframe[src^="iframes/themes.html"]'), frame),
    menu: menu ? { open: menu.matches(":popover-open"), background: paint(menu) } : null,
  };
}

/** @typedef {ReturnType<typeof readTheme>} ThemeState */

/**
 * Records `read()` at each animation frame from the first, until the theme switch shows or `limit` frames have passed.
 * @param {() => ThemeState} read
 * @param {number} limit
 */
function recordFrames(read, limit) {
  const record = { frames: [], done: false };
  Object.defineProperty(window, "__neuwoThemeFrames", { value: record });
  let count = 0;
  const step = () => {
    count++;
    if (document.body) record.frames.push(read());
    record.done = count >= limit || Boolean(record.frames.at(-1)?.indicator?.box);
    if (!record.done) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

function storeLight() {
  try {
    localStorage.setItem("neuwo-theme", "light");
  } catch {}
}

/** @param {Pixel | null} pixel */
const css = (pixel) => {
  if (!pixel) return "nothing";
  const [red, green, blue, alpha] = pixel;
  return alpha === 255 ? `rgb(${red}, ${green}, ${blue})` : `rgba(${red}, ${green}, ${blue}, ${Math.round((alpha / 255) * 100) / 100})`;
};

/**
 * @param {Pixel | null | undefined} pixel
 * @param {number[]} rgb
 */
const near = (pixel, rgb) => Boolean(pixel) && pixel[3] === 255 && rgb.every((channel, index) => Math.abs(pixel[index] - channel) <= 1);

/** @param {string | null} theme */
const attribute = (theme) => (theme === null ? "no data-neuwo-theme" : `data-neuwo-theme="${theme}"`);

/** @param {ThemeState} state */
const describePage = (state) => `<html> has ${attribute(state.theme)}, the body is ${css(state.body)}`;

/** @param {ThemeState} state */
const describeSwitchBox = (state) => {
  if (!state.indicator) return "the theme switch is not in the page";
  if (!state.indicator.light) return `the theme switch measures 0 by 0 at ${VIEWPORT.width}px`;
  return state.indicator.box ? "the theme switch shows" : "the theme switch shows no selected segment";
};

/** @param {{ src: string | null, theme: string | null, body: Pixel | null }[]} frames */
const describeFrames = (frames) => frames.map((frame) => `${frame.src} has ${attribute(frame.theme)} and the body ${css(frame.body)}`).join("; ") || "no such iframe";

/** @type {Reading<ThemeState>} */
const PAGE = { read: readTheme, describe: describePage };
/** @type {Reading<ThemeState>} */
const SHOWN = { read: readTheme, describe: (state) => `${describePage(state)}; ${describeSwitchBox(state)}` };
/** @type {Reading<ThemeState>} */
const FOLLOW = { read: readTheme, describe: (state) => `${describePage(state)}; ${describeFrames(state.follow)}` };
/** @type {Reading<ThemeState>} */
const PINNED = { read: readTheme, describe: (state) => `${describePage(state)}; ${describeFrames(state.pinned)}` };
/** @type {Reading<ThemeState>} */
const MENU = {
  read: readTheme,
  describe: (state) => `${describePage(state)}; the export menu is ${state.menu ? `${state.menu.open ? "open" : "closed"} with the background ${css(state.menu.background)}` : "missing"}`,
};

/**
 * The top switch's place after its indicator stops moving: the page's theme, the focused radio, the labels the
 * indicator sits under and the labels from left to right.
 */
async function readSwitch() {
  const host = document.querySelector("neuwo-theme-switch");
  const indicator = host.querySelector(".neuwo-theme-switch__indicator");
  // Headless Chromium advances a transition only while it produces frames, so request them until it ends.
  for (let count = 0; count < 120 && indicator.getAnimations().length > 0; count++) await new Promise((resolve) => requestAnimationFrame(resolve));
  const centre = (element) => {
    const { left, right, top, bottom } = element.getBoundingClientRect();
    return { x: (left + right) / 2, y: (top + bottom) / 2 };
  };
  const at = centre(indicator);
  const labels = Array.from(host.querySelectorAll(".neuwo-theme-switch__option"), (label) => ({ value: label.control?.value ?? null, ...centre(label) }));
  const focused = document.activeElement;
  return {
    theme: document.documentElement.getAttribute("data-neuwo-theme"),
    focused: focused?.localName === "input" && host.contains(focused) ? focused.value : (focused?.localName ?? null),
    under: labels.filter((label) => Math.abs(label.x - at.x) <= 1 && Math.abs(label.y - at.y) <= 1).map((label) => label.value),
    order: [...labels].sort((first, second) => first.x - second.x).map((label) => label.value),
    moving: indicator.getAnimations().length > 0,
  };
}

/** @typedef {Awaited<ReturnType<typeof readSwitch>>} SwitchState */

/** @param {SwitchState} state */
const describeSwitch = (state) =>
  `<html> has ${attribute(state.theme)}, focus on ${state.focused ?? "nothing"}, the indicator ${state.moving ? "still moving" : "at rest"} under ${state.under.join(", ") || "no label"}, the labels ${state.order.join(", ")} from left to right`;

/** @type {Reading<SwitchState>} */
const SWITCH_STATE = { read: readSwitch, describe: describeSwitch };

/** @param {Theme} value */
const option = (value) => `${SWITCH} .neuwo-theme-switch__option--${value}`;

/**
 * Emulates the OS colour preference, which only Chromium can do here.
 * @param {import("puppeteer-core").Page} page
 * @param {"light" | "dark"} value
 */
const prefer = (page, value) => page.emulateMediaFeatures([{ name: "prefers-color-scheme", value }]);

function reset() {
  const root = document.documentElement;
  root.removeAttribute("data-neuwo-theme");
  root.removeAttribute("dir");
  const menu = document.getElementById("export-panel");
  if (menu?.matches(":popover-open")) menu.hidePopover();
}

/**
 * Runs `steps`, n/a where the browser cannot take one, and leaves the demo dark, left to right, with no emulated
 * preference and the export menu closed.
 * @param {import("puppeteer-core").Page} page
 * @param {string} check
 * @param {() => Promise<string | Omit<CheckResult, "check">>} steps
 * @returns {Promise<CheckResult>}
 */
async function run(page, check, steps) {
  try {
    await page.evaluate(reset);
    const outcome = await steps();
    return { check, ...(typeof outcome === "string" ? { status: "pass", detail: outcome } : outcome) };
  } catch (error) {
    if (error instanceof UnsupportedOperation) return { check, status: "n/a", detail: error.message };
    return { check, status: "fail", detail: error.message };
  } finally {
    await page.evaluate(reset).catch(() => {});
    await page.emulateMediaFeatures([]).catch(() => {});
  }
}

/**
 * Clicks each segment of the top switch in turn, Light and Auto under an emulated dark preference where the browser
 * can emulate one, so Light must win over the preference, and reads the attribute and the body.
 * @param {import("puppeteer-core").Page} page
 */
async function values(page) {
  const start = await poll(page, "with no pick", PAGE, (state) => state.theme === null && near(state.body, DARK_BODY));
  const said = [`with no pick ${describePage(start)}`];
  for (const value of /** @type {Theme[]} */ (["light", "auto", "dark"])) {
    let expected = value === "light" ? LIGHT_BODY : DARK_BODY;
    let preference = "";
    if (value !== "dark") {
      try {
        await prefer(page, "dark");
        preference = " under an emulated dark preference";
      } catch (error) {
        if (!(error instanceof UnsupportedOperation)) throw error;
        const { prefersDark } = await page.evaluate(readTheme);
        if (value === "auto") expected = prefersDark ? DARK_BODY : LIGHT_BODY;
        preference = ` under the browser's own ${prefersDark ? "dark" : "light"} preference, which it cannot emulate`;
      }
    }
    await page.click(option(value));
    const after = await poll(page, `a click on ${NAMES[value]}${preference}`, PAGE, (state) => state.theme === value && near(state.body, expected));
    said.push(`a click on ${NAMES[value]}${preference}: ${describePage(after)}`);
  }
  return said.join("; ");
}

/**
 * Picks Auto, then flips the emulated preference to light and back to dark, reading the body each time, in the same
 * document.
 * @param {import("puppeteer-core").Page} page
 */
async function auto(page) {
  try {
    await prefer(page, "dark");
  } catch (error) {
    if (error instanceof UnsupportedOperation) return { status: "n/a", detail: `cannot emulate prefers-color-scheme: ${error.message}` };
    throw error;
  }
  await page.evaluate(() => (window.__neuwoStay = true));
  await page.click(option("auto"));
  await poll(page, "a click on Auto under a dark preference", PAGE, (state) => state.theme === "auto" && near(state.body, DARK_BODY));
  await prefer(page, "light");
  const light = await poll(page, "Auto with the preference turned light", PAGE, (state) => state.theme === "auto" && near(state.body, LIGHT_BODY));
  await prefer(page, "dark");
  const dark = await poll(page, "Auto with the preference turned dark again", PAGE, (state) => state.theme === "auto" && near(state.body, DARK_BODY));
  if (!(await page.evaluate(() => window.__neuwoStay === true))) throw new Error("the page loaded a new document while the preference changed");
  return `with Auto picked, a light preference made the body ${css(light.body)} and a dark one ${css(dark.body)}, in the same document`;
}

/**
 * Clicks each segment of the top switch and reads the pinned Themes iframes once the page has the pick.
 * @param {import("puppeteer-core").Page} page
 */
async function pinned(page) {
  const steady = (state) =>
    state.pinned.length === 2 &&
    state.pinned.every((frame) => {
      const pin = new URLSearchParams(frame.src.split("?")[1]).get("theme");
      return frame.theme === pin && near(frame.body, pin === "light" ? LIGHT_BODY : DARK_BODY);
    });
  const start = await poll(page, "with no pick", PINNED, (state) => state.theme === null && steady(state));
  for (const value of /** @type {Theme[]} */ (["light", "auto", "dark"])) {
    await page.click(option(value));
    await poll(page, `a click on ${NAMES[value]}`, PINNED, (state) => state.theme === value && steady(state));
  }
  return `through no pick and a click on Light, Auto and Dark, ${describeFrames(start.pinned)}`;
}

/**
 * Clicks each segment of the top switch and reads the sidebar and menu iframes the demo mirrors its attribute onto.
 * @param {import("puppeteer-core").Page} page
 */
async function follow(page) {
  const same = (state) => state.follow.length === FOLLOWING && state.follow.every((frame) => frame.theme === state.theme && near(frame.body, state.body.slice(0, 3)));
  const start = await poll(page, "with no pick", FOLLOW, (state) => state.theme === null && same(state));
  const said = [];
  for (const value of /** @type {Theme[]} */ (["light", "auto", "dark"])) {
    await page.click(option(value));
    const after = await poll(page, `a click on ${NAMES[value]}`, FOLLOW, (state) => state.theme === value && same(state));
    said.push(`${NAMES[value]} reached all ${after.follow.length}, each body ${css(after.follow[0].body)}`);
  }
  return `with no pick the ${start.follow.length} sidebar and menu iframes have no attribute; ${said.join("; ")}`;
}

/**
 * Picks Light, then Dark, and each time opens the export menu, whose panel is in the top layer.
 * @param {import("puppeteer-core").Page} page
 */
async function popup(page) {
  const said = [];
  for (const [value, body, surface] of /** @type {[Theme, number[], number[]][]} */ ([["light", LIGHT_BODY, LIGHT_SURFACE], ["dark", DARK_BODY, DARK_SURFACE]])) {
    await page.click(option(value));
    await poll(page, `a click on ${NAMES[value]}`, PAGE, (state) => state.theme === value && near(state.body, body));
    await page.click(EXPORT_TRIGGER);
    const open = await poll(page, `a click on the first Export button in ${value}`, MENU, (state) => Boolean(state.menu?.open) && near(state.menu.background, surface));
    said.push(`in ${value}, the first Export button opened the menu in the top layer with the background ${css(open.menu.background)}`);
    await page.evaluate(() => document.getElementById("export-panel")?.hidePopover());
    await poll(page, `the menu closed in ${value}`, MENU, (state) => state.menu?.open === false);
  }
  return said.join("; ");
}

/**
 * The page's theme and the segment whose icon the compact switch `selector` shows, once its icons stop moving.
 * @param {string} selector
 */
async function readCompact(selector) {
  const host = document.querySelector(selector);
  const icons = Array.from(host?.querySelectorAll(".neuwo-theme-switch__icon") ?? []);
  // Headless Chromium advances a transition only while it produces frames, so request them until it ends.
  for (let count = 0; count < 120 && icons.some((icon) => icon.getAnimations().length > 0); count++) await new Promise((resolve) => requestAnimationFrame(resolve));
  const shown = icons.filter((icon) => getComputedStyle(icon).opacity === "1").map((icon) => /** @type {HTMLInputElement | null} */ (icon.closest("label"))?.control?.value ?? null);
  return { theme: document.documentElement.getAttribute("data-neuwo-theme"), shown, found: Boolean(host) };
}

/** @typedef {Awaited<ReturnType<typeof readCompact>>} CompactState */

/**
 * @param {string} selector
 * @returns {Reading<CompactState>}
 */
const COMPACT = (selector) => ({
  read: readCompact,
  args: [selector],
  describe: (state) => (state.found ? `<html> has ${attribute(state.theme)}, the compact switch shows ${state.shown.join(", ") || "no icon"}` : `no ${selector} in the page`),
});

/**
 * Clicks the three-theme compact switch three times and the two-theme one three times, each click reading the page's
 * theme and the one icon the switch shows.
 * @param {import("puppeteer-core").Page} page
 */
async function compact(page) {
  const said = [];
  for (const [selector, expected] of /** @type {[string, Theme[]][]} */ ([
    [`${SWITCH}[compact]:not([no-auto])`, ["light", "auto", "dark"]],
    [`${SWITCH}[compact][no-auto]`, ["light", "dark", "light"]],
  ])) {
    await poll(page, `${selector} with no pick`, COMPACT(selector), (state) => state.theme === null && state.shown.join() === "dark");
    for (const value of expected) {
      await page.click(selector);
      await poll(page, `a click on ${selector}`, COMPACT(selector), (state) => state.theme === value && state.shown.join() === value);
    }
    await page.evaluate(reset);
    said.push(`${selector} showed Dark, and each click moved it and the page to ${expected.map((value) => NAMES[value]).join(", ")}, one icon at a time`);
  }
  return said.join("; ");
}

const KEYS = /** @type {[string, Theme][]} */ ([
  ["End", "auto"],
  ["Home", "dark"],
  ["ArrowDown", "light"],
]);

/**
 * In a new tab, loads the demo once in each direction, sets Light on `<html>`, checks the labels run Dark, Light, Auto
 * from left to right, mirrored right to left, and tabs to the switch from a button put just before it, then presses
 * End, Home and ArrowDown, each time reading the attribute, the focus and the label the settled indicator sits under.
 * @param {import("puppeteer-core").Page} page
 */
function keys(page) {
  return inTab(page, "themeKeys", async (tab) => {
    await tab.setViewport(VIEWPORT);
    const said = [];
    for (const dir of ["ltr", "rtl"]) {
      await tab.goto(page.url(), { waitUntil: "load", timeout: NAVIGATION_TIMEOUT });
      await tab.evaluate(async (tag, rtl) => {
        await customElements.whenDefined(tag);
        if (rtl) document.documentElement.dir = "rtl";
        document.documentElement.setAttribute("data-neuwo-theme", "light");
      }, SWITCH, dir === "rtl");
      const order = dir === "rtl" ? "auto, light, dark" : "dark, light, auto";
      const start = await poll(tab, `${dir}: Light set on <html>`, SWITCH_STATE, (state) => state.theme === "light" && state.under.includes("light") && !state.moving && state.order.join(", ") === order);
      await tab.evaluate((tag) => {
        const before = document.createElement("button");
        before.id = "neuwo-theme-keys-start";
        document.querySelector(tag)?.before(before);
        before.focus();
      }, SWITCH);
      await tab.keyboard.press("Tab");
      await tab.evaluate(() => document.getElementById("neuwo-theme-keys-start")?.remove());
      await poll(tab, `${dir}: Tab from a button just before the switch`, SWITCH_STATE, (state) => state.focused === "light");
      const moves = [];
      for (const [key, value] of KEYS) {
        await tab.keyboard.press(key);
        await poll(tab, `${dir}: ${key}`, SWITCH_STATE, (state) => state.theme === value && state.focused === value && state.under.includes(value) && !state.moving);
        moves.push(`${key} ${NAMES[value]}`);
      }
      said.push(`${dir}, labels ${start.order.join(", ")} from left to right: Tab from just before the switch focused Light, then ${moves.join(", ")}, each setting the attribute with the indicator under the picked label`);
    }
    return said.join("; ");
  });
}

/**
 * The theme checks for `demo/index.html`: each segment of the top switch sets the attribute and the page's colours,
 * Light wins over a dark preference, Auto follows the emulated preference without a reload, the pinned Themes iframes
 * never move, the three sidebar and menu iframes follow every pick, a menu opened in light or dark paints that
 * theme's surface, a compact switch moves to the next theme on each click showing one icon, and the keyboard picks in
 * either direction with the indicator under the picked label.
 * @param {import("puppeteer-core").Page} page
 * @returns {Promise<CheckResult[]>}
 */
export async function checkTheme(page) {
  await page.evaluate((tag) => customElements.whenDefined(tag), SWITCH);
  return [
    await run(page, "themeValues", () => values(page)),
    await run(page, "themeAuto", () => auto(page)),
    await run(page, "themePinned", () => pinned(page)),
    await run(page, "themeFollow", () => follow(page)),
    await run(page, "themePopup", () => popup(page)),
    await run(page, "themeCompact", () => compact(page)),
    await keys(page),
  ];
}

/**
 * Judges the frames a page recorded from its first: each has `<html>` set to light and the light body, and the
 * switch, from the first frame it shows in, has the brand blue indicator under Light. Where the site's stylesheet
 * arrives from script, frames before it applies are unstyled; the check is then n/a, but still fails on a dark frame.
 * @param {ThemeState[]} frames
 * @param {boolean} cssFromScript
 * @returns {Omit<CheckResult, "check">}
 */
function judgeFrames(frames, cssFromScript) {
  if (!frames.length) throw new Error("no frame with a body was recorded");
  const shown = frames.findIndex((frame) => frame.indicator?.box);
  for (const [index, frame] of (shown === -1 ? frames : frames.slice(0, shown + 1)).entries()) {
    if (frame.theme === "light" && (frame.styled ? near(frame.body, LIGHT_BODY) : cssFromScript)) continue;
    throw new Error(`at frame ${index + 1}${frame.styled ? "" : ", before the library's stylesheet applied,"} ${describePage(frame)}`);
  }
  if (shown === -1) throw new Error(`${describeSwitchBox(frames.at(-1))} in all ${frames.length} frames`);
  const { indicator } = frames[shown];
  const middle = (box) => ({ x: (box.left + box.right) / 2, y: (box.top + box.bottom) / 2 });
  const [at, light] = [middle(indicator.box), indicator.light && middle(indicator.light)];
  if (!near(indicator.background, BRAND_BLUE) || !light || Math.abs(at.x - light.x) > 1 || Math.abs(at.y - light.y) > 1) {
    const where = light ? `centred at x ${Math.round(at.x)}, Light's label at x ${Math.round(light.x)}` : "and no Light label shows";
    throw new Error(`at frame ${shown + 1}, where the switch first shows, its indicator is ${css(indicator.background)}, ${where}`);
  }
  const said = `the switch, ${shown === 0 ? "from the same frame" : `from frame ${shown + 1}, where it first shows`}, has its ${css(indicator.background)} indicator under Light`;
  const styled = frames.findIndex((frame) => frame.styled);
  if (styled !== 0) {
    return { status: "n/a", detail: `the first ${styled} frames ran before the stylesheet, which the dev server injects from script, applied; then ${describePage(frames[shown])}, and ${said}` };
  }
  return { status: "pass", detail: `${describePage(frames[0])} at the first frame; ${said}` };
}

/**
 * Loads `url` in `tab` with the frame recorder in place, and returns what it recorded once the page is ready.
 * @param {import("puppeteer-core").Page} tab
 * @param {string} url
 * @param {string | null} hydrated
 * @param {boolean} reload
 */
async function firstFrames(tab, url, hydrated, reload) {
  await tab.evaluateOnNewDocument(`(${recordFrames})(${readTheme}, ${FRAME_LIMIT})`);
  if (reload) await tab.reload({ waitUntil: "load", timeout: NAVIGATION_TIMEOUT });
  else await tab.goto(url, { waitUntil: "load", timeout: NAVIGATION_TIMEOUT });
  await ready(tab, hydrated);
  await tab.waitForFunction(() => window.__neuwoThemeFrames?.done, { timeout: NAVIGATION_TIMEOUT });
  return /** @type {ThemeState[]} */ (await tab.evaluate(() => window.__neuwoThemeFrames.frames));
}

/**
 * With `neuwo-theme` stored as light before the document loads, the first frame paints light and the switch shows
 * Light, and the page does not shift.
 * @param {import("puppeteer-core").Page} page
 * @param {string} url
 * @param {{ hydrated: string | null, cssFromScript: boolean }} options
 */
function stored(page, url, { hydrated, cssFromScript }) {
  return inTab(page, "themeStored", async (tab) => {
    await tab.setViewport(VIEWPORT);
    await tab.evaluateOnNewDocument(storeLight);
    const frames = await firstFrames(tab, url, hydrated, false);
    const outcome = judgeFrames(frames, cssFromScript);
    if (outcome.status !== "pass") return outcome;
    const shift = await tab.evaluate(layoutShift);
    if (!shift) return { status: "n/a", detail: `no layout-shift entries to read; ${outcome.detail}` };
    if (shift.total !== 0) throw new Error(`the page shifted ${Number(shift.total.toPrecision(3))} from ${shift.sources.join(", ")}; ${outcome.detail}`);
    return `${outcome.detail}, with no layout shift`;
  });
}

/**
 * With `neuwo-theme` stored as light and JavaScript off, `<html>` has no attribute and the body is dark.
 * @param {import("puppeteer-core").Page} page
 * @param {string} url
 * @param {{ cssFromScript: boolean }} options
 */
function withoutScript(page, url, { cssFromScript }) {
  return inTab(page, "themeNoScript", async (tab) => {
    try {
      await tab.setJavaScriptEnabled(false);
    } catch (error) {
      if (error instanceof UnsupportedOperation) return { status: "n/a", detail: `cannot disable JavaScript: ${error.message}` };
      throw error;
    }
    await tab.setViewport(VIEWPORT);
    await tab.goto(url, { waitUntil: "load", timeout: NAVIGATION_TIMEOUT });
    await tab.evaluate(storeLight);
    const response = await tab.reload({ waitUntil: "load", timeout: NAVIGATION_TIMEOUT });
    if (!response?.ok() && response?.status() !== 304) throw new Error(`HTTP ${response?.status() ?? "no response"} for ${url}`);
    const state = await tab.evaluate(readTheme);
    if (state.stored !== "light") throw new Error(`neuwo-theme holds ${state.stored ?? "nothing"}, not light`);
    if (!state.styled && cssFromScript) return { status: "n/a", detail: `the dev server serves the stylesheet from script, so without JavaScript the page is unstyled: ${describePage(state)}` };
    if (state.theme !== null || !near(state.body, DARK_BODY)) throw new Error(`with light stored and JavaScript off, ${describePage(state)}`);
    return `with light stored and JavaScript off, ${describePage(state)}`;
  });
}

/**
 * Starts from nothing stored, picks Light from the switch, reloads, and reads the frames from the first.
 * @param {import("puppeteer-core").Page} page
 * @param {string} url
 * @param {{ hydrated: string | null, cssFromScript: boolean }} options
 */
function remember(page, url, { hydrated, cssFromScript }) {
  return inTab(page, "themeRemember", async (tab) => {
    await tab.setViewport(VIEWPORT);
    await tab.goto(url, { waitUntil: "load", timeout: NAVIGATION_TIMEOUT });
    await tab.evaluate(() => localStorage.removeItem("neuwo-theme"));
    await tab.reload({ waitUntil: "load", timeout: NAVIGATION_TIMEOUT });
    await ready(tab, hydrated);
    await poll(tab, "with nothing stored", SHOWN, (state) => state.stored === null && state.theme === null && near(state.body, DARK_BODY) && Boolean(state.indicator?.box));
    await tab.click(option("light"));
    const picked = await poll(tab, "a click on Light", PAGE, (state) => state.theme === "light" && near(state.body, LIGHT_BODY) && state.stored === "light");
    const outcome = judgeFrames(await firstFrames(tab, url, hydrated, true), cssFromScript);
    const said = `with nothing stored the page started dark; a click on Light stored light and made the body ${css(picked.body)}; after a reload, ${outcome.detail}`;
    return { ...outcome, detail: outcome.status === "pass" ? said : outcome.detail };
  });
}

/**
 * The theme checks for an example, each in a new tab at 1280 by 800, where the switch must show: a stored Light paints
 * from the first frame with no layout shift, JavaScript off gives dark whatever is stored, and a Light picked from the
 * switch paints from the first frame after a reload.
 * @param {import("puppeteer-core").Page} page
 * @param {string} url
 * @param {{ react: boolean, cssFromScript?: boolean }} options `react` when React renders the switch, so a click
 * waits for hydration; `cssFromScript` when the dev server injects the stylesheet from script.
 * @returns {Promise<CheckResult[]>}
 */
export async function checkThemeSteady(page, url, { react, cssFromScript = false }) {
  const options = { hydrated: react ? SWITCH : null, cssFromScript };
  return [await stored(page, url, options), await withoutScript(page, url, options), await remember(page, url, options)];
}
