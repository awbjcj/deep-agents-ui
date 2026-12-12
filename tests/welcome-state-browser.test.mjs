import assert from "node:assert/strict";
import test from "node:test";
import {
  staticServer,
  authenticatedPage,
  makePolicyFixture,
} from "./tool-permissions-browser-fixture.mjs";
import { loadPlaywright } from "./browser-fixtures.mjs";
import { agentWelcome } from "../src/lib/agent-welcome.ts";

const saved = {
  values: {
    messages: [
      { type: "human", id: "q", content: "Show the ticket." },
      {
        type: "ai",
        id: "a",
        content: "Prioritize `VSDA-118`.\n\n> Coverage is 2 of 3 tickets.",
      },
    ],
    todos: [],
    files: {},
  },
  tasks: [],
  next: [],
  metadata: {},
  checkpoint: { thread_id: "saved", checkpoint_id: "head", checkpoint_ns: "" },
  parent_checkpoint: null,
  created_at: "2026-11-01T12:00:00Z",
};

test(
  "new conversations offer editable starter prompts and Markdown shows no stray syntax",
  {
    skip: process.env.WELCOME_STATE_BROWSER_TEST !== "1",
    timeout: 120000,
  },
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
    const policy = {
      async route(route, account) {
        const path = new URL(route.request().url()).pathname;
        const json = (body) =>
          route.fulfill({
            contentType: "application/json",
            body: JSON.stringify(body),
          });
        if (path.endsWith("/threads/saved/history")) return json([saved]);
        if (path.endsWith("/runs")) return json([]);
        if (path.endsWith("/threads/search")) return json([]);
        if (path.endsWith("/assistants/search")) {
          const graph = route.request().postDataJSON().graph_id;
          return json([
            {
              assistant_id: `${graph}-system`,
              graph_id: graph,
              created_at: "2026-11-01T12:00:00Z",
              updated_at: "2026-11-01T12:00:00Z",
              config: {},
              metadata: { created_by: "system" },
              version: 1,
              name: graph,
              context: {},
            },
          ]);
        }
        return fallback.route(route, account);
      },
    };
    try {
      const { page, context, pageErrors } = await authenticatedPage(
        browser,
        server,
        policy,
        "admin"
      );
      const welcome = page.getByRole("region", {
        name: "What should your agents work on?",
      });
      await welcome.waitFor();
      assert.equal(await welcome.getByRole("list").count(), 0);
      assert.equal(await welcome.getByRole("button").count(), 4);
      const message = page.getByRole("textbox", { name: "Message" });
      const triage = welcome.getByRole("button", {
        name: "Split the triage queue",
        exact: true,
      });
      const release = welcome.getByRole("button", {
        name: "Review a release report",
        exact: true,
      });

      await page.evaluate(() => document.fonts.ready);
      const viewport = page.viewportSize();
      await page.setViewportSize({ width: 320, height: 568 });
      const lastPrompt = await welcome.getByRole("button").last().boundingBox();
      const composer = await page
        .getByRole("form", { name: "Message composer" })
        .boundingBox();
      assert.ok(
        lastPrompt.y + lastPrompt.height <= composer.y &&
          composer.y + composer.height <= 568,
        "Every starter and the message field fit a short phone"
      );
      await page.setViewportSize(viewport);
      const branches = welcome.locator(".workflow-routes path");
      const colors = await welcome.evaluate((section) => {
        const palette = (selector, property) =>
          Array.from(
            section.querySelectorAll(selector),
            (node) => getComputedStyle(node)[property]
          );
        return {
          symbols: palette(".starter-symbol", "backgroundColor"),
          routes: palette(".workflow-paths path", "stroke"),
        };
      });
      assert.equal(new Set(colors.symbols).size, 4);
      assert.deepEqual(colors.routes, colors.symbols);
      await triage.hover();
      await page.waitForFunction(() => {
        const path = document.querySelector(
          ".workflow-routes path:nth-child(3)"
        );
        return path && getComputedStyle(path).opacity === "1";
      });
      assert.equal(await branches.count(), 4);
      await triage.click();
      const triagePrompt = await message.inputValue();
      assert.match(triagePrompt, /Jira Problems.*\[project\].*Teams message/);
      assert.equal(
        await page.evaluate(() => document.activeElement?.ariaLabel),
        "Message"
      );

      await release.click();
      assert.match(
        await message.inputValue(),
        /^Find .*release email.*FTP report.*draft a reply/,
        "An untouched starter prompt is replaced"
      );

      await message.press("End");
      await message.type(" Include a CSV of the failures.");
      const draft = await message.inputValue();
      await triage.click();
      assert.equal(
        await message.inputValue(),
        `${draft}\n\n${triagePrompt}`,
        "An edited draft is kept"
      );

      assert.equal(
        await welcome.evaluate((el) => getComputedStyle(el).transitionProperty),
        "opacity, transform"
      );
      await page.emulateMedia({ reducedMotion: "reduce" });
      assert.notEqual(
        await welcome.evaluate((el) => getComputedStyle(el).transitionProperty),
        "opacity, transform",
        "Reduced motion leaves the welcome view without its rise transition"
      );

      assert.equal(
        await branches
          .first()
          .evaluate((el) => getComputedStyle(el).transitionDuration),
        "0s"
      );
      // The selected agent lives in the URL, as it does after switching in the app.
      for (const graph of ["VSDA Jira Agent", "VSDA Planner Agent"]) {
        await page.goto(
          `${server.baseUrl}?assistantId=${encodeURIComponent(graph)}`,
          { waitUntil: "domcontentloaded" }
        );
        const { headline, prompts } = agentWelcome(graph);
        const region = page.getByRole("region", { name: headline });
        await region.waitFor();
        assert.equal(await region.getAttribute("data-agent"), graph);
        assert.equal(
          await welcome.count(),
          0,
          "Only the selected welcome is visible"
        );
        await message.fill("");
        for (const { title, prompt } of prompts) {
          await region
            .getByRole("button", { name: title, exact: true })
            .click();
          assert.equal(await message.inputValue(), prompt);
        }
      }
      await page.goto(
        `${server.baseUrl}?assistantId=${encodeURIComponent("VSDA Log Analyzer Agent")}`
      );
      const logWelcome = page.getByRole("region", {
        name: "Which recording should we investigate?",
      });
      const starters = logWelcome.getByRole("button");
      await starters.first().waitFor();
      for (const panelWidth of [340, 620]) {
        await logWelcome.evaluate((section, width) => {
          section.style.width = width + "px";
        }, panelWidth);
        const first = await starters.nth(0).boundingBox();
        const second = await starters.nth(1).boundingBox();
        assert.equal(first.y === second.y, panelWidth === 620);
      }
      await logWelcome
        .getByRole("button", { name: "Plot signals for Jira" })
        .click();
      assert.match(
        await message.inputValue(),
        /Plot .* from .*Aspera Shares URL.*Jira comment draft/
      );
      await context.close();
      assert.deepEqual(pageErrors, []);

      const thread = await authenticatedPage(
        browser,
        { ...server, baseUrl: `${server.baseUrl}?threadId=saved` },
        policy,
        "admin"
      );
      const code = thread.page.locator("code", { hasText: "VSDA-118" });
      await code.waitFor();
      assert.equal(
        await code.evaluate((el) => getComputedStyle(el, "::before").content),
        "none",
        "Inline code shows no literal backticks"
      );
      const quote = thread.page.locator("blockquote p");
      assert.equal(
        await quote.evaluate((el) => getComputedStyle(el, "::before").content),
        "none",
        "Blockquotes show no decorative quote marks"
      );
      assert.equal(
        await thread.page
          .getByRole("region", { name: "What should your agents work on?" })
          .count(),
        0,
        "Saved conversations do not show the welcome view"
      );
      assert.deepEqual(thread.pageErrors, []);
      await thread.context.close();
    } finally {
      await browser.close();
      await server.close();
    }
  }
);
