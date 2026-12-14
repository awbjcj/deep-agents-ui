import assert from "node:assert/strict";
import test from "node:test";
import {
  authenticatedPage,
  deferred,
  makePolicyFixture,
  staticServer,
} from "./tool-permissions-browser-fixture.mjs";
import { loadPlaywright } from "./browser-fixtures.mjs";

test(
  "long threads reveal earlier rows and confirmed deletes finish during sidebar revalidation",
  { skip: process.env.CHAT_BROWSER_TEST !== "1", timeout: 60_000 },
  async () => {
    const { chromium } = await loadPlaywright(
      process.env.CHAT_PLAYWRIGHT_MODULE
    );
    const browser = await chromium.launch({
      executablePath: process.env.CHAT_CHROMIUM_PATH,
    });
    const server = await staticServer();
    const fallback = makePolicyFixture();
    const refreshStarted = deferred(),
      release = deferred();
    let deleted = false;
    const title = `Disposable thread ${"W".repeat(180)}`;
    const messages = Array.from({ length: 130 }, (_, i) => ({
      type: "human",
      id: String(i),
      content: "Message number " + i,
    }));
    try {
      const { page, pageErrors } = await authenticatedPage(
        browser,
        { ...server, baseUrl: server.baseUrl + "?threadId=current" },
        {
          async route(route, account) {
            const path = new URL(route.request().url()).pathname;
            if (path.endsWith("/threads/current/history"))
              return route.fulfill({
                json: [
                  {
                    values: { messages },
                    tasks: [],
                    next: [],
                    checkpoint: {
                      thread_id: "current",
                      checkpoint_id: "head",
                      checkpoint_ns: "",
                    },
                    metadata: {},
                    parent_checkpoint: null,
                    created_at: "2026-11-01T12:00:00Z",
                  },
                ],
              });
            if (
              path.endsWith("/threads/remove") &&
              route.request().method() === "DELETE"
            ) {
              deleted = true;
              return route.fulfill({ json: {} });
            }
            if (path.endsWith("/threads/search")) {
              if (deleted) {
                refreshStarted.resolve();
                await release.promise;
              }
              return route.fulfill({
                json: deleted
                  ? []
                  : [
                      {
                        thread_id: "remove",
                        metadata: { title },
                        extracted: {},
                        status: "idle",
                        updated_at: "2026-11-01T12:00:00Z",
                      },
                    ],
              });
            }
            return fallback.route(route, account);
          },
        },
        "admin"
      );
      const row = (i) => page.getByText("Message number " + i, { exact: true });
      await row(129).waitFor();
      assert.equal(await row(0).count(), 0);
      const earlier = page.getByRole("button", {
        name: /Show earlier messages/,
      });
      await earlier.click();
      await row(10).waitFor();
      await earlier.click();
      await row(0).waitFor();
      await page.getByRole("button", { name: "Threads", exact: true }).click();
      const rename = page.getByRole("button", {
        name: "Rename thread",
        exact: true,
      });
      const remove = page.getByRole("button", {
        name: "Delete thread",
        exact: true,
      });
      await page.getByRole("button", { name: title, exact: true }).press("Tab");
      await rename.and(page.locator(":focus")).waitFor();
      await page.keyboard.press("Enter");
      const titleInput = page.getByRole("textbox", { name: "Thread title" });
      await titleInput.fill("Discard this rename");
      await titleInput.press("Escape");
      await rename.and(page.locator(":focus")).waitFor();
      assert.equal(new URL(page.url()).searchParams.get("threadId"), "current");
      await page.keyboard.press("Tab");
      await remove.and(page.locator(":focus")).waitFor();
      await page.keyboard.press("Space");
      const confirm = page.getByRole("dialog", { name: "Delete thread?" });
      await confirm.waitFor();
      await page.keyboard.press("Escape");
      await confirm.waitFor({ state: "hidden" });
      assert.equal(new URL(page.url()).searchParams.get("threadId"), "current");
      await page.getByText(title, { exact: true }).hover();
      await page
        .getByRole("button", { name: "Delete thread", exact: true })
        .click();
      const dialog = page.getByRole("dialog", { name: "Delete thread?" });
      await page.emulateMedia({ reducedMotion: "reduce" });
      await dialog.getByText(`“${title}”`, { exact: true }).waitFor();
      for (const viewport of [
        { width: 375, height: 667 },
        { width: 667, height: 375 },
        { width: 1280, height: 720 },
      ]) {
        await page.setViewportSize(viewport);
        const widths = await dialog.evaluate((element) => ({
          content: element.scrollWidth,
          available: element.clientWidth,
        }));
        assert.ok(
          widths.content <= widths.available,
          `The delete dialog overflows at ${viewport.width}px`
        );
      }
      await dialog.getByRole("button", { name: "Delete", exact: true }).click();
      await refreshStarted.promise;
      await dialog.waitFor({ state: "hidden", timeout: 3000 });
      assert.equal(await page.getByText(title, { exact: true }).count(), 0);
      assert.deepEqual(pageErrors, []);
    } finally {
      release.resolve();
      await browser.close();
      await server.close();
    }
  }
);

