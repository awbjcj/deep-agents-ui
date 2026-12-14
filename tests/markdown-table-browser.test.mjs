import assert from "node:assert/strict";
import test from "node:test";
import {
  authenticatedPage,
  staticServer,
} from "./tool-permissions-browser-fixture.mjs";
import { settingsReviewFixture } from "./settings-review-fixture.mjs";
import { clippedSettingsTabs, loadPlaywright } from "./browser-fixtures.mjs";

const WIDE_TABLE_MARKDOWN = [
  "Service health and deployment history.",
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
  "### Deployment history",
  "| Release | Status |",
  "| --- | --- |",
  ...Array.from({ length: 50 }, (_, i) => `| Release ${i + 1} | Ready |`),
  "",
  "> Nested table inside a quote:",
  ">",
  "> | Field | Details |",
  "> | --- | --- |",
  "> | Scope | Nested tables remain inside their quote block |",
  "",
  "### Service checks",
  "| Service | Team | Version | Region | Median | P99 | Availability | Notes |",
  "| --- | --- | --- | --- | ---: | ---: | ---: | --- |",
  ...Array.from(
    { length: 60 },
    (_, i) =>
      `| Telemetry gateway ${i + 1} | Core Infrastructure | 4.18.${i} | us-east-1 | 12 ms | 48 ms | 99.95% | ${i === 59 ? "trace-" + "a".repeat(240) : "All latency and error budget checks passed during the latest rollout."} |`
  ),
].join("\n");

async function checkAlignment(page) {
  const layout = await page.evaluate(() => {
    const conversation = document.getElementById("conversation");
    const composer = document
      .querySelector(".composer-surface")
      .getBoundingClientRect();
    const prose = conversation.querySelector(".prose");
    const tables = [
      ...prose.querySelectorAll(':scope > [data-slot="markdown-table"]'),
    ];
    const quote = prose.querySelector("blockquote").getBoundingClientRect();
    const nested = prose
      .querySelector('blockquote [data-slot="markdown-table"]')
      .getBoundingClientRect();
    const frame = conversation.getBoundingClientRect();
    return {
      count: tables.length,
      aligned: [prose, ...tables].every((el) => {
        const bounds = el.getBoundingClientRect();
        return (
          Math.abs(bounds.left - composer.left) < 1 &&
          Math.abs(bounds.right - composer.right) < 1 &&
          el.scrollWidth <= el.clientWidth
        );
      }),
      centered:
        Math.abs(frame.left + frame.right - composer.left - composer.right) < 2,
      nested: nested.left >= quote.left && nested.right <= quote.right,
      fits:
        document.documentElement.scrollWidth <= innerWidth &&
        conversation.scrollWidth <= conversation.clientWidth &&
        frame.bottom <= composer.top + 1 &&
        composer.bottom <= innerHeight,
    };
  });
  assert.deepEqual(layout, {
    count: 5,
    aligned: true,
    centered: true,
    nested: true,
    fits: true,
  });
}

async function axes(region) {
  return region.evaluate((el) => ({
    horizontal: el.scrollWidth > el.clientWidth,
    vertical: el.scrollHeight > el.clientHeight,
  }));
}

