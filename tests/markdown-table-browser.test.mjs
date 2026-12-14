import assert from "node:assert/strict";
import test from "node:test";
import {
  authenticatedPage,
  makePolicyFixture,
  staticServer,
} from "./tool-permissions-browser-fixture.mjs";
import { clippedSettingsTabs, loadPlaywright } from "./browser-fixtures.mjs";

const WIDE_TABLE_MARKDOWN = [
  "Here is a prose paragraph to check the wider conversation canvas.",
  "",
  "### Compact table",
  "| Key | Value |",
  "| --- | --- |",
  "| Mode | Production |",
  "| Status | Ready |",
  "",
  "### Long-content table",
  "| ID | Owner | Detailed Rationale | Mitigation Strategy |",
  "| --- | --- | --- | --- |",
  "| REQ-101 | Platform Team | This requirement governs deterministic timing across the sensor fusion pipeline under worst-case thermal throttling and concurrent diagnostic logging on the vehicle gateway. | Isolate real-time tasks onto dedicated CPU cores with bounded ring buffers and continuous deadline telemetry. |",
  "",
  "### Wide multi-column table",
  "| Component | Owner | Version | Region | Latency P50 | Latency P99 | Error Budget | Notes |",
  "| --- | --- | --- | --- | ---: | ---: | ---: | --- |",
  "| Telemetry Ingestion Gateway | Core Infra | 4.18.2 | us-east-1 | 12 ms | 48 ms | 99.95% | Handles burst frames from 40k connected vehicles with backpressure enabled. |",
  "| Diagnostic Rules Evaluator | Safety Systems | 2.9.0 | eu-central-1 | 19 ms | 74 ms | 99.99% | Evaluates ISO-26262 preconditions and publishes structured alerts to dispatchers. |",
  "",
  "> Nested table inside a quote:",
  ">",
  "> | Field | Details |",
  "> | --- | --- |",
  "> | Scope | Nested tables remain inside their quote block |",
].join("\n");

