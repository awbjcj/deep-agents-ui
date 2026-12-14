import assert from "node:assert/strict";
import test from "node:test";
import { loadPlaywright } from "./browser-fixtures.mjs";
import { settingsReviewFixture } from "./settings-review-fixture.mjs";
import {
  authenticatedPage,
  staticServer,
} from "./tool-permissions-browser-fixture.mjs";

const phone = {
  viewport: { width: 320, height: 650 },
  isMobile: true,
  hasTouch: true,
  reducedMotion: "reduce",
};

function connectedAdmin({ notifications = [] } = {}) {
  const policy = settingsReviewFixture();
  return {
    route(route, account) {
      const { pathname } = new URL(route.request().url());
      if (pathname === "/api/user/notifications") {
        return route.fulfill({ json: notifications });
      }
      if (pathname === "/api/user/connectivity") {
        return route.fulfill({
          json: {
            run_mode: "proxy",
            run_mode_source: "admin",
            default_run_mode: "gateway",
            proxy_url: "",
            proxy_url_source: "env",
            available_modes: ["remote", "gateway", "proxy"],
            personal_copilot_available: true,
            personal_copilot_connected: true,
            personal_copilot_active: true,
            personal_copilot_github_login: "review-developer",
            personal_copilot_status: "active",
          },
        });
      }
      return policy.route(route, account);
    },
  };
}

async function assertOnScreen(page, locator) {
  await locator.waitFor();
  const box = await locator.boundingBox();
  const { width, height } = page.viewportSize();
  assert.ok(
    box &&
      box.x >= -1 &&
      box.y >= -1 &&
      box.x + box.width <= width + 1 &&
      box.y + box.height <= height + 1,
    `${await locator.ariaSnapshot()} at ${JSON.stringify(box)} in ${width}×${height}`
  );
  return box;
}