test(
  "tables keep the chat column aligned, scroll on either axis and expand with keyboard focus",
  { skip: process.env.MARKDOWN_TABLE_BROWSER_TEST !== "1", timeout: 120000 },
  async () => {
    const { chromium } = await loadPlaywright(
      process.env.CHAT_PLAYWRIGHT_MODULE
    );
    const browser = await chromium.launch({
      headless: true,
      ignoreDefaultArgs: ["--hide-scrollbars"],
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
    const fallback = settingsReviewFixture();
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
        if (
          path.endsWith("/threads/search") ||
          path.endsWith("/code-analysis/jobs")
        )
          return json([]);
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

      await page.evaluate(() => document.fonts.ready);
      const regions = page.getByRole("region", {
        name: "Markdown table",
        exact: true,
      });
      const large = regions.last();
      const expand = page
        .getByRole("button", { name: "Expand markdown table" })
        .last();
      const conversation = page.locator("#conversation");

      for (const theme of ["light", "dark"]) {
        if (theme === "dark") {
          await page.emulateMedia({ reducedMotion: "reduce" });
          await page
            .getByRole("button", { name: "Switch to night mode" })
            .click();
        }
        for (const [width, height] of [
          [320, 640],
          [768, 900],
          [1280, 720],
          [1920, 1000],
        ]) {
          await page.setViewportSize({ width, height });
          await checkAlignment(page);
          assert.deepEqual(await axes(large), {
            horizontal: true,
            vertical: true,
          });
        }
        assert.deepEqual(await axes(regions.first()), {
          horizontal: false,
          vertical: false,
        });
        for (const i of [1, 2]) {
          assert.deepEqual(await axes(regions.nth(i)), {
            horizontal: true,
            vertical: false,
          });
        }
        assert.deepEqual(await axes(regions.nth(3)), {
          horizontal: false,
          vertical: true,
        });
        await page.getByText("50 rows · 2 columns").waitFor();
        await page.getByText("60 rows · 8 columns").waitFor();

        await large.evaluate((el) => {
          el.scrollTo(0, 0);
          el.scrollIntoView({ block: "center" });
        });
        await large.focus();
        const position = await conversation.evaluate((el) => el.scrollTop);
        await large.hover();
        await page.mouse.wheel(0, 240);
        const viewport = await large.elementHandle();
        await page.waitForFunction((el) => el.scrollTop > 0, viewport);
        const start = await large.evaluate((el) => el.scrollTop);
        await page.keyboard.press("ArrowRight");
        await page.keyboard.press("PageDown");
        await page.waitForFunction(
          ({ viewport, start }) =>
            viewport.scrollLeft > 0 && viewport.scrollTop > start,
          { viewport, start }
        );
        assert.equal(
          await conversation.evaluate((el) => el.scrollTop),
          position
        );
        assert.ok(
          await large.evaluate(
            (el) =>
              Math.abs(
                el.querySelector("thead").getBoundingClientRect().top -
                  el.getBoundingClientRect().top
              ) < 1
          ),
          "headers stay in view when scrolling"
        );
        await large.evaluate((el) =>
          el.scrollTo(el.scrollWidth, el.scrollHeight)
        );
        assert.ok(
          await large.evaluate((el) => {
            const last = el.querySelector("tbody tr:last-child td:last-child");
            const bounds = last.getBoundingClientRect();
            const viewport = el.getBoundingClientRect();
            return (
              bounds.right <= viewport.right + 1 &&
              bounds.bottom <= viewport.bottom + 1 &&
              last.scrollWidth <= last.clientWidth
            );
          }),
          "the last long unbroken value wraps inside its cell"
        );

        const width = theme === "dark" ? 375 : 768;
        await page.setViewportSize({ width, height: 900 });
        const inlineWidth = (await large.boundingBox()).width;
        if (theme === "light") await expand.press("Enter");
        else await expand.click();
        const dialog = page.getByRole("dialog");
        const expanded = dialog.getByRole("region", {
          name: "Expanded markdown table",
        });
        await expanded.waitFor();
        assert.deepEqual(await axes(expanded), {
          horizontal: true,
          vertical: true,
        });
        assert.ok((await expanded.boundingBox()).width >= inlineWidth);
        await page.keyboard.press("Escape");
        await dialog.waitFor({ state: "hidden" });
        await expand.and(page.locator(":focus")).waitFor();
      }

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
      await checkAlignment(page);
      const nav = admin.getByRole("tablist", { name: "Admin sections" });
      await nav
        .getByRole("tab", { name: "Code analysis", exact: true })
        .click();
      assert.deepEqual(
        await clippedSettingsTabs(nav),
        [],
        "no admin top tabs wrap or clip at 576px"
      );

      const handle = page.getByRole("separator", {
        name: "Resize thread history",
      });
      await handle.press("End");
      await checkAlignment(page);
      await handle.press("Home");
      await checkAlignment(page);

      assert.deepEqual(pageErrors, []);
      assert.deepEqual(consoleErrors, []);
      await context.close();
    } finally {
      await browser.close();
      await server.close();
    }
  }
);
