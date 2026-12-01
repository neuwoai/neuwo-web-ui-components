# Contributing

How to develop the Neuwo Web UI Library and keep the Neuwo Design System in sync. This covers
the **library side only**; the design system's own procedure lives in that repo.

Develop on a Node version that `devEngines.runtime` in `package.json` accepts, which jsdom sets;
npm warns on any other.

## Principles

- One source of truth. Tokens live once in `src/foundation/tokens.css`; each component's CSS
  lives once in its own file. Never re-type a value elsewhere. The colour fallbacks at the end of
  `tokens.css` are computed: after changing a colour token, run `npm run tokens:fallback`, which
  `tests/colour-fallback.test.js` checks.
- The published fonts are computed too. Each full font lives in `src/foundation/font-sources/`, and
  `npm run fonts:subset` cuts it into a Latin file under the same name and an extension file
  (`*-ext-variable.woff2`) in `src/foundation/fonts/`, and writes each face's `unicode-range` in
  `fonts.css`. It needs Python with `fonttools` and `brotli` (`pip install fonttools brotli`).
  After replacing or adding a font, run it, then `npm run fonts:fallback` for the fallback faces;
  `tests/fonts.test.js` checks both. A new font also needs its two faces in `fonts.css` and its two
  URLs in `src/core/fonts.js`.
- Visually meaningful styling goes on the portable selector (`.neuwo-btn` and variants). Reserve
  the element-name rule (`neuwo-button { ... }`) for the outer box only, so the recipe the design
  system shows and non-web outputs copy is complete without it.
- Public selector and attribute names are API. Renaming one is a breaking change.

## Add a component

A component renders into its own light DOM from one pure template, which the HTML, DOM and React
adapters turn into the same markup. Follow `<neuwo-button>`.

1. Create `src/components/<name>/<name>.template.js`: a pure function from attributes to markup,
   built with `h()`, `region()` and `raw()` from `src/core/template.js`, with no DOM, browser
   globals or CSS imports. Keep to the contract in that file's `Template` typedef: every element
   carries the block class or a `<block>__*` class, and each `region()` is the only child of a
   wrapper rendered for every attribute combination. `tests/templates-contract.test.js` checks
   those rules on every case in `tests/fixtures/template-cases.js`, one rule per test title.
   Register it in `src/templates.js`.
2. Create `src/components/<name>/neuwo-<name>.js`: a class extending `NeuwoElement` from
   `src/core/element.js`, with `static template`, `static observedAttributes`, property accessors
   that reflect the attributes, and the JSDoc block that generates the manifest and types
   (`@summary` naming the public classes, `@attr`, `@slot`, `@cssprop`). Register it with
   `define("neuwo-<name>", NeuwoX)`. Listeners and observers go in `connect()` and `disconnect()`,
   which write nothing to adopted markup. A property a script set before the element was defined is
   assigned again through its setter just before `connect()`, so a setter writes only what differs.
3. For a form control, extend `NeuwoControlElement` from `src/components/control-element.js`, or
   the field base (`fields/field-element.js`) or the checkable base
   (`selection/checkable-element.js`), instead of `NeuwoElement`. Mark the native control in the
   template with `control()` from `src/core/template.js`, so the React adapter maps `value`,
   `defaultValue`, `checked` and `defaultChecked` onto it, and return it from the `control` getter.
   To read an enclosing element's attributes, as a radio reads its group's, set the template's
   `within` to that tag, or to a comma-separated list of tags, of which the nearest enclosing one
   wins, and read `ctx.within`. Through React it reaches only an element written in place inside
   that tag: inside a component of the app's own, a portal or another React root it is null, so the
   template must also render the element on its own. A control that renders its own
   error line extends `NeuwoErrorMixin(...)` from `src/components/error-mixin.js`, which documents
   `error`, `error-muted` and `no-error-line` and adds `noErrorLine`, and lists the three in its
   `observedAttributes`; one whose native control takes its `value` attribute as its default
   applies `NeuwoDefaultValueMixin` from `src/components/default-value-mixin.js` too. Follow the
   React-owned rules: write nothing to a host `ownedByReact()` reports, and drop a value written
   while the host carries the `CONTROLLED` mark from `src/core/marks.js`, since React holds it.
   `connect()` may re-apply a property set before the control rendered, as the field base puts a
   pending `value` on its control, but not on a host React rendered.