test(
  "wider chat canvas, wide table breakout, expand dialog, and non-wrapping admin tabs",
  { skip: process.env.MARKDOWN_TABLE_BROWSER_TEST !== "1", timeout: 120000 },
  async () => {
    const { chromium } = await loadPlaywright(
      process.env.CHAT_PLAYWRIGHT_MODULE
    );
    const browser = await chromium.launch({
      headless: true,
      executablePath: process.env.CHAT_CHROMIUM_PATH,
    });
    const server = await staticServer();
    const state = {
      values: {
        messages: [
          { id: "q1", type: "human", content: "Show the tables." },
          { id: "a1", type: "ai", content: WIDE_TABLE_MARKDOWN },
        ],
        files: {},
        todos: [],
      },
      tasks: [],
      next: [],
      checkpoint: {
        thread_id: "wide-tables",
        checkpoint_id: "head",
        checkpoint_ns: "",
      },
      parent_checkpoint: null,
      metadata: {},
      created_at: "2026-11-01T00:00:00Z",
    };
    const fallback = makePolicyFixture();
    const policy = {
      route(route, account) {
        const path = new URL(route.request().url()).pathname;
        const json = (body) =>
          route.fulfill({
            contentType: "application/json",
            body: JSON.stringify(body),
          });
        if (path.endsWith("/history")) return json([state]);
        if (path.endsWith("/state")) return json(state);
        if (path.endsWith("/runs") || path.endsWith("/response-jobs"))
          return json([]);
        if (path.endsWith("/threads/search")) return json([]);
        return fallback.route(route, account);
      },
    };
    try {
      const { page, context, pageErrors, consoleErrors } =
        await authenticatedPage(
          browser,
          { ...server, baseUrl: `${server.baseUrl}?threadId=wide-tables` },
          policy,
          "admin"
        );
      await page.getByText("Wide multi-column table").waitFor();

      for (const theme of ["light", "dark"]) {
        if (theme === "dark") {
          await page
            .getByRole("button", { name: "Switch to night mode" })
            .click();
        }
        // Desktop wide viewport: prose column is wider (76rem = 1216px),
        // compact table matches prose, long-content & 8-col tables break out
        // symmetrically beyond prose with zero document overflow.
        await page.setViewportSize({ width: 1920, height: 1000 });
        await page.waitForFunction(() => {
          const prose = document.querySelector(".markdown-wide-tables");
          return prose && prose.getBoundingClientRect().width >= 1200;
        });
        const desktop = await page.evaluate(() => {
          const conv = document
            .getElementById("conversation")
            .getBoundingClientRect();
          const prose = document
            .querySelector(".markdown-wide-tables")
            .getBoundingClientRect();
          const shells = [
            ...document.querySelectorAll('[data-slot="markdown-table"]'),
          ].map((el) => {
            const box = el.getBoundingClientRect();
            return {
              width: box.width,
              left: box.left,
              right: box.right,
              overflows: el.dataset.overflows === "true",
            };
          });
          const quote = document
            .querySelector("blockquote")
            .getBoundingClientRect();
          return {
            docOverflow: document.documentElement.scrollWidth > innerWidth,
            conv,
            prose,
            shells,
            quote,
          };
        });
        assert.equal(desktop.docOverflow, false);
        assert.ok(desktop.prose.width >= 1200, "chat canvas is much wider");
        assert.ok(
          Math.abs(desktop.shells[0].width - desktop.prose.width) < 2,
          "compact table stays flush with prose"
        );
        assert.ok(
          desktop.shells[1].width > desktop.prose.width + 80,
          "long-content table expands beyond prose column"
        );
        assert.ok(
          desktop.shells[2].width > desktop.prose.width + 200,
          "many-column table expands beyond prose column"
        );
        for (const shell of [desktop.shells[1], desktop.shells[2]]) {
          const leftMargin = shell.left - desktop.conv.left;
          const rightMargin = desktop.conv.right - shell.right;
          assert.ok(
            Math.abs(leftMargin - rightMargin) < 4,
            "expanded table stays centered in conversation"
          );
          assert.ok(leftMargin >= 20 && rightMargin >= 20);
        }
        // Nested table inside blockquote stays inside its blockquote bounds.
        assert.ok(
          desktop.shells[3].left >= desktop.quote.left - 1 &&
            desktop.shells[3].right <= desktop.quote.right + 1,
          "nested table stays contained inside blockquote"
        );

        // Mobile and tablet widths stay within viewport with zero doc overflow.
        for (const width of [320, 768]) {
          await page.setViewportSize({ width, height: 900 });
          await page.waitForFunction(
            () => document.documentElement.scrollWidth <= innerWidth
          );
          assert.equal(
            await page.evaluate(
              () => document.documentElement.scrollWidth <= innerWidth
            ),
            true,
            `${theme} ${width}: no horizontal document overflow`
          );
        }
      }

      // Overflowing table exposes Expand dialog and closes on Escape.
      await page.setViewportSize({ width: 768, height: 900 });
      const expandButton = page
        .getByRole("button", { name: "Expand markdown table" })
        .first();
      await expandButton.waitFor();
      await expandButton.click();
      const dialog = page.getByRole("dialog");
      await dialog.waitFor();
      await dialog
        .getByRole("region", { name: "Expanded markdown table" })
        .waitFor();
      await page.keyboard.press("Escape");
      await dialog.waitFor({ state: "hidden" });

      // Admin panel opens at decreased 576px width with zero tab wrapping even
      // when the widest tab ("Code analysis") is active; Threads opens at 320px.
      await page.setViewportSize({ width: 1440, height: 1000 });
      await page.getByRole("button", { name: "Threads", exact: true }).click();
      await page
        .getByRole("button", { name: "Admin console", exact: true })
        .click();
      const admin = page.locator("#admin-panel");
      await admin.waitFor();
      await page.waitForFunction(() => {
        const panel = document.getElementById("admin-panel");
        return panel && Math.abs(panel.getBoundingClientRect().width - 576) < 2;
      });
      const threadsBox = await page.locator("#thread-history").boundingBox();
      assert.ok(
        Math.abs(threadsBox.width - 320) < 2,
        `expected threads panel ~320px, got ${threadsBox.width}`
      );
      const nav = admin.getByRole("tablist", { name: "Admin sections" });
      await nav
        .getByRole("tab", { name: "Code analysis", exact: true })
        .click();
      assert.deepEqual(
        await clippedSettingsTabs(nav),
        [],
        "no admin top tabs wrap or clip at 576px"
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
