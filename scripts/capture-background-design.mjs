import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { staticServer } from "../tests/tool-permissions-browser-fixture.mjs";

// Capture the exported app with isolated local service fixtures, never real accounts.
const { chromium } = await import(
  process.env.CHAT_PLAYWRIGHT_MODULE ?? "playwright"
);
const phase = process.env.DESIGN_PHASE ?? "after";
const evidence = join(
  process.env.DESIGN_EVIDENCE_DIR ?? "docs/evidence/background-design",
  phase
);
await mkdir(evidence, { recursive: true });
const server = await staticServer();
const browser = await chromium.launch({ headless: true });
const results = [];
let captures = 0;
try {
  for (const theme of ["light", "dark"]) {
    const context = await browser.newContext({
      colorScheme: theme,
      deviceScaleFactor: 1,
    });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const routeRequest = async (route) => {
      const url = new URL(route.request().url());
      if (url.pathname.startsWith("/api/"))
        return route.fulfill({
          contentType: "application/json",
          body: JSON.stringify({ require_invitation_code: false }),
        });
      if (url.origin === server.origin) return route.continue();
      return route.abort();
    };
    await page.route("**/*", routeRequest);
    for (const [width, height] of [
      [1440, 1000],
      [1920, 1080],
      [1024, 768],
      [768, 1024],
      [390, 844],
      [320, 740],
      [1440, 5000],
    ]) {
      await page.setViewportSize({ width, height });
      await page.goto(`${server.origin}/chat/login.html`, {
        waitUntil: "networkidle",
      });
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(1200);
      assert.equal(
        await page.getByLabel("Username", { exact: true }).isVisible(),
        true
      );
      assert.equal(
        await page
          .getByRole("button", { name: "Sign in", exact: true })
          .isVisible(),
        true
      );
      const layout = await page.evaluate(() => ({
        viewport: innerWidth,
        scrollWidth: document.documentElement.scrollWidth,
      }));
      assert(
        layout.scrollWidth <= layout.viewport + 1,
        "No horizontal page overflow"
      );
      if (phase === "after") {
        const artwork = page.getByRole("img", {
          name: /supervisor delegates/i,
        });
        assert.equal(await artwork.count(), 1);
        await artwork.locator("image").evaluate(async (element) => {
          const image = new Image();
          image.src = element.href.baseVal;
          await image.decode();
        });
        assert.deepEqual(
          await artwork.boundingBox(),
          await page.locator(".auth-shell").boundingBox(),
          "The routing field covers the complete login page"
        );
        const hub = artwork.locator(".agent-loop__hub:visible");
        assert.equal(
          await hub.count(),
          1,
          "One visible supervisor starts the routes"
        );
        const root = await hub.boundingBox();
        assert(
          root.x >= 0 && root.y >= 0,
          "The entire supervisor node is on screen"
        );
        const form = await page.locator(".auth-card").boundingBox();
        assert(
          root.x + root.width <= form.x || root.y + root.height <= form.y,
          "The root stays visible beside or above the form"
        );
        const routes = artwork.locator(".agent-loop__branches:visible");
        const bounds = await routes
          .locator("path:visible")
          .evaluateAll((paths) =>
            paths.map((path) => {
              const { left, top, right, bottom } = path.getBoundingClientRect();
              return { left, top, right, bottom };
            })
          );
        const field = await artwork.boundingBox();
        assert(bounds.some((b) => b.left <= field.x + 1));
        assert(bounds.some((b) => b.top <= field.y + 1));
        assert(bounds.some((b) => b.right >= field.x + field.width - 1));
        assert(bounds.some((b) => b.bottom >= field.y + field.height - 1));
        assert.notEqual(
          await page
            .locator(".auth-card")
            .evaluate((card) => getComputedStyle(card).boxShadow),
          "none",
          "The form is elevated at rest"
        );
      }
      await page.screenshot({
        path: join(evidence, `login-${theme}-${width}x${height}.png`),
        fullPage: true,
        animations: "disabled",
      });
      captures++;
      results.push({ theme, width, height, ...layout });
      if (width === 1440 && height === 1000) {
        const card = page.locator(".auth-card");
        const resting = await card.boundingBox();
        await page.locator(".auth-card").hover();
        await page.waitForTimeout(200);
        await page.screenshot({
          path: join(evidence, `login-${theme}-hover.png`),
          fullPage: true,
          animations: "disabled",
        });
        captures++;
        if (phase === "after") {
          assert.deepEqual(
            await card.boundingBox(),
            resting,
            "Hover does not move the form controls"
          );
          assert.equal(
            await card.evaluate(
              (element) => getComputedStyle(element, "::before").opacity
            ),
            "1"
          );
          await page.emulateMedia({ reducedMotion: "reduce" });
          assert.deepEqual(
            await card.boundingBox(),
            resting,
            "Reduced motion preserves form placement"
          );
          await page.emulateMedia({ reducedMotion: "no-preference" });
        }
        await page.mouse.move(0, 0);
      }
    }

    if (phase === "after") {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.goto(`${server.origin}/chat/login.html`, {
        waitUntil: "networkidle",
      });
      const decoration = await page
        .getByRole("img", { name: /supervisor delegates/i })
        .evaluate((element) => ({
          pointerEvents: getComputedStyle(element).pointerEvents,
          animations: element.getAnimations({ subtree: true }).length,
          focusable: element.querySelectorAll("a, button, input, [tabindex]")
            .length,
          markupBytes: element.innerHTML.length,
        }));
      assert.equal(decoration.pointerEvents, "none");
      assert.equal(decoration.animations, 0);
      assert.equal(decoration.focusable, 0);

      const username = page.getByLabel("Username", { exact: true });
      const password = page.getByLabel("Password", { exact: true });
      await username.fill("design-fixture");
      await password.fill("fixture-only-password");
      await page.keyboard.press("Tab");
      assert.equal(
        await page
          .getByRole("button", { name: "Show password" })
          .evaluate((element) => element === document.activeElement),
        true
      );
      await page.keyboard.press("Enter");
      assert.equal(await password.getAttribute("type"), "text");

      const themeButton = page.getByRole("button", {
        name: /Switch to (light|dark) theme/,
      });
      await themeButton.click();
      assert.equal(
        await page.evaluate(() =>
          document.documentElement.classList.contains("dark")
        ),
        theme !== "dark"
      );
      await themeButton.click();

      await page
        .getByRole("button", { name: "Create an account", exact: true })
        .click();
      await page.getByLabel("Confirm password", { exact: false }).waitFor();
      await page.evaluate(() => {
        document.documentElement.style.fontSize = "30px";
      });
      assert.deepEqual(
        await page.locator(".agent-loop").boundingBox(),
        await page.locator(".auth-shell").boundingBox(),
        "The routing field follows the expanded registration form"
      );
      const enlarged = await page.evaluate(() => ({
        viewport: innerWidth,
        scrollWidth: document.documentElement.scrollWidth,
      }));
      assert(
        enlarged.scrollWidth <= enlarged.viewport + 1,
        "200% text remains within the viewport"
      );
      const labelFits = await page
        .locator(".auth-button")
        .evaluate((button) => {
          const range = document.createRange();
          range.selectNodeContents(button);
          const label = range.getBoundingClientRect();
          const bounds = button.getBoundingClientRect();
          return label.top >= bounds.top && label.bottom <= bounds.bottom;
        });
      assert(labelFits, "The enlarged submit label stays inside its button");
      await page.screenshot({
        path: join(evidence, `registration-${theme}-200-percent-text.png`),
        fullPage: true,
        animations: "disabled",
      });
      captures++;
      results.push({
        theme,
        decoration,
        enlarged,
        interactionChecks: "passed",
      });
    }
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(`${server.origin}/chat/forgot-password.html`, {
      waitUntil: "networkidle",
    });
    await page.screenshot({
      path: join(evidence, `recovery-${theme}.png`),
      fullPage: true,
      animations: "disabled",
    });
    captures++;
    assert.deepEqual(errors, []);
    await context.close();

    const touchContext = await browser.newContext({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 1,
      hasTouch: true,
      colorScheme: theme,
      reducedMotion: "reduce",
    });
    const touchPage = await touchContext.newPage();
    await touchPage.route("**/*", routeRequest);
    await touchPage.goto(`${server.origin}/chat/login.html`, {
      waitUntil: "networkidle",
    });
    await touchPage.getByLabel("Username", { exact: true }).tap();
    if (phase === "after") {
      assert.equal(
        await touchPage
          .locator(".auth-card")
          .evaluate((element) => getComputedStyle(element, "::before").opacity),
        "0",
        "Touch interaction does not leave a sticky hover shadow"
      );
    }
    await touchPage.screenshot({
      path: join(evidence, `login-${theme}-touch.png`),
      fullPage: true,
      animations: "disabled",
    });
    captures++;
    await touchContext.close();
  }
  await writeFile(
    join(evidence, "checks.json"),
    JSON.stringify(results, null, 2) + "\n"
  );
  console.log(
    `Captured ${captures} ${phase} views; no page errors or horizontal overflow.`
  );
} finally {
  await browser.close();
  await server.close();
}