4. Create `src/components/<name>/<name>.css` with prefixed BEM classes (`.neuwo-<block>`,
   `.neuwo-<block>--<modifier>`, `.neuwo-<block>__<element>`), tokens only, and keyframes named
   `neuwo-<name>-*`. The outer box is an element-name rule
   (`neuwo-<name> { display: inline-block; }`) and nothing else.
5. Add the tag to the `:where(...)` list in `src/components/reset.css`, each new block to its
   `:is(...)` list as `.neuwo-<block>, [class*="neuwo-<block>__"], [class*="neuwo-<block>--"]`, and the
   recipe to `LIGHT_COMPONENT_CSS` in `scripts/light-css.js`, which the build and the tests read.
6. Register the element in `src/index.js` (the side-effect import and the export) and in the
   `HTMLElementTagNameMap` in `src/types/elements.d.ts`.
7. Add representative attribute combinations to `tests/fixtures/template-cases.js`, which the
   parity, snapshot and contract tests read. Add `tests/<name>-template.test.js`,
   `tests/<name>.test.js` (behaviour, adopting server markup without a mutation, and React) and
   `tests/<name>-css.test.js`, and the tag to `EXPECTED_TAGS` in `tests/manifest.test.js`.
8. Add a demo section in `demo/index.html`. A specimen that needs a viewport of its own, such as a
   phone-width layout, is a page under `demo/iframes/` that the section embeds in an `<iframe>`.
9. `npm run build` and confirm `dist/components/<name>/<name>.css` is emitted; `npm test` green.
10. Add the component to the catalogue and restyling tables in `README.md`.
11. Hand off: cut a version (below). The design system adopts it by bumping the library version
    and following its own guide.

## Change a component

Edit the single source (the CSS file, the template and the element). The published CSS updates
with it. Do not edit the design system from this repo; it picks the change up on the next version
bump.

## Integration check

`integration/` checks the packed library in real sites and browsers, apart from `npm test`. It packs
the library, installs the tarball into each app under `integration/apps/`, builds and serves the app,
and loads its pages in Chromium and Firefox through puppeteer-core. Install its dependencies once:

```bash
npm install --prefix integration
```

It finds a browser through `NEUWO_CHROMIUM` or `NEUWO_FIREFOX`, each the path to the executable, or
else on `PATH`: `chromium`, `chromium-browser`, `google-chrome` or `google-chrome-stable`, and
`firefox`. Firefox is driven over WebDriver BiDi. Run every target in both browsers:

```bash
npm run integration
```

Name targets to run only those (`npm run integration -- eleventy`), choose a browser with
`--browser=chromium`, `firefox` or `all`, and keep the work folder in the system temporary folder
with `--keep`. Each result is one line: target, browser, page, check, status and detail. The run
exits 1 on any `fail` or on a browser it cannot launch. Stopped by SIGINT, SIGTERM or SIGHUP, it
stops every install, build and server it started, closes the browsers, removes the work folder
unless `--keep` is given, and exits 130.

- `console`: no page error, console error or hydration warning.
- `layoutShift`: the page does not shift at 1280 by 800. Only Chromium reports layout shifts, so it
  is `n/a` in Firefox.
- `noScript`: with JavaScript off, the first `.neuwo-btn` has the background it has with JavaScript
  on, not the browser default. Puppeteer cannot turn JavaScript off in Firefox, so it is `n/a` there.