test(
  "mobile chat and task layouts keep content and actions reachable",
  { skip: process.env.MOBILE_LAYOUT_BROWSER_TEST !== "1", timeout: 90_000 },
  async (t) => {
    const { chromium } = await loadPlaywright(
      process.env.CHAT_PLAYWRIGHT_MODULE
    );
    const browser = await chromium.launch({
      headless: true,
      executablePath: process.env.CHAT_CHROMIUM_PATH,
    });
    const server = await staticServer();
    t.after(() => browser.close());
    t.after(() => server.close());

    await t.test(
      "connected admin controls fit one row from tablet through desktop",
      async () => {
        const { page, context } = await authenticatedPage(
          browser,
          server,
          connectedAdmin(),
          "admin"
        );
        try {
          await page
            .getByRole("button", { name: /^Open Connections/ })
            .waitFor();
          await page.evaluate(() => document.fonts.ready);
          const toolbar = page.getByRole("banner");
          for (const width of [
            640, 667, 768, 800, 832, 1024, 1280, 1376, 1440, 1536,
          ]) {
            await page.setViewportSize({ width, height: 800 });
            const rows = await toolbar
              .locator("button:visible")
              .evaluateAll((buttons) =>
                buttons.map((button) => button.getBoundingClientRect().y)
              );
            assert.ok(
              Math.max(...rows) - Math.min(...rows) <= 1,
              "Toolbar wrapped at " + width
            );
          }
        } finally {
          await context.close();
        }
      }
    );

    await t.test("320px header, welcome, and popovers", async () => {
      const { page, context, pageErrors } = await authenticatedPage(
        browser,
        server,
        connectedAdmin(),
        "admin",
        phone
      );
      try {
        await page.getByRole("button", { name: /^Open Connections/ }).waitFor();
        await page.evaluate(() => document.fonts.ready);
        const toolbar = page.getByRole("banner");
        const account = toolbar.getByRole("button", { name: /^Account menu/ });
        const starter = page.locator(".starter-card").first();
        await starter.waitFor();
        const touch = { isPrimary: true, pointerType: "touch", pointerId: 11 };
        await starter.dispatchEvent("pointerdown", touch);
        assert.equal(
          await starter.evaluate((el) => getComputedStyle(el).scale),
          "none"
        );
        await starter.dispatchEvent("pointerup", touch);
        await page.emulateMedia({ reducedMotion: "no-preference" });
        await starter
          .locator(".starter-label")
          .dispatchEvent("pointerdown", touch);
        await page.waitForFunction(
          () =>
            getComputedStyle(document.querySelector(".starter-card")).scale ===
            "0.98"
        );
        await starter.dispatchEvent("pointercancel", touch);
        await page.waitForFunction(
          () =>
            getComputedStyle(document.querySelector(".starter-card")).scale ===
            "none"
        );
        await page.emulateMedia({ reducedMotion: "reduce" });
        const [tasksBox, accountBox] = await Promise.all([
          assertOnScreen(
            page,
            toolbar.getByRole("button", { name: "Scheduled tasks" })
          ),
          assertOnScreen(page, account),
        ]);
        assert.ok(
          Math.abs(tasksBox.y - accountBox.y) <= 1,
          "account stays on the main controls row"
        );
        const welcome = page.getByRole("heading", {
          name: "What should your agents work on?",
        });
        const conversation = page.getByRole("region", { name: "Conversation" });
        const headingBox = await assertOnScreen(page, welcome);
        const conversationBox = await conversation.boundingBox();
        assert.ok(
          headingBox.y >= conversationBox.y,
          "the welcome heading starts inside the scrollport"
        );
        assert.equal(await conversation.evaluate((node) => node.scrollTop), 0);

        await account.press("ArrowDown");
        const accountMenu = page.getByRole("menu", { name: /^Account menu/ });
        await assertOnScreen(page, accountMenu);
        const settings = accountMenu.getByRole("menuitem", {
          name: "Account settings",
        });
        await settings.and(page.locator(":focus")).waitFor();
        await page.keyboard.press("Escape");
        await account.and(page.locator(":focus")).waitFor();

        const threads = toolbar.getByRole("button", {
          name: "Threads",
          exact: true,
        });
        await threads.press("Enter");
        await page.getByRole("region", { name: "Thread history" }).waitFor();
        await page.keyboard.press("Escape");
        await threads.and(page.locator(":focus")).waitFor();

        await page.setViewportSize({ width: 375, height: 320 });
        const attach = page.getByRole("button", { name: "Attach files" });
        const send = page.getByRole("button", { name: "Send message" });
        for (const control of [attach, send]) {
          const { width, height } = await assertOnScreen(page, control);
          assert.ok(width >= 44 && height >= 44);
        }
        await attach.tap();
        const attachmentMenu = page.getByRole("menu", { name: "Attach files" });
        await assertOnScreen(page, attachmentMenu);
        await page.keyboard.press("Escape");
        await attach.and(page.locator(":focus")).waitFor();
        assert.deepEqual(pageErrors, []);
      } finally {
        await context.close();
      }
    });

    await t.test(
      "short portrait and landscape with multiple notices",
      async () => {
        const notifications = ["Graph", "Jira", "Polarion", "Confluence"].map(
          (service, index) => ({
            id: index + 1,
            code: `${service.toLowerCase()}_token_expired`,
            severity: "error",
            title: `${service} token expired`,
            message: "Update the credential to keep using this service.",
            action_label: "Update token",
            action_target: "tokens",
            action_params: { service: service.toLowerCase() },
          })
        );
        const { page, context, pageErrors } = await authenticatedPage(
          browser,
          server,
          connectedAdmin({ notifications }),
          "admin",
          { ...phone, colorScheme: "dark" }
        );
        try {
          const notices = page.getByRole("region", {
            name: "Notifications",
            exact: true,
          });
          await notices.getByText("Graph token expired").waitFor();
          const conversation = page.getByRole("region", {
            name: "Conversation",
          });
          const draft = page.getByRole("textbox", {
            name: "Message",
            exact: true,
          });
          const send = page.getByRole("button", { name: "Send message" });
          for (const viewport of [
            phone.viewport,
            { width: 375, height: 390 },
            { width: 667, height: 320 },
          ]) {
            await page.setViewportSize(viewport);
            await draft.fill("A draft stays visible while reading notices");
            await assertOnScreen(page, draft);
            await assertOnScreen(page, send);
            assert.ok((await assertOnScreen(page, conversation)).height >= 48);
            if (viewport.height > 480) {
              assert.ok(
                await notices.evaluate(
                  (node) => node.scrollHeight > node.clientHeight
                ),
                "notices scroll independently of the composer"
              );
            } else {
              await assertOnScreen(
                page,
                page.getByRole("button", { name: "4 notifications" })
              );
            }
          }
          await page.getByRole("button", { name: "4 notifications" }).click();
          const noticeList = page.getByRole("dialog", {
            name: "Notifications",
          });
          await assertOnScreen(page, noticeList);
          await noticeList
            .getByRole("button", { name: "Update token" })
            .last()
            .click();
          await page
            .getByRole("tab", { name: "Tokens", selected: true })
            .waitFor();
          // Closing via an action button must not return focus to the notice trigger.
          await page.waitForTimeout(50);
          assert.notEqual(
            await page.evaluate(() =>
              document.activeElement?.textContent?.trim()
            ),
            "4 notifications"
          );
          assert.deepEqual(pageErrors, []);
        } finally {
          await context.close();
        }
      }
    );

    await t.test(
      "five draft attachments fit above the composer on a short phone",
      async () => {
        const policy = connectedAdmin();
        const thread = {
          values: { messages: [], files: {}, todos: [] },
          tasks: [],
          next: [],
          checkpoint: {
            thread_id: "mobile-draft",
            checkpoint_id: "head",
            checkpoint_ns: "",
          },
          parent_checkpoint: null,
          metadata: {},
          created_at: "2026-12-09T00:00:00Z",
        };
        const { page, context, pageErrors } = await authenticatedPage(
          browser,
          { ...server, baseUrl: `${server.baseUrl}?threadId=mobile-draft` },
          {
            route(route, account) {
              const request = route.request();
              const { pathname } = new URL(request.url());
              if (pathname.endsWith("/history"))
                return route.fulfill({ json: [thread] });
              if (pathname.endsWith("/state"))
                return route.fulfill({ json: thread });
              if (pathname.endsWith("/uploads")) {
                const filename = request
                  .postDataBuffer()
                  ?.toString()
                  .match(/filename="([^"]+)"/)?.[1];
                assert.ok(filename);
                return route.fulfill({
                  json: {
                    upload_id: filename,
                    filename,
                    kind: "document",
                    byte_size: 7,
                    media_type: "text/plain",
                    state_files_key: `/uploads/${filename}`,
                  },
                });
              }
              return policy.route(route, account);
            },
          },
          "developer",
          { ...phone, viewport: { width: 375, height: 390 } }
        );
        try {
          const draft = page.getByRole("textbox", {
            name: "Message",
            exact: true,
          });
          await draft.fill("Review these files");
          const files = Array.from({ length: 5 }, (_, index) => ({
            name: `weekly-status-review-attachment-${index}.txt`,
            mimeType: "text/plain",
            buffer: Buffer.from("fixture"),
          }));
          await page.locator('input[type="file"]').setInputFiles(files);
          const attachments = page.getByRole("list", {
            name: "Attachments",
            exact: true,
          });
          const last = attachments.getByRole("button", {
            name: `Remove ${files.at(-1).name}`,
          });
          await last.waitFor();
          await page.waitForFunction(
            () =>
              document.querySelectorAll(
                '[aria-label="Attachments"] [data-state="ready"]'
              ).length === 5
          );
          await last.focus();
          await assertOnScreen(page, last);
          await assertOnScreen(page, draft);
          await assertOnScreen(
            page,
            page.getByRole("button", { name: "Send message" })
          );
          assert.deepEqual(pageErrors, []);
        } finally {
          await context.close();
        }
      }
    );

    await t.test(
      "landscape task editor keeps a gutter and visible actions",
      async () => {
        const { page, context, pageErrors } = await authenticatedPage(
          browser,
          server,
          connectedAdmin(),
          "admin",
          { ...phone, viewport: { width: 667, height: 320 } }
        );
        try {
          await page.getByRole("button", { name: "Scheduled tasks" }).tap();
          await page.getByRole("button", { name: "New task" }).tap();
          const editor = page.getByRole("dialog", { name: "Schedule a task" });
          const dialogBox = await assertOnScreen(page, editor);
          assert.ok(dialogBox.x >= 12 && dialogBox.x + dialogBox.width <= 655);
          const nameBox = await assertOnScreen(
            page,
            editor.getByLabel("Task name")
          );
          const save = editor.getByRole("button", { name: "Save task" });
          const saveBox = await assertOnScreen(page, save);
          const footerBox = await editor.locator("footer").boundingBox();
          assert.ok(nameBox.y + nameBox.height <= footerBox.y);
          await editor
            .getByLabel("What should the agent do?")
            .fill("Summarize the latest updates.");
          await editor.getByLabel("Execution mode", { exact: true }).focus();
          assert.equal((await assertOnScreen(page, save)).y, saveBox.y);
          assert.deepEqual(pageErrors, []);
        } finally {
          await context.close();
        }
      }
    );
  }
);
