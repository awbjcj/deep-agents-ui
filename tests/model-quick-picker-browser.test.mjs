import assert from "node:assert/strict";
import test from "node:test";
import { mkdir } from "node:fs/promises";
import {
  staticServer,
  authenticatedPage,
  makePolicyFixture,
} from "./tool-permissions-browser-fixture.mjs";
import { loadPlaywright } from "./browser-fixtures.mjs";

const MODELS = [
  {
    provider: "anthropic",
    model: "claude-sonnet-5-5",
    supports_effort: true,
    efforts: ["low", "medium", "high", "max"],
    supports_thinking: true,
    supports_task_budget: true,
    supports_unlimited_output: true,
    thinking_required: false,
    disabled_thinking_efforts: ["low", "medium", "high"],
    recommended_effort: "medium",
    recommended_max_tokens: 16384,
  },
  {
    provider: "openai",
    model: "gpt-6",
    supports_effort: true,
    efforts: ["low", "medium", "high"],
    supports_thinking: false,
    supports_unlimited_output: true,
    thinking_required: false,
    recommended_effort: "high",
    recommended_max_tokens: 32768,
    max_output_tokens: 35001,
  },
];

test(
  "composer model picker edits model, effort, and output cap from the keyboard",
  { skip: process.env.MODEL_PICKER_BROWSER_TEST !== "1", timeout: 60000 },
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
    const puts = [];
    let effective = {
      provider: "anthropic",
      model: "claude-sonnet-5-5",
      effort: "medium",
      thinking: false,
      max_tokens: 8192,
    };
    const selection = () => ({ ...effective, preset: "balanced", effective });
    const state = {
      values: { messages: [], files: {}, todos: [] },
      tasks: [],
      next: [],
      checkpoint: { thread_id: "picker", checkpoint_id: "head" },
      parent_checkpoint: null,
      metadata: {},
      created_at: "2026-11-01T00:00:00Z",
    };
    const policy = {
      route(route, account) {
        const request = route.request();
        const path = new URL(request.url()).pathname;
        const json = (body) =>
          route.fulfill({
            contentType: "application/json",
            body: JSON.stringify(body),
          });
        if (path === "/api/user/allowed-models")
          return json({ models: MODELS });
        if (path === "/api/user/model") {
          if (request.method() === "PUT") {
            const body = request.postDataJSON();
            puts.push(body);
            effective = { ...effective, ...body };
          }
          return json(selection());
        }
        if (path.endsWith("/history")) return json([state]);
        if (path.endsWith("/state")) return json(state);
        if (
          path.endsWith("/runs") ||
          path.endsWith("/threads/search") ||
          path.endsWith("/response-jobs")
        )
          return json([]);
        return fallback.route(route, account);
      },
    };
    try {
      const { page, context, pageErrors, consoleErrors } =
        await authenticatedPage(
          browser,
          { ...server, baseUrl: `${server.baseUrl}?threadId=picker` },
          policy,
          "developer"
        );
      const trigger = page.getByRole("button", { name: /^Model: / });
      const approval = page.getByRole("combobox", { name: /^Approval mode:/ });
      const hint = page.locator(".composer-surface .composer-keys");
      await trigger.waitFor();
      await approval.waitFor();
      await page
        .getByRole("button", {
          name: "Model: Claude Sonnet 5.5 Medium · 8K",
        })
        .waitFor();
      assert.equal(
        await trigger.getAttribute("aria-description"),
        "Medium effort, 8,192 max output tokens"
      );
      assert.equal(
        await trigger.textContent(),
        "Claude Sonnet 5.5 Medium · 8K"
      );

      // Sits between the approval mode and the skills/files instructions.
      const [approvalBox, triggerBox, hintBox] = await Promise.all(
        [approval, trigger, hint].map((el) => el.boundingBox())
      );
      assert.ok(approvalBox.x + approvalBox.width <= triggerBox.x);
      assert.ok(triggerBox.x + triggerBox.width <= hintBox.x);
      assert.ok(
        Math.abs(
          approvalBox.y +
            approvalBox.height / 2 -
            (triggerBox.y + triggerBox.height / 2)
        ) < 2
      );
      await page.getByText("Medium · 8K", { exact: true }).waitFor();
      await page.getByText("Claude Sonnet 5.5", { exact: true }).waitFor();

      const shots = process.env.MODEL_PICKER_EVIDENCE;
      if (shots) await mkdir(shots, { recursive: true });

      await trigger.click();
      const list = page.getByRole("listbox", { name: "Model" });
      await list.waitFor();
      assert.equal(
        await list.evaluate((el) => el === document.activeElement),
        true,
        "the model list takes focus on open"
      );
      const options = list.getByRole("option");
      assert.equal(await options.count(), 2);
      assert.deepEqual(await options.allInnerTexts(), [
        "Claude Sonnet 5.5\nAnthropic",
        "GPT-6\nOpenAI",
      ]);
      assert.equal(await options.nth(0).getAttribute("aria-selected"), "true");
      const budget = page.getByLabel("Task budget (tokens)");
      await budget.fill("64000");
      await page.getByRole("button", { name: "Apply", exact: true }).click();
      await expectEventually(() =>
        assert.equal(puts.at(-1)?.task_budget, 64000)
      );
      await list.focus();
      if (shots) {
        await settled(page);
        await page.screenshot({ path: `${shots}/picker-open.png` });
      }

      await page.keyboard.press("ArrowDown");
      await page.keyboard.press("Enter");
      await page.getByText("Saved", { exact: true }).waitFor();
      assert.deepEqual(puts.at(-1), {
        provider: "openai",
        model: "gpt-6",
        effort: "high",
        thinking: null,
        max_tokens: 32768,
        task_budget: null,
      });
      assert.equal(await options.nth(1).getAttribute("aria-selected"), "true");
      assert.equal(
        await page.getByRole("switch", { name: /Adaptive thinking/ }).count(),
        0,
        "thinking is hidden for models without it"
      );

      await page.keyboard.press("Tab");
      const effort = page.getByRole("slider", { name: "Reasoning effort" });
      assert.equal(
        await effort.evaluate((el) => el === document.activeElement),
        true
      );
      assert.equal(await effort.getAttribute("aria-valuetext"), "High");
      await page.keyboard.press("ArrowLeft");
      assert.equal(await effort.getAttribute("aria-valuetext"), "Medium");
      await page.getByText("Saved", { exact: true }).waitFor();

      const track = await effort.boundingBox();
      const trackY = track.y + track.height / 2;
      const savesBeforeDrag = puts.length;
      await page.mouse.move(track.x + track.width / 2, trackY);
      await page.mouse.down();
      await page.mouse.move(track.x + 7, trackY, { steps: 4 });
      assert.equal(await effort.getAttribute("aria-valuetext"), "Low");
      // Wait past the autosave delay while the pointer is still held.
      await page.waitForTimeout(450);
      assert.equal(puts.length, savesBeforeDrag, "dragging previews the level");
      await page.mouse.move(track.x + track.width - 7, trackY, { steps: 4 });
      await page.mouse.up();
      await expectEventually(() => assert.equal(puts.at(-1)?.effort, "high"));
      await effort.press("ArrowLeft");
      await page.mouse.wheel(0, 120);
      assert.equal(await effort.getAttribute("aria-valuetext"), "Medium");

      await page.keyboard.press("Tab");
      const cap = page.getByRole("spinbutton", { name: "Output cap" });
      assert.equal(
        await cap.evaluate((el) => el === document.activeElement),
        true
      );
      await page.keyboard.press("ArrowDown");
      assert.equal(await cap.getAttribute("aria-valuenow"), "24576");
      assert.equal(await cap.getAttribute("aria-valuemax"), "35001");
      await cap.press("ArrowUp");
      await cap.press("ArrowUp");
      await cap.press("ArrowUp");
      assert.equal(await cap.getAttribute("aria-valuenow"), "35001");
      assert.equal(
        await page
          .getByRole("button", { name: "Increase output cap" })
          .isDisabled(),
        true
      );
      await expectEventually(() =>
        assert.equal(puts.at(-1)?.max_tokens, 35001)
      );
      await page.getByRole("button", { name: "Unlimited output" }).click();
      await expectEventually(() => assert.equal(puts.at(-1)?.max_tokens, 0));
      assert.equal(await cap.count(), 0, "Unlimited hides the numeric editor");
      const enableCap = page.getByRole("button", { name: "Use a token cap" });
      await enableCap.press("ArrowRight");
      assert.equal(await cap.count(), 0);
      await enableCap.click();
      await cap.focus();
      await page.keyboard.press("ArrowDown");
      assert.equal(await cap.getAttribute("aria-valuenow"), "24576");
      if (shots) {
        await settled(page);
        await page.screenshot({ path: `${shots}/picker-edited.png` });
      }

      await page.keyboard.press("Escape");
      await list.waitFor({ state: "hidden" });
      // Radix restores focus in a separate task after the popover unmounts.
      await trigger.and(page.locator(":focus")).waitFor({ timeout: 1000 });
      await page
        .getByRole("button", {
          name: "Model: GPT-6 Medium · 24K",
        })
        .waitFor();
      assert.equal(
        await trigger.getAttribute("aria-description"),
        "Medium effort, 24,576 max output tokens"
      );
      await expectEventually(() =>
        assert.deepEqual(puts.at(-1), {
          provider: "openai",
          model: "gpt-6",
          effort: "medium",
          thinking: null,
          max_tokens: 24576,
          task_budget: null,
        })
      );

      for (const width of [320, 768, 1024, 1440]) {
        await page.setViewportSize({ width, height: 900 });
        const boxes = await Promise.all(
          [approval, trigger].map((el) => el.boundingBox())
        );
        const centers = boxes.map((box) => box.y + box.height / 2);
        assert.ok(
          Math.abs(centers[0] - centers[1]) < 2,
          `Picker shares the controls row at ${width}px`
        );
        assert.equal(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth
          ),
          true,
          `No horizontal overflow at ${width}px`
        );
        await trigger.click();
        const panel = await list.boundingBox();
        assert.ok(panel.x >= 0 && panel.x + panel.width <= width);
        if (shots) {
          await settled(page);
          await page.screenshot({ path: `${shots}/picker-${width}.png` });
        }
        await page.keyboard.press("Escape");
        await list.waitFor({ state: "hidden" });
      }

      assert.deepEqual(pageErrors, []);
      assert.deepEqual(consoleErrors, []);
      await context.close();
    } finally {
      await browser.close();
      await server.close();
    }
  }
);