- `adoption`: each `neuwo-*` element still holds the markup served for it, and nothing rewrote it
  after parsing: no node inside it was added, removed or given new text, even with the same
  content, and no attribute changed its value. An attribute of an `input`, `textarea` or `select`
  set again to the value it holds is not a write, since React's hydration does that to every
  `<input>`; on any other node, the host and the template's wrappers included, it is.
- `singleCopy`: the scripts the page loaded hold the library code exactly once, so a React app that
  bundles both `.` and `./jsx-runtime` shares it. The page fetches every script it loaded again, and
  every inline module script, and counts the string literal `"neuwo-btn__spinner"`, which only the
  button template holds. The element definition skips a tag already defined, so `console` cannot see
  a second copy; a count of 0 fails too.
- `signUp`: on the example targets, each sign-up form on the page rejects an empty submit without
  showing loading or its confirmation, then, with an email typed and the updates checkbox ticked,
  shows loading and ends with its `neuwo-notice` visible and loading cleared. One line per form, and
  the check fails if the page has a different number of forms than the target expects.
- `sidebarSteady`, `sidebarNoScript` and `sidebarClientNav`: on `example-eleventy` and `example-next`, each in a new
  tab, which remembers nothing. `sidebarSteady` opens the first closed section at 1280px, and again at 390px with the
  menu open, reloads, and requires the remembered sections open, the menu closed and no layout shift on the reloaded
  page; Firefox reports no layout shifts, so it is `n/a` there. The 390px leg cannot see a section the script opens
  late, since the menu starts closed and the nav takes no room until it opens.
  `sidebarNoScript` turns JavaScript off at 390px and requires the menu button to show the nav, and every link in it
  to be a page on the site that answers 200 itself, not through a redirect, or an https page elsewhere; it is `n/a`
  in Firefox, like `noScript`. `sidebarClientNav`, on `example-next` only, opens a section the second page is not in,
  follows the second page's entry with a script `click()` while the section around it is still closed, then follows
  the first page's entry back. Each time a marker set on `window` must survive, every open section must stay open and
  `aria-current` must move. On arrival the sections around the entry must be open and marked, which only the new
  `current` does; the check reads the page until they are, so the failure names the last state it read. On the way
  back they must stay open, which the sections' keep-open guard does. A check that
  fails after the tab logged an error names the messages beside the failed step.
- `themeStored`, `themeNoScript` and `themeRemember`: on the four example targets, each in a new tab at 1280 by 800,
  where the theme switch must show: one that measures 0 by 0 there fails `themeStored` and `themeRemember`, naming its
  size. `themeStored` stores `light` under `neuwo-theme` before each document loads and reads the page at every
  animation frame from the first until the switch shows: each frame must have `data-neuwo-theme="light"` on `<html>`
  and the light body, `rgb(247, 249, 253)`, and in the first frame the switch shows in, which on the Vite example
  comes a few frames later, since React renders it on the client, its indicator must be the brand blue,
  `rgb(10, 165, 195)`, and sit under Light. The page must not shift; Firefox reports no layout shifts, so it is `n/a`
  there. A computed `oklch()` or `light-dark()` colour reads back as `oklch()` or `color()`, so the theme checks paint each
  colour onto a canvas and compare the pixel, 1 apart per channel at most. `themeNoScript` stores `light`, turns
  JavaScript off and requires no attribute on `<html>` and the dark body, `rgb(8, 13, 26)`; it is `n/a` in Firefox,
  like `noScript`. `themeRemember` starts with nothing stored and a dark page, clicks Light, which must set the
  attribute, the light body and the stored value, then reloads and reads the frames as `themeStored` does.
  `example-vite-dev` injects the stylesheet from script, so its first frames are unstyled and its page has no styles
  without JavaScript: there the three checks are `n/a`, though a styled frame that is not light still fails
  `themeStored` and `themeRemember`.
- `interactConsole`: on a target that interacts with its page (`demo`, `next-dev`, `next-prod`,
  `vite`, `example-eleventy`, `example-next`, `example-vite` and `example-vite-dev`), the `console` check again, over the whole
  interaction from its own page load to its last step, so an error raised while the forms are
  exercised fails too.

