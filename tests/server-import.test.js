// @vitest-environment node
import { expect, it } from "vitest";
import { distFile } from "./setup/dist.js";

// Vite transforms the whole source tree for this import: 2.3s alone, past the 5s default in a loaded full run.
it("imports the lean entry without a DOM", { timeout: 15000 }, async () => {
  expect(globalThis.document).toBeUndefined();
  await expect(import("../src/index.js")).resolves.toHaveProperty("NeuwoButton");
});

it("imports the bundler entry without a DOM", async () => {
  await expect(import(distFile("bundler/neuwo.js"))).resolves.toHaveProperty("NeuwoButton");
});

it("applies no stylesheet without a document", async () => {
  const { applyComponentsStylesheet } = await import("../src/core/stylesheet.js");
  expect(applyComponentsStylesheet(":root { --neuwo-components: 1; }")).toBe(false);
});
