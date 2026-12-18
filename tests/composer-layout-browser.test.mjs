import assert from "node:assert/strict";
import test from "node:test";
import { mkdir } from "node:fs/promises";
import {
  staticServer,
  authenticatedPage,
  makePolicyFixture,
} from "./tool-permissions-browser-fixture.mjs";
import { loadPlaywright } from "./browser-fixtures.mjs";

test(
  "composer keeps controls aligned and reveals jobs only when available",
  { skip: process.env.COMPOSER_LAYOUT_BROWSER_TEST !== "1", timeout: 60000 },
  async () => {
    const { chromium } = await loadPlaywright(
      process.env.CHAT_PLAYWRIGHT_MODULE
    );
    const browser = await chromium.launch({
      headless: true,
      executablePath: process.env.CHAT_CHROMIUM_PATH,
    });
    const server = await staticServer();
    const fallback = makePolicyFixture();
    let jobs = [];
    let jobLists = 0;
    let resolveInitialJobs;
    const initialJobs = new Promise((resolve) => {
      resolveInitialJobs = resolve;
    });
    const state = {
      values: { messages: [], files: {}, todos: [] },
      tasks: [],
      next: [],
      checkpoint: {
        thread_id: "layout",
        checkpoint_id: "head",
        checkpoint_ns: "",
      },
      parent_checkpoint: null,
      metadata: {},
      created_at: "2026-10-27T00:00:00Z",
    };
    const policy = {
      route(route, account) {
        const path = new URL(route.request().url()).pathname;
        const json = (body) =>
          route.fulfill({
            contentType: "application/json",
            body: JSON.stringify(body),
          });
        if (path.endsWith("/threads/layout/uploads")) {
          return json({
            file_id: "notes",
            filename: "notes.txt",
            kind: "document",
            byte_size: 5,
            state_files_key: "/notes.txt",
          });
        }
        if (path.endsWith("/response-jobs")) {
          jobLists++;
          resolveInitialJobs();
          return json(jobs);
        }
        if (path.endsWith("/response-jobs/job")) {
          if (route.request().method() === "DELETE") {
            jobs = [];
            return route.fulfill({ status: 204 });
          }
          return json(jobs[0]);
        }
        if (path.endsWith("/history")) return json([state]);
        if (path.endsWith("/state")) return json(state);
        if (path.endsWith("/runs") || path.endsWith("/threads/search"))
          return json([]);
        if (path.endsWith("/skills")) {
          return json({
            entries: [],
            library_revision: 1,
            system_revision: "test",
            limits: Object.fromEntries(
              [
                "skill_file_bytes",
                "supporting_file_bytes",
                "package_bytes",
                "files_per_package",
                "skills_per_account",
                "account_text_bytes",
                "upload_bytes",
                "path_characters",
                "path_segments",
                "name_characters",
                "description_characters",
                "worker_request_bytes",
                "broker_response_bytes",
                "snapshot_chunk_bytes",
              ].map((key) => [key, 100000])
            ),
          });
        }
        return fallback.route(route, account);
      },
    };
    try {
      const { page, context, pageErrors, consoleErrors } =
        await authenticatedPage(
          browser,
          { ...server, baseUrl: `${server.baseUrl}?threadId=layout` },
          policy,
          "developer"
        );
      const input = page.getByRole("textbox", { name: "Message", exact: true });
      const attachment = page.getByRole("button", { name: "Attach files" });
      const approvalMode = page.getByRole("combobox", {
        name: /^Approval mode:/,
      });
      const background = page.getByRole("button", {
        name: "Background jobs",
        exact: true,
      });
      const hint = page.locator(".composer-surface .composer-keys");
      const labels = [
        "$ Skills",
        "@ Mention files",
        "Shift+Enter New line",
        "Enter Send",
      ];
      await input.waitFor();
      await approvalMode.waitFor();
      for (const key of ["ArrowDown", "ArrowUp"]) {
        await attachment.press(key);
        const upload = page.getByRole("menuitem", { name: /^Upload file/ });
        await upload.and(page.locator(":focus")).waitFor();
        assert.deepEqual(
          await upload.evaluate((el) => {
            const style = getComputedStyle(el);
            return [style.outlineWidth, style.transitionDuration];
          }),
          ["2px", "0s"]
        );
        await page.keyboard.press("Escape");
        await attachment.and(page.locator(":focus")).waitFor();
      }
      const headerPadding = await page
        .locator("header")
        .first()
        .evaluate((header) =>
          Number.parseFloat(getComputedStyle(header).paddingLeft)
        );
      assert.ok(
        headerPadding >= 10,
        "utility spacing overrides the global reset"
      );
      const newThreadColor = await page
        .getByRole("button", { name: "New Thread", exact: true })
        .evaluate((button) => getComputedStyle(button).backgroundColor);
      assert.notEqual(newThreadColor, "rgba(0, 0, 0, 0)");
      const welcome = await page
        .getByRole("heading", { name: "What should your agents work on?" })
        .boundingBox();
      assert.ok(Math.abs(welcome.x + welcome.width / 2 - 720) < 3);
      await initialJobs;
      assert.ok(jobLists > 0);
      assert.equal(await background.count(), 0);
      assert.equal(
        await page.getByRole("button", { name: "Chat options" }).count(),
        0
      );
      await hint.waitFor();
      assert.deepEqual(
        await hint.locator(":scope > span").allTextContents(),
        labels
      );
      assert.equal(
        await hint
          .locator("kbd")
          .evaluateAll(
            (keys) => new Set(keys.map((key) => key.offsetHeight)).size
          ),
        1
      );
      await input.fill("Keep this draft");
      assert.equal(await hint.isVisible(), true);
      await input.press("Shift+Enter");
      await input.press("a");
      assert.equal(await input.inputValue(), "Keep this draft\na");
      await input.fill("");

      jobs = [{ id: "job", model: "test-model", status: "completed" }];
      await page.evaluate(() => window.dispatchEvent(new Event("focus")));
      await background.waitFor();
      for (const width of [320, 768, 800, 808, 1024, 1440]) {
        await page.setViewportSize({ width, height: 900 });
        const boxes = await Promise.all(
          [attachment, approvalMode, background].map((control) =>
            control.boundingBox()
          )
        );
        const centers = boxes.map((box) => box.y + box.height / 2);
        assert.ok(
          Math.max(...centers) - Math.min(...centers) < 2,
          `Controls share a row at ${width}px`
        );
        assert.equal(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth
          ),
          true
        );
        const shortcuts = page.getByRole("button", {
          name: "Message shortcuts",
        });
        const visibleHint = (await shortcuts.isVisible()) ? shortcuts : hint;
        const hintBox = await visibleHint.boundingBox();
        assert.ok(
          Math.abs(hintBox.y + hintBox.height / 2 - centers[0]) < 2,
          "Instructions share the controls row"
        );
        const sendBox = await page
          .getByRole("button", { name: "Send message", exact: true })
          .boundingBox();
        assert.ok(
          hintBox.x + hintBox.width <= sendBox.x,
          `Shortcuts and Send do not overlap at ${width}px`
        );
        assert.ok(
          Math.abs(sendBox.y + sendBox.height / 2 - centers[0]) < 2,
          `Send stays on the controls row at ${width}px`
        );
        if (await shortcuts.isVisible()) {
          await shortcuts.click();
          await page.getByRole("tooltip").waitFor();
          assert.deepEqual(
            await page
              .getByRole("tooltip")
              .locator(".composer-keys > span")
              .allTextContents(),
            labels
          );
          await page.keyboard.press("Escape");
          await page.getByRole("tooltip").waitFor({ state: "hidden" });
        }
        if (process.env.COMPOSER_LAYOUT_EVIDENCE) {
          await mkdir(process.env.COMPOSER_LAYOUT_EVIDENCE, {
            recursive: true,
          });
          await page.screenshot({
            path: `${process.env.COMPOSER_LAYOUT_EVIDENCE}/composer-${width}.png`,
          });
        }
      }
      await background.focus();
      await page.keyboard.press("Enter");
      const dialog = page.getByRole("dialog");
      await dialog.getByText("test-model", { exact: true }).waitFor();
      await dialog
        .getByRole("button", { name: "Delete stored response", exact: true })
        .click();
      await dialog
        .getByText("No background jobs yet", { exact: true })
        .waitFor();
      await page.keyboard.press("Escape");
      await background.waitFor({ state: "hidden" });
      // Radix restores focus after the exiting dialog unmounts.
      await dialog.waitFor({ state: "detached" });
      await page.waitForFunction(
        (el) => el === document.activeElement,
        await input.elementHandle(),
        { timeout: 2000 }
      );
      assert.equal(await approvalMode.isVisible(), true);
      const form = page.getByRole("form", { name: "Message composer" });
      const target = form.locator(".composer-drop-target");
      const draft = await input.inputValue();
      const bounds = await form.boundingBox();
      const dataTransfer = await page.evaluateHandle(() => {
        const data = new DataTransfer();
        data.items.add(
          new File(["notes"], "notes.txt", { type: "text/plain" })
        );
        return data;
      });
      const drag = (el, type) => el.dispatchEvent(type, { dataTransfer });
      await drag(input, "dragenter");
      await drag(input, "dragover");
      await drag(attachment, "dragenter");
      await drag(input, "dragleave");
      assert.equal(await target.getAttribute("data-active"), "true");
      assert.deepEqual(await form.boundingBox(), bounds);
      await drag(attachment, "dragleave");
      assert.equal(await target.getAttribute("data-active"), "false");
      await drag(input, "dragenter");
      await drag(input, "drop");
      await dataTransfer.dispose();
      assert.equal(await target.getAttribute("data-active"), "false");
      const chip = form.locator('.attachment-chip[data-state="ready"]');
      await chip.waitFor({ timeout: 5000 });
      assert.match(await chip.innerText(), /notes.txt/);
      assert.equal(await input.inputValue(), draft);
      assert.match(
        await chip.evaluate((el) => getComputedStyle(el).transitionProperty),
        /opacity, scale/
      );
      await page.emulateMedia({ reducedMotion: "reduce", contrast: "more" });
      assert.equal(
        await target.evaluate((el) => getComputedStyle(el).backdropFilter),
        "none"
      );
      assert.equal(
        await chip.evaluate((el) => getComputedStyle(el).transitionDuration),
        "0s"
      );
      assert.deepEqual(pageErrors, []);
      assert.deepEqual(consoleErrors, []);
      await context.close();
    } finally {
      await browser.close();
      await server.close();
    }
  }
);