The harness also builds every example under `demo/` that has a `package.json`, from a copy with its
library dependency pointed at the tarball. The `example-vite` target builds `demo/react-vite` with
`npm run build` and serves `dist/`, and `example-vite-dev` runs it under `vite`; both run `console`
and `singleCopy`, then `signUp` and the theme checks. The `example-next` target builds `demo/nextjs` and serves it with `next start`, behind the
same network block as `next-prod`, and runs all five checks, then `signUp`, the sidebar checks and the theme checks. The `example-eleventy` target builds
`demo/eleventy` with `npm run build`, serves `_site/`, and runs all five checks, then `signUp` on its one form, the sidebar checks and the theme checks. The `signUp` check reads the examples' form contract: the `name` attributes
`email` and `updates`, the `type="submit"` `neuwo-button`, and a `neuwo-notice` inside the form, so
changing any of those means changing `integration/sign-up.mjs`. Each example keeps the
`package-lock.json` a real project would, with the published library in it; the runner points the
dependency at the tarball, npm replaces that one entry, and every other locked version stays.

The `demo` target serves the repository root, so it checks the demo page against the `dist/` that
`npm run build` made, not the tarball. It runs `console` and `singleCopy`, then asserts that the
page's `.btn` and `button` rules reach plain buttons and no component, that a host rule restyles a
component, and that the range readout never shows `NaN`, with `neuwo.js` held back for 500 ms and
again after definition. The target's server delays the bundle, so both browsers run the held
reading. Then `integration/menus.mjs` drives the every-kind menu, `#demo-kinds`, from its plain
trigger: `menuOpens` (a click opens it on its first item), `menuKeys` (ArrowDown moves focus, and
Escape closes it and returns focus to the trigger), `menuPick` (a click on an item fires `select`,
which the demo records in `window.__menuPicks`, and closes it) and `menuTree` (the accessibility
tree holds a `menu` with `menuitem`, `menuitemradio` and `menuitemcheckbox` items, and the detail
records whether the plain trigger reports itself expanded). Puppeteer reads no accessibility tree
over WebDriver BiDi, so `menuTree` is `n/a` in Firefox. Then `submenuFlyout` opens the
`submenu="flyout"` menu's Move To with ArrowRight and asserts the submenu starts at the menu's right
edge less 8px or further right, and `submenuAuto` does the same for the `submenu="auto"` menu in a
360px viewport, where the submenu drills in over the menu and shares its left edge; it restores the
viewport afterwards. Then `menuShared` opens the shared row menu, `#demo-rows`, from row 2's button
and clicks row 1's while it is open: the menu must stay open with row 1's `<neuwo-button>` as its
trigger, only that button `aria-expanded`, and Publish hidden, since row 1 is Live. It then reads
the accessibility tree and records the expanded state it gives row 1's and row 2's buttons. It fails
when row 1's does not read expanded, but not when row 2's does: Chromium reports every button that
names an open popover as expanded, whatever its `aria-expanded` says, and the detail shows it if
that changes. That part is `n/a` in Firefox, as in `menuTree`. Last, `splitIsolation` clicks the
toggle half of the split button `#demo-split`: the menu must open with the host as its trigger, and
the click must reach neither the host's `click` listener, which the demo counts in
`window.__splitClicks`, nor the form. A click on the main half must then reach that listener once
and submit the form, which the demo records in `window.__splitSubmits`.

The `demo` target also loads `demo/iframes/sidebar.html`, runs `console` and `singleCopy` there, and
then the checks in `integration/sidebar.mjs`. The page sets `current` to Theming, inside In Depth
inside Guides. Each check leaves the viewport at 1280 by 800 and the menu closed, and a check that
sets a viewport the browser cannot set is `n/a`.

- `sidebarDesktop`: at 1280px with the menu closed, every top-level entry shows, uncovered, and the
  menu button does not, and Tab from the brand's link focuses the first entry. After the menu is
  opened at 390px and the window widened again, every entry still shows and the button does not.