test(
  "composer model picker keeps a saved model and reports failed saves",
  { skip: process.env.MODEL_PICKER_BROWSER_TEST !== "1", timeout: 60000 },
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
    let effective = {
      provider: "anthropic",
      model: "claude-sonnet-5-5",
      effort: "medium",
      thinking: false,
      max_tokens: 8192,
    };
    let slowNextGet = false;
    let failPuts = false;
    let holdNextPut;
    let available = MODELS;
    const state = {
      values: { messages: [], files: {}, todos: [] },
      tasks: [],
      next: [],
      checkpoint: { thread_id: "picker", checkpoint_id: "head" },
      parent_checkpoint: null,
      metadata: {},
      created_at: "2026-11-01T00:00:00Z",
    };
    const policy = {
      async route(route, account) {
        const request = route.request();
        const path = new URL(request.url()).pathname;
        const json = (body, status = 200) =>
          route.fulfill({
            status,
            contentType: "application/json",
            body: JSON.stringify(body),
          });
        if (path === "/api/user/allowed-models")
          return json({ models: available });
        if (path === "/api/user/model") {
          if (request.method() === "PUT") {
            if (holdNextPut) {
              const held = holdNextPut;
              holdNextPut = null;
              await held;
              return json({ detail: "Save failed" }, 503);
            }
            if (failPuts) return json({ detail: "Model not allowed" }, 403);
            effective = { ...effective, ...request.postDataJSON() };
            return json({ ...effective, preset: "balanced", effective });
          }
          // Snapshot now: a slow response must carry the pre-save selection.
          const snapshot = { ...effective, preset: "balanced", effective };
          if (slowNextGet) {
            slowNextGet = false;
            await new Promise((resolve) => setTimeout(resolve, 1500));
          }
          return json(snapshot);
        }
        if (path.endsWith("/history")) return json([state]);
        if (path.endsWith("/state")) return json(state);
        if (
          path.endsWith("/runs") ||
          path.endsWith("/threads/search") ||
          path.endsWith("/response-jobs")
        )
          return json([]);
        return fallback.route(route, account);
      },
    };
    try {
      const { page, context, pageErrors } = await authenticatedPage(
        browser,
        { ...server, baseUrl: `${server.baseUrl}?threadId=picker` },
        policy,
        "developer"
      );
      const trigger = page.getByRole("button", { name: /^Model: / });
      await page
        .getByRole("button", { name: /^Model: Claude Sonnet 5\.5\b/ })
        .waitFor();

      // The open-time refresh reads the old selection, but answers only after
      // the new model has been saved; it must not revert the picker.
      slowNextGet = true;
      await trigger.click();
      const list = page.getByRole("listbox", { name: "Model" });
      await list.waitFor();
      await page.keyboard.press("ArrowDown");
      await page.keyboard.press("Enter");
      await page.keyboard.press("Escape");
      await list.waitFor({ state: "hidden" });
      await expectEventually(() => assert.equal(effective.model, "gpt-6"));
      await page.waitForTimeout(2000);
      await page.getByRole("button", { name: /^Model: GPT-6\b/ }).waitFor();
      assert.equal(
        await page.getByRole("button", { name: /^Model: Claude/ }).count(),
        0,
        "a load that overlapped the save is not adopted"
      );

      failPuts = true;
      await trigger.click();
      await list.waitFor();
      await page.keyboard.press("ArrowUp");
      await page.keyboard.press("Enter");
      await page.getByText("Not saved", { exact: true }).waitFor();
      assert.equal(await page.getByText("Saved", { exact: true }).count(), 0);
      assert.equal(
        await list.getByRole("option").nth(1).getAttribute("aria-selected"),
        "true",
        "the draft reverts to the saved model"
      );
      await page.keyboard.press("Escape");
      await list.waitFor({ state: "hidden" });

      failPuts = false;
      await trigger.click();
      await list.waitFor();
      assert.equal(
        await page.getByText("Not saved", { exact: true }).count(),
        0,
        "a reopened picker does not repeat an earlier failure"
      );
      // A delayed failure for an older choice must not discard the newer edit.
      let release;
      holdNextPut = new Promise((resolve) => {
        release = resolve;
      });
      const effort = page.getByRole("slider", { name: "Reasoning effort" });
      await effort.press("ArrowLeft");
      await expectEventually(() => assert.equal(holdNextPut, null));
      await effort.press("ArrowLeft");
      await page.keyboard.press("Escape");
      await list.waitFor({ state: "hidden" });
      release();
      await expectEventually(() => assert.equal(effective.effort, "low"));

      effective = { ...effective, effort: "retired", task_budget: 64000 };
      await trigger.click();
      const apply = page.getByRole("button", { name: "Use High effort" });
      await apply.waitFor();
      const changeCap = page.getByRole("button", {
        name: "Decrease output cap",
      });
      assert.equal(await changeCap.isDisabled(), true);
      assert.equal(
        await page
          .getByRole("button", { name: "Clear", exact: true })
          .isDisabled(),
        true
      );
      await apply.click();
      await expectEventually(() => assert.equal(effective.effort, "high"));
      assert.equal(await changeCap.isEnabled(), true);

      await page.keyboard.press("Escape");
      await list.waitFor({ state: "hidden" });
      available = MODELS.map((model) => ({
        ...model,
        supports_unlimited_output: false,
      }));
      effective = { ...effective, max_tokens: 0, effort: "low" };
      await trigger.click();
      const capAction = page.getByRole("button", { name: "Use 32,768 tokens" });
      await capAction.waitFor({ timeout: 5000 });
      assert.equal(effective.max_tokens, 0);
      await capAction.click();
      await expectEventually(() => assert.equal(effective.max_tokens, 32768));
      assert.equal(effective.effort, "low");

      // Another control's edit also replaces a cap the route cannot use.
      await page.keyboard.press("Escape");
      await list.waitFor({ state: "hidden" });
      effective = { ...effective, max_tokens: 0, effort: "low" };
      await trigger.click();
      await capAction.waitFor({ timeout: 5000 });
      await effort.press("ArrowRight");
      await expectEventually(() => assert.notEqual(effective.effort, "low"));
      assert.notEqual(effective.max_tokens, 0);

      assert.deepEqual(pageErrors, []);
      await context.close();
    } finally {
      await browser.close();
      await server.close();
    }
  }
);

