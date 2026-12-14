// Run in the deep-agents-ui checkout with the existing Playwright and axe-core installs.
import assert from "node:assert/strict";
import { readFile, access } from "node:fs/promises";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { chromium } from "playwright";
import { compile } from "tailwindcss";

const require = createRequire(import.meta.url);
const root = new URL("../", import.meta.url);
const file = (path) => new URL(path, root);
const read = (path) => readFile(file(path), "utf8");
const originals = JSON.parse(await read("assets/originals.json"));
for (const item of originals) {
  const hash = createHash("sha256")
    .update(await readFile(file(item.copy)))
    .digest("hex");
  assert.equal(hash, item.sha256, item.copy);
}
const css = await read("assets/design-tokens.css");
const bridge = await compile(
  css + "\n" + (await read("assets/tailwind.css")) + "\n@tailwind utilities;"
);
const utilities = bridge.build([
  "bg-aptiv-action",
  "text-aptiv-action-label",
  "rounded-aptiv",
  "min-h-aptiv-target",
  "font-aptiv",
]);
for (const key of ["action", "action-label", "radius", "target", "family"])
  assert(utilities.includes("var(--aptiv-" + key + ")"), key);
for (const path of [
  "components.css",
  "tailwind.css",
  "guide.css",
  "library.css",
  "guide.js",
]) {
  const code = await read("assets/" + path);
  for (const [, token] of code.matchAll(/var\((--aptiv-[\w-]+)\)/g))
    assert(css.includes(token + ":"), path + " " + token);
}
for (const doc of [
  "SKILL.md",
  "README.md",
  ...["sources", "components", "identity", "channels"].map(
    (name) => "references/" + name + ".md"
  ),
]) {
  for (const [, href] of (await read(doc)).matchAll(/\]\(([^)]+)\)/g)) {
    const target = new URL(href, file(doc));
    target.search = target.hash = "";
    await access(target);
  }
}