test(
  "background title checks preserve loaded older pages without refetching them",
  { skip: process.env.CHAT_BROWSER_TEST !== "1", timeout: 30_000 },
  async () => {
    const { chromium } = await loadPlaywright(
      process.env.CHAT_PLAYWRIGHT_MODULE
    );
    const browser = await chromium.launch({
      executablePath: process.env.CHAT_CHROMIUM_PATH,
    });
    const server = await staticServer();
    const fallback = makePolicyFixture();
    const updatedAt = new Date().toISOString();
    let olderReads = 0;
    try {
      const { page, pageErrors } = await authenticatedPage(
        browser,
        server,
        {
          async route(route, account) {
            if (
              new URL(route.request().url()).pathname.endsWith(
                "/threads/search"
              )
            ) {
              const { offset = 0, limit = 20 } = route.request().postDataJSON();
              if (offset) olderReads += 1;
              // Hold the title re-check open so a blanked list is observable.
              else if (olderReads)
                await new Promise((resolve) => setTimeout(resolve, 300));
              return route.fulfill({
                json: Array.from({ length: offset ? 5 : limit }, (_, index) => {
                  const id = offset + index;
                  return {
                    thread_id: String(id),
                    status: "idle",
                    updated_at: updatedAt,
                    metadata:
                      id === 0
                        ? olderReads
                          ? { title: "Generated after run" }
                          : {}
                        : { title: "Saved thread " + id },
                    extracted: {
                      firstType: "human",
                      firstContent: "Pending title",
                      secondType: "ai",
                      secondContent: "Saved answer",
                    },
                  };
                }),
              });
            }
            return fallback.route(route, account);
          },
        },
        "admin"
      );
      await page.getByRole("button", { name: "Threads", exact: true }).click();
      await page
        .getByRole("button", { name: "Load More", exact: true })
        .click();
      await page.getByText("Saved thread 24", { exact: true }).waitFor();
      assert.equal(olderReads, 1);
      await page.evaluate(() => {
        window.threadRowsVanished = false;
        new MutationObserver(() => {
          if (!document.body.textContent?.includes("Saved thread 24"))
            window.threadRowsVanished = true;
        }).observe(document.body, { childList: true, subtree: true });
      });
      await page.getByText("Generated after run", { exact: true }).waitFor();
      assert.equal(
        await page.evaluate(() => window.threadRowsVanished),
        false,
        "title polling must keep loaded rows visible"
      );
      assert.equal(
        olderReads,
        1,
        "title polling must only revalidate the first page"
      );
      assert.deepEqual(pageErrors, []);
    } finally {
      await browser.close();
      await server.close();
    }
  }
);