test(
  "model surfaces keep an external save when an older read finishes later",
  { skip: process.env.MODEL_PICKER_BROWSER_TEST !== "1", timeout: 60000 },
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
    const initial = {
      provider: "anthropic",
      model: "claude-sonnet-5-5",
      effort: "medium",
      thinking: false,
      max_tokens: 8192,
    };
    let effective = { ...initial };
    let delayedGet = null;
    const pendingReads = [];
    const puts = [];
    const state = {
      values: { messages: [], files: {}, todos: [] },
      tasks: [],
      next: [],
      checkpoint: { thread_id: "picker", checkpoint_id: "head" },
      parent_checkpoint: null,
      metadata: {},
      created_at: "2026-11-01T00:00:00Z",
    };
    const policy = {
      async route(route, account) {
        const request = route.request();
        const path = new URL(request.url()).pathname;
        const json = (body) =>
          route.fulfill({
            contentType: "application/json",
            body: JSON.stringify(body),
          });
        if (path === "/api/user/allowed-models")
          return json({ models: MODELS });
        if (path === "/api/user/model") {
          if (request.method() === "PUT") {
            const body = request.postDataJSON();
            puts.push(body);
            effective = { ...effective, ...body };
            return json({ ...effective, preset: "balanced", effective });
          }
          const snapshot = {
            ...effective,
            preset: "balanced",
            effective: { ...effective },
          };
          if (delayedGet) {
            const delay = delayedGet;
            delayedGet = null;
            delay.request = request;
            delay.markStarted();
            await delay.released;
          }
          return json(snapshot);
        }
        if (path.endsWith("/history")) return json([state]);
        if (path.endsWith("/state")) return json(state);
        if (
          path.endsWith("/runs") ||
          path.endsWith("/threads/search") ||
          path.endsWith("/response-jobs")
        )
          return json([]);
        return fallback.route(route, account);
      },
    };
    function delayNextGet() {
      let started;
      let release;
      const startedPromise = new Promise((resolve) => (started = resolve));
      const released = new Promise((resolve) => (release = resolve));
      delayedGet = {
        started: startedPromise,
        markStarted: started,
        released,
        release,
      };
      pendingReads.push(release);
      return delayedGet;
    }
    async function releaseRead(page, delay) {
      const response = page.waitForResponse(
        (res) => res.request() === delay.request
      );
      delay.release();
      await (await response).finished();
      // Let the resolved fetch and its React update run before asserting.
      await page.waitForTimeout(150);
    }
    async function openPage() {
      return authenticatedPage(
        browser,
        { ...server, baseUrl: `${server.baseUrl}?threadId=picker` },
        policy,
        "developer"
      );
    }
    try {
      // A picker refresh starts first; a save in Workspace > Models then wins.
      const first = await openPage();
      const { page } = first;
      const trigger = page.getByRole("button", { name: /^Model: / });
      await page
        .getByRole("button", { name: /^Model: Claude Sonnet 5\.5\b/ })
        .waitFor();
      const pickerRead = delayNextGet();
      await trigger.click();
      await pickerRead.started;
      await page.keyboard.press("Escape");
      await page
        .getByRole("button", { name: "Workspace", exact: true })
        .click();
      await page.getByRole("tab", { name: "Models" }).click();
      const modelSelect = page.locator("#model-select");
      await modelSelect.click();
      await page.getByRole("option", { name: /GPT-6/ }).click();
      await page.getByRole("button", { name: "Save custom settings" }).click();
      await page.getByRole("button", { name: /^Model: GPT-6\b/ }).waitFor();
      await releaseRead(page, pickerRead);
      assert.match(await trigger.getAttribute("aria-label"), /^Model: GPT-6\b/);

      // Hold the next refresh too, so it cannot mask a stale draft before edit.
      await page.getByRole("button", { name: "Close workspace panel" }).click();
      const editRead = delayNextGet();
      await trigger.click();
      await editRead.started;
      await page
        .getByRole("slider", { name: "Reasoning effort" })
        .press("ArrowLeft");
      await page.keyboard.press("Escape");
      await expectEventually(() => {
        assert.equal(puts.at(-1)?.model, "gpt-6");
        assert.equal(puts.at(-1)?.effort, "medium");
      });
      await releaseRead(page, editRead);
      assert.deepEqual(first.pageErrors, []);
      await first.context.close();

      // The reverse direction: the Models panel is still loading when the
      // composer saves. Its old read must not replace the new selection.
      effective = { ...initial };
      puts.length = 0;
      const second = await openPage();
      const otherPage = second.page;
      const otherTrigger = otherPage.getByRole("button", { name: /^Model: / });
      await otherPage
        .getByRole("button", { name: /^Model: Claude Sonnet 5\.5\b/ })
        .waitFor();
      await otherPage
        .getByRole("button", { name: "Workspace", exact: true })
        .click();
      const panelRead = delayNextGet();
      await otherPage.getByRole("tab", { name: "Models" }).click();
      await panelRead.started;
      await otherPage.evaluate(() => {
        window.modelEvents = [];
        window.addEventListener("vsda-model-selection-changed", (event) => {
          window.modelEvents.push(event.detail.effective.model);
        });
      });
      await otherTrigger.click();
      await otherPage.getByRole("option", { name: /GPT-6/ }).click();
      await otherPage.keyboard.press("Escape");
      await otherPage
        .getByRole("button", { name: /^Model: GPT-6\b/ })
        .waitFor();
      await expectEventually(() => assert.equal(effective.model, "gpt-6"));
      await otherPage.waitForFunction(() =>
        window.modelEvents.includes("gpt-6")
      );
      await releaseRead(otherPage, panelRead);
      const otherSelect = otherPage.locator("#model-select");
      await otherSelect.waitFor();
      assert.match(await otherSelect.innerText(), /GPT-6/);
      await otherPage
        .getByRole("slider", { name: "Reasoning effort" })
        .press("ArrowLeft");
      await expectEventually(() => {
        assert.equal(puts.at(-1)?.model, "gpt-6");
        assert.equal(puts.at(-1)?.effort, "medium");
      });
      assert.deepEqual(second.pageErrors, []);
      await second.context.close();
    } finally {
      for (const release of pendingReads) release();
      await browser.close();
      await server.close();
    }
  }
);

/** Let open/close transitions settle so screenshots show the final frame. */
function settled(page) {
  return page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((a) => a.effect?.getTiming().iterations !== Infinity)
        .map((a) => a.finished.catch(() => {}))
    )
  );
}

async function expectEventually(check, timeout = 3000) {
  const deadline = Date.now() + timeout;
  for (;;) {
    try {
      return check();
    } catch (error) {
      if (Date.now() > deadline) throw error;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
  }
}