- `sidebarPhone`: at 390px the menu button shows and the nav does not; a click on the button shows
  the nav and a second hides it. At 320px, where the All Components action no longer fits beside the
  brand, no box in the `actions` place overlaps the menu button's.
- `sidebarTree`: Chromium's accessibility tree holds a navigation named by the sidebar's `label`,
  whose lists hold only list items. The disclosures report Guides and In Depth expanded, and Show
  Reference pages collapsed, and exactly one link carries `aria-current="page"`, read from its DOM
  node, since the tree does not report it. It is `n/a` in Firefox, like `menuTree`.
- `sidebarFold`: Guides, which starts open, closes and opens from clicks on its row, then from Enter
  and Space; a click on the toggle beside Reference's link opens Reference. Then the check sets
  `current` as a router would: moving from Theming to a page in Reference must leave In Depth open
  and unmarked at the next frame, and once a click on In Depth's row has closed it, moving back to
  Theming must open and mark In Depth at the next frame.
- `sidebarRemember`: in a new tab at 1280 by 400, so the nav scrolls, Reference starts closed, opens
  from the toggle beside its link, and the nav is scrolled. After the tab loads the same address
  again, Reference, which does not hold Theming, must be open and the nav scrolled as it was left.
  The check navigates rather than reloads, since Firefox scrolls the nav back by itself on a reload.
- `sidebarRememberEarly`: that tab then writes the page into its document again, so the parser builds
  it with the library already defined, and Reference must open from storage again. It fails unless
  `sidebarRemember` passed.
- `sidebarRememberConsole`: the `console` check over that tab, from its first load to its last step.

Last on `demo/index.html`, `integration/theme.mjs` runs the theme checks, reading colours as `themeStored` does. Each
starts with no `data-neuwo-theme` on `<html>` and leaves the page so, with no emulated preference and the export menu
closed.

- `themeValues`: a click on Light, Auto and Dark in the switch at the top of the page sets `data-neuwo-theme` on
  `<html>` to that value and makes the body light, `rgb(247, 249, 253)`, or dark, `rgb(8, 13, 26)`. Light and Auto run
  under an emulated dark preference, so Light must win over it, and in Firefox, which cannot emulate one over
  WebDriver BiDi, under the browser's own.
- `themeAuto`: with Auto picked, an emulated light preference turns the body light and a dark one turns it dark again,
  in the same document. It is `n/a` in Firefox, which cannot emulate a preference.
- `themePinned`: with no pick and after a click on each segment, the two Themes iframes keep `light` and `dark` on
  their `<html>` and the light and the dark body.
- `themeFollow`: with no pick and after a click on each segment, the three sidebar and menu iframes carry the page's
  value, or none, on their `<html>`, and their bodies have the page's body colour.
- `themePopup`: in light and then in dark, a click on the first Export button opens the export menu, a top-layer
  popover, with that theme's surface, `rgb(255, 255, 255)` or `rgb(11, 17, 32)`.
- `themeCompact`: the three-theme compact switch shows Dark, and three clicks move it and `data-neuwo-theme` to
  Light, Auto and Dark; the two-theme one moves Light, Dark, Light. After each click, once its icons stop moving,
  exactly one icon is fully shown, the page's theme's.
- `themeKeys`: in a new tab, the demo loads once left to right and once with `dir="rtl"` on `<html>`. Light is set on
  `<html>`, the labels must run Dark, Light, Auto from left to right and Auto, Light, Dark right to left, and a Tab
  from a button put just before the switch must focus Light's radio; End, Home and ArrowDown must then set the
  attribute and move focus to Auto, Dark and Light, and the indicator, once it stops moving, must sit under the
  picked label. The check requests animation frames while it waits, since headless Chromium
  advances a transition only while it produces frames.