const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage({ reducedMotion: "reduce" });
  page.setDefaultTimeout(6000);
  const errors = [];
  page.on("pageerror", (err) => errors.push(err.message));
  const open = async (url) => {
    await page.goto(file(url).href);
    await page.evaluate(() => document.fonts.ready);
  };
  async function scan() {
    await page.addScriptTag({ path: require.resolve("axe-core/axe.min.js") });
    // Loading local stylesheets again through XHR is blocked on file://.
    const issues = await page.evaluate(async () =>
      (await window.axe.run(document, { preload: false })).violations.map(
        (v) => [v.id, v.nodes.map((n) => n.target)]
      )
    );
    assert.deepEqual(issues, []);
  }
  async function sizes() {
    for (const width of [320, 390, 768, 1056, 1090, 1440, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth),
        width
      );
    }
  }
  await open("index.html");
  await sizes();
  await scan();
  assert.equal(await page.locator(".swatches button").count(), 16);
  assert.equal(
    await page.locator("#primary .orange code").textContent(),
    "#F84018"
  );
  await page.selectOption("#format", "uncoated");
  assert.match(
    await page.locator("#primary .orange code").textContent(),
    /172 U/
  );
  assert.equal(await page.locator(".pink").isDisabled(), true);
  await page.selectOption("#format", "css");
  assert.equal(
    await page.locator(".orange code").textContent(),
    "var(--aptiv-raw-orange)"
  );
  assert.equal(await page.locator("#token-rows td:empty").count(), 0);
  await page.selectOption("#layer", "Component");
  await page.fill("#token-query", "button bg");
  assert.deepEqual(
    await page.locator("#token-rows tr:visible td").allTextContents(),
    ["--aptiv-button-bg", "#006F68", "#67E0D0"]
  );
  await page.fill("#token-query", "");
  await page.selectOption("#layer", "");
  await page.check("#mono");
  assert.equal(await page.locator("#logos img").count(), 2);
  await page.evaluate(() =>
    Promise.all(Array.from(document.images, (i) => i.decode()))
  );
  for (const href of await page
    .locator("a[href]")
    .evaluateAll((nodes) => nodes.map((a) => a.href))) {
    const target = new URL(href);
    if (target.hash) assert.equal(await page.locator(target.hash).count(), 1);
    target.search = target.hash = "";
    await access(target);
  }
  await page.fill("#sample", "Body control");
  assert.equal(await page.textContent("#specimen"), "Body control");
  await page.check("#night");
  await page.click("#thread [type=submit]");
  assert.equal(await page.getAttribute("#subject", "aria-invalid"), "true");
  await page.fill("#subject", "Architecture review");
  await page.click("#thread [type=submit]");
  assert(await page.isVisible("#confirm"));
  await page.keyboard.press("Escape");
  assert.equal(await page.isVisible("#confirm"), false);
  await page.click("#thread [type=submit]");
  await page.click("#confirm [value=create]");
  await page.waitForSelector("#feedback[data-status=success]");
  await page.click("summary");
  await scan();
  await page.click("#thread [type=reset]");
  assert.equal(await page.inputValue("#subject"), "");
  const hasLibrary = await access(file("local/catalog.js")).then(
    () => true,
    () => false
  );
  if (hasLibrary) {
    await open("library.html?group=Aptiv%20Icons&type=svg");
    await sizes();
    await scan();
    const icons = await page.evaluate(() =>
      globalThis.aptivCatalog.files
        .filter(
          (f) => f.path.startsWith("Aptiv Icons/") && f.path.endsWith(".svg")
        )
        .map((f) => f.copy)
    );
    assert(icons.length > 0);
    assert.match(
      await page.textContent("#count"),
      new RegExp("of " + icons.length + " files")
    );
    const broken = await page.evaluate(async (files) => {
      const failed = [];
      await Promise.all(
        files.map(async (path) => {
          const img = new Image();
          img.src = path.split("/").map(encodeURIComponent).join("/");
          try {
            await img.decode();
          } catch {
            failed.push(path);
          }
        })
      );
      return failed;
    }, icons);
    assert.deepEqual(broken, []);
    await page.click("#next");
    assert.match(await page.textContent("#count"), /Showing 25/);
    await page.fill("#q", "EV Charging");
    assert.equal(await page.locator("article").count(), 1);
    await page.click("[type=reset]");
    await page.waitForFunction(() => document.querySelector("article"));
    await page.fill("#q", "Master Instructions");
    assert.equal(await page.locator("article").count(), 1);
    await access(
      new URL(await page.locator("article .file").evaluate((a) => a.href))
    );
    await access(
      new URL(await page.locator("article .origin").evaluate((a) => a.href))
    );
    const files = await page.evaluate(() => globalThis.aptivCatalog.files);
    assert.equal(new Set(files.map((f) => f.sha256)).size, files.length);
    const technology = icons.filter((path) =>
      path?.includes("/03_Technology/")
    );
    if (technology.length) {
      await open("library.html?group=Aptiv%20Icons&type=svg&q=03_Technology");
      assert.match(
        await page.textContent("#count"),
        new RegExp("of " + technology.length + " files")
      );
      await scan();
      for (const path of technology) await access(file(path));
      const localLink = page.locator("article .origin").first();
      await access(new URL(await localLink.evaluate((a) => a.href)));
    }
    const pair = files.find((f) => f.aliases?.length);
    if (pair) {
      const alias = pair.aliases[0];
      await open("library.html?q=" + encodeURIComponent(alias.path));
      assert.equal(await page.locator("article").count(), 1);
      assert.equal(
        await page.locator("article .origin").getAttribute("title"),
        alias.path
      );
      await page.click("article summary");
      const alternate = page.locator("article details a").first();
      assert.equal(await alternate.textContent(), pair.path);
      await access(new URL(await alternate.evaluate((a) => a.href)));
    }
    console.log(
      "Verified library search, original paths, pagination and " +
        icons.length +
        " SVG pictograms."
    );
  }
  assert.deepEqual(errors, []);
  console.log(
    "Verified artwork hashes, token use, links, controls, responsive layout and axe scans."
  );
} finally {
  await browser.close();
}
