import assert from "node:assert/strict";
import test from "node:test";
import {
  staticServer,
  authenticatedPage,
  makePolicyFixture,
} from "./tool-permissions-browser-fixture.mjs";
import { loadPlaywright } from "./browser-fixtures.mjs";

test(
  "the built chat distinguishes proposal, approval and actual dispatch over LangGraph SSE",
  {
    skip: process.env.TOOL_PROGRESS_BROWSER_TEST !== "1",
    timeout: 60000,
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
    const human = { type: "human", id: "human", content: "Read the sample" };
    const state = {
      values: {
        messages: [
          { type: "human", id: "old", content: "Tool progress example" },
        ],
        todos: [],
        files: {},
      },
      tasks: [],
      next: [],
      metadata: {},
      parent_checkpoint: null,
      checkpoint: {
        thread_id: "progress",
        checkpoint_id: "head",
        checkpoint_ns: "",
      },
      created_at: "2026-12-22T12:00:00Z",
    };
    const policy = {
      async route(route, account) {
        const path = new URL(route.request().url()).pathname;
        const json = (body) =>
          route.fulfill({
            contentType: "application/json",
            body: JSON.stringify(body),
          });
        if (path.endsWith("/threads/progress/history")) return json([state]);
        if (path.endsWith("/threads/progress/state")) return json(state);
        if (
          path.endsWith("/threads/search") ||
          path.endsWith("/threads/progress/runs")
        )
          return json([]);
        return fallback.route(route, account);
      },
    };
    try {
      const { page, pageErrors } = await authenticatedPage(
        browser,
        { ...server, baseUrl: server.baseUrl + "?threadId=progress" },
        policy,
        "developer"
      );
      // A controlled stream keeps the real SDK parser, callbacks and projection
      // in the test. Each frame waits until the browser has rendered the last.
      await page.addInitScript(() => {
        sessionStorage.setItem("vsda:measure-turn", "1");
        const original = window.fetch.bind(window);
        window.fetch = (input, init) => {
          const url = new URL(
            input instanceof Request ? input.url : input,
            location.href
          );
          if (!url.pathname.endsWith("/runs/stream"))
            return original(input, init);
          const encoder = new TextEncoder();
          const body = new ReadableStream({
            start(controller) {
              window.emitFrame = (type, data) => {
                controller.enqueue(
                  encoder.encode(
                    "event: " +
                      type +
                      "\ndata: " +
                      JSON.stringify(data) +
                      "\n\n"
                  )
                );
                if (type === "end") controller.close();
              };
            },
          });
          return Promise.resolve(
            new Response(body, {
              headers: {
                "content-type": "text/event-stream",
                "content-location": "/threads/progress/runs/run-ui",
              },
            })
          );
        };
      });
      await page.reload();
      page.setDefaultTimeout(7500);
      await page
        .getByText("Tool progress example", { exact: true })
        .first()
        .waitFor();
      await page
        .getByRole("textbox", { name: "Message", exact: true })
        .fill(human.content);
      await page
        .getByRole("button", { name: "Send message", exact: true })
        .click();
      await page.waitForFunction(() => !!window.emitFrame);
      const emit = (type, data) =>
        page.evaluate(([t, d]) => window.emitFrame(t, d), [type, data]);
      const call = {
        id: "call_read",
        name: "sample_read",
        type: "tool_call",
        args: { query: "EXAMPLE_ARGUMENT" },
      };
      const ai = {
        type: "ai",
        id: "model",
        content: [
          {
            type: "reasoning",
            encrypted_content: "SEALED",
            summary: [
              { type: "summary_text", text: "Checking available sources." },
            ],
          },
        ],
        tool_calls: [call],
      };
      const values = (...items) => ({
        ...state.values,
        messages: [human, ...items],
      });
      const progress = (phase, extra = {}) => ({
        kind: "tool_progress",
        tool_call_id: call.id,
        name: call.name,
        namespace: "",
        run_id: "run-ui",
        attempt_id: "a",
        phase,
        ...extra,
      });
      const status = (phase) =>
        page.locator("[data-run-status=" + phase + "]").first();
      await emit("metadata", { thread_id: "progress", run_id: "run-ui" });
      await emit(
        "values",
        values({
          ...ai,
          tool_calls: [],
          tool_call_chunks: [
            {
              index: 0,
              id: call.id,
              name: call.name,
              args: '{"query":"EXAMPLE_PARTIAL',
            },
          ],
        })
      );
      await status("pending").waitFor();
      await page
        .getByText("Reasoning summary", { exact: true })
        .first()
        .click();
      await page
        .getByText("Checking available sources.", { exact: true })
        .first()
        .waitFor();
      assert.equal(await page.getByText(/SEALED/).count(), 0);
      assert.equal(await page.getByText(/EXAMPLE_PARTIAL/).count(), 0);
      await emit("values", values(ai));
      await emit("custom", progress("running", { run_id: "stale-run" }));
      await emit(
        "custom|tools:sibling",
        progress("running", { namespace: "tools:sibling" })
      );
      await emit("custom", progress("waiting"));
      await status("approval").waitFor();
      assert.equal(await status("running").count(), 0);
      await emit("custom", progress("running", { attempt_id: "b" }));
      await status("running").waitFor();
      await emit("custom", progress("completed", { attempt_id: "b" }));
      await status("completed").waitFor();
      const outcome = {
        id: "result",
        type: "tool",
        name: call.name,
        tool_call_id: call.id,
        status: "error",
        content: "Read failed",
      };
      await emit("values", values(ai, outcome));
      await status("error").waitFor();
      await emit("custom", progress("running", { attempt_id: "b" }));
      assert.equal(await status("running").count(), 0);
      state.values = values(ai, outcome, {
        type: "ai",
        id: "answer",
        content: "Unable to read sample.",
      });
      await emit("values", state.values);
      await emit("end", {});
      await page
        .getByText("Unable to read sample.", { exact: true })
        .first()
        .waitFor();
      const metrics = await page.evaluate(() =>
        performance
          .getEntriesByType("measure")
          .filter((e) => e.name.startsWith("vsda."))
          .map(({ name, duration, detail }) => ({ name, duration, detail }))
      );
      for (const name of [
        "summaryReady",
        "toolName",
        "toolRunning",
        "toolFinished",
        "approvalWait",
        "answer",
        "settled",
      ]) {
        const matching = metrics.filter((m) => m.name === "vsda." + name);
        assert.equal(matching.length, 1, JSON.stringify(metrics));
        assert.ok(matching[0].duration >= 0);
        assert.equal(matching[0].detail, null);
      }
      assert.deepEqual(pageErrors, []);
    } finally {
      await browser.close();
      await server.close();
    }
  }
);