The `next-dev` and `next-prod` targets run the app in `integration/apps/next` under `next dev`, and
under `next build` then `next start`. Besides the five checks they run `forms` on the `Forms`
component in `integration/apps/shared/`, once React has hydrated it. In its controlled form, typing,
a combobox pick, a checkbox tick and a range move must each reach React's state and show in the
field; its uncontrolled form must submit its defaults, then the values the user changed, then its
defaults again after a reset, each time with no name submitted twice. An app lists the folders of
`integration/apps/` it imports under `neuwoIntegration.copy` in its `package.json`, as the Next.js
and Vite apps list `shared`, and the runner copies each into the app, so their imports resolve from
that app's own `node_modules`. Next.js runs with telemetry off and behind a proxy that refuses every
connection, because `next dev` asks the npm registry for its latest version; the run logs each
request it refused. Before Next.js starts, a child process fetches `http://neuwo.invalid/` with the
proxy's settings, and the target fails unless the proxy saw it, so a Node that ignores
`NODE_USE_ENV_PROXY` cannot reach the network.

The `vite` target prerenders the app in `integration/apps/vite` with its `prerender.mjs`, which runs
a Vite client build and a Vite SSR build, then writes the SSR entry's `renderToString` output into
`dist/index.html` at its `<!--app-->` marker. The target serves `dist` and runs the five checks and
`forms`, so the client entry's `hydrateRoot` must take over the prerendered markup with no error and
no write. The app sets `jsxImportSource` through `@vitejs/plugin-react`, imports the stylesheet and
the library at the client entry, and preloads its fonts with React's `preload`, which puts the
`<link>` elements at the start of the root element. Vite needs no network.

After changing a check, run `npm run integration -- --self-test`. It serves the pages in
`integration/self-test/`, expanded with `expand`, and its interaction presses each page's first
button. `good.html` must pass every check that runs, each other page must fail only its own checks,
listed in `SELF_TEST` in `integration/run.mjs`, and every check must fail on its own page in at least
one browser. So the self-test fails in Firefox alone, where two checks are `n/a`.

The apps are installed with `npm install`, from the `package-lock.json` each app keeps, so every run
installs the same versions. The lockfiles leave the library out; the runner adds it from the tarball
and npm keeps every other locked version. After changing an app's dependencies, update its lockfile
with `npm install --package-lock-only` in its folder. To install only from the npm cache, here and
in the one-time install above, set `npm_config_offline=true`:

```bash
npm_config_offline=true npm run integration
```

## Cut a version

1. Choose the version (semver: a renamed public selector or attribute is a breaking change).
2. Before 1.0, class names and markup change only in a minor release. A snapshot change in a patch
   release fails review.
3. Bump it everywhere it is written: `package.json` and the two version fields of
   `package-lock.json` (`npm version <version> --no-git-tag-version` sets all three), the
   `## X.Y.Z` heading of the release's section in `CHANGELOG.md`, the `vX.Y.Z` tag in the
   `README.md` links into the repository (absolute, because a relative link breaks on npm), and the
   tarball name in each `demo/*/README.md`. For a new minor version, also the `@X.Y` in every CDN
   URL in `README.md` and the `^X.Y.0` library range in each `demo/*/package.json` and in each
   `demo/*/README.md`. `tests/release.test.js` fails until all of them agree.
4. `npm run build` and `npm test` must pass.
5. `npm run integration` passes in Chromium and Firefox.
6. Publish.
7. Move the examples to the release: run `npm update @neuwo/web-ui-library--demo` in each
   `demo/*/` folder, which updates the lockfile and leaves `package.json` alone, and commit the
   lockfiles. It waits for the publish, because a lockfile can only resolve a released version.
8. The design system bumps the library version and rebuilds. Always publish the library first.

## What the library must not do

- Never hand-duplicate a recipe into the design system.
- Never edit the design system's code-sample machinery or skill scripts from here.
- Never let a primitive that has a `<neuwo-*>` counterpart be the design system's source of
  truth as native HTML; the component is the source, the design system documents it.
