import assert from "node:assert/strict";
import test from "node:test";
import {
  staticServer,
  authenticatedPage,
  makePolicyFixture,
} from "./tool-permissions-browser-fixture.mjs";
import { loadPlaywright } from "./browser-fixtures.mjs";
import { agentWelcome } from "../src/lib/agent-welcome.ts";

async function assertFeatureContrast(page) {
  const symbols = page.locator(
    ".starter-symbol, .settings-panel .section-symbol"
  );
  await page.locator(".settings-panel .section-symbol").waitFor();
  const samples = await symbols.evaluateAll((tiles) => {
    // Resolve both rgb() and color-mix() results to sRGB channels.
    const ctx = document.createElement("canvas").getContext("2d");
    function luminance(color) {
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
      if (a !== 255) throw new Error(`Expected opaque color, got ${color}`);
      const linear = (v) =>
        v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
      return (
        0.2126 * linear(r / 255) +
        0.7152 * linear(g / 255) +
        0.0722 * linear(b / 255)
      );
    }
    function contrast(foreground, background) {
      const a = luminance(foreground);
      const b = luminance(background);
      return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    }
    return tiles.map((tile) => {
      const icon = getComputedStyle(tile.querySelector("svg"));
      const card = tile.closest(".starter-card");
      const style = card && getComputedStyle(card);
      return {
        name: tile.parentElement.textContent,
        icon: contrast(icon.stroke, getComputedStyle(tile).backgroundColor),
        border: style && contrast(style.borderTopColor, style.backgroundColor),
      };
    });
  });
  assert.equal(samples.length, 5);
  for (const { name, icon, border } of samples) {
    assert.ok(icon >= 6, `${name} icon contrast is ${icon}`);
    if (border !== null)
      assert.ok(border >= 1.3, `${name} border contrast is ${border}`);
  }
}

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
      // A translating 44px button can measure just under 44px mid-transition.
      await welcome.evaluate((section) =>
        Promise.all(
          section.getAnimations().map((animation) => animation.finished)
        )
      );
      const viewport = page.viewportSize();
      for (const [width, height] of [
        [320, 568],
        [375, 680],
        [375, 720],
      ]) {
        await page.setViewportSize({ width, height });
        const lastPrompt = await welcome
          .getByRole("button")
          .last()
          .boundingBox();
        const composer = await page
          .getByRole("form", { name: "Message composer" })
          .boundingBox();
        assert.ok(
          lastPrompt.height >= 44 &&
            lastPrompt.y + lastPrompt.height <= composer.y &&
            composer.y + composer.height <= height,
          `Every starter and the message field fit at ${width}×${height}`
        );
      }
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
          cards: palette(".starter-card", "backgroundColor"),
          routes: palette(".workflow-paths path", "stroke"),
        };
      });
      assert.equal(new Set(colors.symbols).size, 4);
      assert.equal(new Set(colors.cards).size, 1);
      assert.deepEqual(colors.routes, colors.symbols);
      const starterGrid = welcome.locator(".starter-grid");
      assert.equal(
        await starterGrid.evaluate(
          (el) => getComputedStyle(el).transitionDelay
        ),
        "0.05s"
      );
      const account = page.getByRole("button", { name: /Account menu for/ });
      const chevron = account.locator("svg");
      await account.click();
      assert.equal(
        await chevron.evaluate((el) => getComputedStyle(el).transitionProperty),
        "rotate"
      );
      await page.keyboard.press("Escape");
      await account.press("ArrowDown");
      const focusedItem = page
        .getByRole("menuitem")
        .and(page.locator(":focus"));
      assert.equal(
        await focusedItem.evaluate((el) => getComputedStyle(el).outlineWidth),
        "2px"
      );
      assert.equal(
        await chevron.evaluate((el) => getComputedStyle(el).transitionDuration),
        "0s"
      );
      await page.keyboard.press("Escape");
      assert.ok(await account.evaluate((el) => el.matches(":focus")));
      const theme = page.getByRole("button", { name: "Switch to night mode" });
      const workspace = page.getByRole("button", {
        name: "Workspace",
        exact: true,
      });
      await workspace.hover();
      const tip = page.locator('[data-slot="tooltip-content"]');
      await tip.filter({ hasText: "Workspace" }).waitFor();
      const themeBox = await theme.boundingBox();
      await page.mouse.move(
        themeBox.x + themeBox.width / 2,
        themeBox.y + themeBox.height / 2,
        { steps: 12 }
      );
      assert.equal(
        await tip
          .filter({ hasText: "Switch to night mode" })
          .getAttribute("data-state"),
        "instant-open"
      );
      await theme.click();
      const day = page.getByRole("button", { name: "Switch to day mode" });
      assert.equal(await day.locator(".lucide-sun").count(), 1);
      assert.equal(
        await day
          .locator("svg")
          .first()
          .evaluate((el) => getComputedStyle(el).transitionProperty),
        "opacity, scale"
      );
      await workspace.click();
      await assertFeatureContrast(page);
      await day.press("Enter");
      assert.equal(
        await theme
          .locator("svg")
          .first()
          .evaluate((el) => getComputedStyle(el).transitionDuration),
        "0s"
      );
      await assertFeatureContrast(page);
      const tabs = page.locator('.settings-panel [role="tab"]');
      await tabs.first().press("ArrowRight");
      assert.equal(
        await tabs
          .and(page.locator(":focus"))
          .evaluate((el) => getComputedStyle(el).transitionDuration),
        "0s"
      );
      await workspace.click();
      await tabs.first().waitFor({ state: "hidden" });
      await triage.hover();
      await page.waitForFunction(() => {
        const path = document.querySelector(
          ".workflow-routes path:nth-child(3)"
        );
        return path && getComputedStyle(path).opacity === "1";
      });
      assert.equal(await branches.count(), 4);
      assert.equal(
        await branches.first().evaluate((el) => getComputedStyle(el).opacity),
        "0.4"
      );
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
      assert.equal(
        await starterGrid.evaluate(
          (el) => getComputedStyle(el).transitionDelay
        ),
        "0s"
      );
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
        .getByRole("button", { name: "Plot signals or perception" })
        .click();
      assert.match(
        await message.inputValue(),
        /Plot .* from .*MAT or MF4 filename.*Jira comment draft/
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
