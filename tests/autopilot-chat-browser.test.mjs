import assert from "node:assert/strict";
import test from "node:test";
import { mkdir } from "node:fs/promises";
import {
  staticServer,
  authenticatedPage,
  deferred,
  makePolicyFixture,
} from "./tool-permissions-browser-fixture.mjs";
import { loadPlaywright } from "./browser-fixtures.mjs";
import { LOG_TOOL_LABELS } from "../src/lib/log-tool-labels.ts";
import { DEFAULT_SKILL_LIMITS } from "../src/lib/skill-drafts.ts";

test(
  "built chat sends authorized autopilot resumes and returns to manual approval on opt-out",
  {
    skip: process.env.AUTOPILOT_BROWSER_TEST !== "1",
    timeout: 60000,
  },
  async () => {
    const { chromium } = await loadPlaywright(
      process.env.AUTOPILOT_PLAYWRIGHT_MODULE
    );
    const browser = await chromium.launch({
      headless: true,
      channel: process.env.AUTOPILOT_BROWSER_CHANNEL || undefined,
    });
    const server = await staticServer();
    const fallback = makePolicyFixture();
    const submissions = [];
    let acknowledge;
    const firstSubmission = new Promise((resolve) => {
      acknowledge = resolve;
    });
    const makeInterrupt = (id, names) => ({
      id,
      value: {
        action_requests: names.map((name) => ({
          name,
          args: { title: "Review this action" },
        })),
        review_configs: names.map((name) => ({
          action_name: name,
          allowed_decisions: ["approve", "reject"],
        })),
      },
    });
    const messages = [
      {
        type: "human",
        id: "human",
        content: "Complete the approved workflow.",
      },
    ];
    let pending = [
      makeInterrupt("1".repeat(32), ["send_email", "trigger_jenkins_build"]),
      makeInterrupt("2".repeat(32), ["send_email"]),
    ];
    let releaseResume;
    const firstResume = new Promise((resolve) => {
      releaseResume = resolve;
    });
    const state = () => ({
      values: { messages, files: {}, todos: [] },
      tasks: pending.map((interrupt, index) => ({
        id: `task-${index}`,
        name: "tools",
        interrupts: [interrupt],
      })),
      next: pending.length ? ["tools"] : [],
      checkpoint: {
        thread_id: "autopilot",
        checkpoint_id: "head",
        checkpoint_ns: "",
      },
      parent_checkpoint: null,
      metadata: {},
      created_at: "2026-10-20T12:00:00Z",
    });
    const policy = {
      async route(route, account) {
        const path = new URL(route.request().url()).pathname;
        const json = (body) =>
          route.fulfill({
            contentType: "application/json",
            body: JSON.stringify(body),
          });
        if (path.endsWith("/threads/autopilot/history")) return json([state()]);
        if (path.endsWith("/threads/autopilot/state")) return json(state());
        if (path.endsWith("/threads/search")) return json([]);
        if (path.endsWith("/threads/autopilot/runs/stream")) {
          submissions.push(route.request().postDataJSON());
          acknowledge();
          if (submissions.length === 1) {
            await firstResume;
            pending = [makeInterrupt("3".repeat(32), ["send_email"])];
          } else pending = [];
          return route.fulfill({
            contentType: "text/event-stream",
            body: `event: metadata\ndata: {"run_id":"run-${
              submissions.length
            }","thread_id":"autopilot"}\n\nevent: values\ndata: ${JSON.stringify(
              { ...state().values, __interrupt__: pending }
            )}\n\nevent: end\ndata: {}\n\n`,
          });
        }
        if (path.endsWith("/threads/autopilot/runs")) return json([]);
        return fallback.route(route, account);
      },
    };
    try {
      const { page, context, pageErrors } = await authenticatedPage(
        browser,
        { ...server, baseUrl: `${server.baseUrl}?threadId=autopilot` },
        policy,
        "developer"
      );
      await page.emulateMedia({ reducedMotion: "reduce" });
      const choose = async (label) => {
        await page.getByRole("combobox", { name: /^Approval mode/ }).click();
        await page
          .getByRole("option", { name: new RegExp(`^${label}`) })
          .click();
      };
      await choose("Autopilot");
      await page
        .getByRole("button", { name: "I understand, enable autopilot" })
        .click();
      const autopilotOn = page.getByRole("combobox", {
        name: "Approval mode: Autopilot",
      });
      await autopilotOn.waitFor();
      assert.equal(await autopilotOn.isVisible(), true);
      await Promise.race([
        firstSubmission,
        new Promise((_, reject) =>
          setTimeout(
            () => reject(new Error("Automatic resume was not sent")),
            10000
          )
        ),
      ]);
      assert.deepEqual(submissions[0].command.resume, {
        ["1".repeat(32)]: {
          decisions: [{ type: "approve" }, { type: "approve" }],
        },
        ["2".repeat(32)]: { decisions: [{ type: "approve" }] },
      });
      assert.equal(submissions[0].config.configurable.autopilot, true);
      assert.equal(
        submissions[0].config.configurable.approval_mode,
        "autopilot"
      );
      assert.equal(submissions[0].config.recursion_limit, 1000);
      assert.equal(submissions[0].multitask_strategy, "reject");
      assert.equal(submissions[0].checkpoint, undefined);
      const evidence =
        process.env.AUTOPILOT_BROWSER_EVIDENCE || "docs/evidence/autopilot";
      await mkdir(evidence, { recursive: true });
      await page.screenshot({
        path: `${evidence}/chat-desktop.png`,
      });
      await page.setViewportSize({ width: 390, height: 844 });
      await page.screenshot({
        path: `${evidence}/chat-mobile.png`,
      });
      await choose("Interactive");
      assert.equal(
        await page
          .getByRole("combobox", { name: "Approval mode: Interactive" })
          .evaluate((element) => element === document.activeElement),
        true
      );
      releaseResume();
      await page
        .getByRole("button", { name: "Approve", exact: true })
        .waitFor();
      await page.waitForTimeout(1000);
      assert.equal(submissions.length, 1);
      await Promise.all([
        page.waitForResponse((response) =>
          response.url().endsWith("/threads/autopilot/runs/stream")
        ),
        page.getByRole("button", { name: "Approve", exact: true }).click(),
      ]);
      assert.equal(submissions.length, 2);
      assert.equal(submissions[1].config.configurable.autopilot, false);
      assert.equal(
        submissions[1].config.configurable.approval_mode,
        "interactive"
      );
      assert.deepEqual(submissions[1].command.resume, {
        ["3".repeat(32)]: { decisions: [{ type: "approve" }] },
      });
      assert.deepEqual(pageErrors, []);
      await context.close();
    } finally {
      releaseResume();
      await browser.close();
      await server.close();
    }
  }
);

test(
  "Allow reads resumes two subagent reviews while a follow-up is queued",
  {
    skip: process.env.AUTOPILOT_BROWSER_TEST !== "1",
    timeout: 60000,
  },
  async () => {
    const { chromium } = await loadPlaywright();
    const browser = await chromium.launch({ headless: true });
    const server = await staticServer();
    const fallback = makePolicyFixture();
    const submissions = [];
    const stateRequests = [];
    const checkingCheckpoint = deferred();
    const verifyCheckpoint = deferred();
    const rootFiles = { "/notes.md": "Input notes" };
    const reportPath =
      "/_artifacts/developer-fixture/nested/polarion-report.csv";
    const branchFiles = [
      {
        "/signal-plot.png": {
          content:
            "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
          encoding: "base64",
        },
      },
      { [reportPath]: "Requirement,Result\nTiming,Passed" },
    ];
    const completedFiles = {
      "/completed-plot.png": branchFiles[0]["/signal-plot.png"],
    };
    const agents = ["Log-Analyzer-Agent", "Polarion-Agent"];
    const tools = ["summarize_log_signals", "get_polarion_work_item"];
    const messages = [
      { type: "human", id: "human", content: "Search" },
      {
        type: "ai",
        id: "delegate",
        content: "",
        tool_calls: agents.map((name, index) => ({
          id: `task-${index}`,
          name: "task",
          args: { subagent_type: name, description: `Check source ${index}` },
        })),
      },
    ];
    const columns = Array.from(
      { length: 8 },
      (_, i) => `Verification evidence ${i + 1}`
    );
    const table = [
      columns,
      columns.map(() => "---"),
      columns.map(() => "Recorded values match the documented state"),
    ]
      .map((cells) => `| ${cells.join(" | ")} |`)
      .join("\n");
    const results = agents.map((name, index) => ({
      type: "tool",
      id: `result-${index}`,
      tool_call_id: `task-${index}`,
      name: "task",
      content:
        index === 0
          ? [
              "## Signal review",
              table,
              `[Requirements spreadsheet](${reportPath})`,
              ...Array.from(
                { length: 12 },
                (_, i) =>
                  `In interval ${i + 1}, both timestamp sources agreed after alignment. The recorded state and the requirements trace confirm the expected transition.`
              ),
              "**End of signal review.**",
            ].join("\n\n")
          : `${name} finished`,
      status: "success",
    }));
    let persistedMessages = messages;
    let persistedFiles = rootFiles;
    let pending = [
      "11111111111111111111111111111111",
      "22222222222222222222222222222222",
    ].map((id) => ({
      id,
      value: { action_requests: [{ name: "search_jira_tickets", args: {} }] },
    }));
    const state = () => ({
      values: {
        messages: persistedMessages,
        files: persistedFiles,
        todos: [],
      },
      tasks: pending.map((interrupt, index) => ({
        id: `task-${index}`,
        name: "tools",
        interrupts: [interrupt],
      })),
      next: pending.length ? ["tools"] : [],
      checkpoint: {
        thread_id: "nested",
        checkpoint_id: "head",
        checkpoint_ns: "",
      },
      parent_checkpoint: null,
      metadata: {},
      created_at: "2026-10-20T12:00:00Z",
    });
    const queued = {
      run_id: "queued",
      thread_id: "nested",
      status: "pending",
      created_at: "2026-10-21T12:00:00Z",
      metadata: { message_delivery: "queue" },
    };
    const policy = {
      async route(route, account) {
        const url = new URL(route.request().url());
        const json = (body) =>
          route.fulfill({
            contentType: "application/json",
            body: JSON.stringify(body),
          });
        if (url.pathname.endsWith("/user/approval-policy"))
          return json({
            default_mode: "interactive",
            available_modes: ["interactive", "allow_read", "autopilot"],
            read_tools: ["search_jira_tickets"],
          });
        if (url.pathname.endsWith("/code-analysis/jobs")) return json([]);
        if (url.pathname.endsWith("/api/skills"))
          return json({
            entries: [],
            library_revision: 0,
            system_revision: "fixture",
            limits: DEFAULT_SKILL_LIMITS,
          });
        if (url.pathname.endsWith("/threads/nested/history"))
          return json([state()]);
        if (url.pathname.endsWith("/threads/nested/state")) {
          stateRequests.push(url.searchParams.get("subgraphs"));
          if (submissions.length) {
            checkingCheckpoint.resolve();
            await verifyCheckpoint.promise;
            persistedFiles = Object.assign(
              {},
              rootFiles,
              ...branchFiles,
              completedFiles
            );
            persistedMessages = [...messages, ...results];
          }
          return json({
            ...state(),
            tasks: [
              {
                id: "parent",
                name: "task",
                interrupts: [],
                state: { tasks: state().tasks },
              },
            ],
          });
        }
        if (url.pathname.endsWith("/threads/nested/runs/stream")) {
          submissions.push(route.request().postDataJSON());
          pending = [];
          // The completed task's root update can arrive without its earlier
          // subagent updates, for example after reconnecting mid-run.
          const completedUpdate = `event: updates\ndata: ${JSON.stringify({
            tools: { files: completedFiles },
          })}\n\n`;
          const updates = branchFiles
            .map(
              (files, i) =>
                `event: updates|tools:branch-${i}\ndata: ${JSON.stringify({ tools: { files } })}\n\n`
            )
            .join("");
          const activity = tools
            .map((name, index) => {
              const message = {
                type: "ai",
                id: `activity-${index}`,
                content: `Checking source ${index}`,
                tool_calls: [{ id: `call-${index}`, name, args: {} }],
              };
              const metadata = { lc_subagent_tool_call_id: `task-${index}` };
              return `event: messages|tools:branch-${index}\ndata: ${JSON.stringify([message, metadata])}\n\n`;
            })
            .join("");
          const done = {
            type: "tool",
            id: "summary",
            tool_call_id: "call-0",
            name: tools[0],
            content: "Signal summary",
          };
          const completed = `event: messages|tools:branch-0\ndata: ${JSON.stringify([done, { lc_subagent_tool_call_id: "task-0" }])}\n\nevent: messages\ndata: ${JSON.stringify([results[0], {}])}\n\n`;
          return route.fulfill({
            contentType: "text/event-stream",
            body: `event: metadata\ndata: {"run_id":"resume","thread_id":"nested"}\n\n${completedUpdate}${updates}${activity}${completed}event: values\ndata: ${JSON.stringify(state().values)}\n\nevent: values\ndata: {"__interrupt__":[]}\n\nevent: end\ndata: {}\n\n`,
          });
        }
        if (url.pathname.endsWith("/threads/nested/runs"))
          return json(
            url.searchParams.get("status") === "running" ||
              persistedMessages !== messages
              ? []
              : [queued]
          );
        if (url.pathname.endsWith("/threads/search")) return json([]);
        return fallback.route(route, account);
      },
    };
    try {
      const { page, context, pageErrors } = await authenticatedPage(
        browser,
        { ...server, baseUrl: `${server.baseUrl}?threadId=nested` },
        policy,
        "developer"
      );
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.getByRole("combobox", { name: /^Approval mode/ }).click();
      await page.getByRole("option", { name: /^Allow reads/ }).click();
      await checkingCheckpoint.promise;
      const files = page.getByRole("button", { name: /^Files 4$/ });
      await files.waitFor({ timeout: 5000 });
      await files.click();
      await page.getByText("signal-plot.png", { exact: true }).waitFor();
      await page.getByText("completed-plot.png", { exact: true }).waitFor();
      await page.getByText("polarion-report.csv", { exact: true }).waitFor();
      for (const [index, name] of agents.entries()) {
        const indicator = page.getByRole("button", { name, exact: true });
        if ((await indicator.getAttribute("aria-expanded")) === "false")
          await indicator.click();
        const panel = page.getByRole("region", { name });
        await panel
          .getByText(`Checking source ${index}`, { exact: true })
          .waitFor({ timeout: 5000 });
        assert.equal(
          await panel
            .getByRole("button", {
              name: LOG_TOOL_LABELS.get(tools[index]) ?? tools[index],
            })
            .count(),
          1
        );
        assert.equal(
          await panel.locator("[data-run-status=interrupted]").count(),
          0
        );
        const status = index === 0 ? "completed" : "waiting";
        await indicator
          .locator(`[data-run-status=${status}]`)
          .waitFor({ timeout: 5000 });
      }
      const report = page.getByRole("region", { name: agents[0], exact: true });
      const sibling = page.getByRole("region", {
        name: agents[1],
        exact: true,
      });
      // The transcript can auto-scroll between two separate measurements.
      const [reportBox, siblingBox] = await report.evaluate(
        (element, next) =>
          [element, next].map((panel) =>
            panel.getBoundingClientRect().toJSON()
          ),
        await sibling.elementHandle()
      );
      assert.ok(
        siblingBox.y >= reportBox.y + reportBox.height,
        "subagent panels stack on desktop"
      );
      assert.equal(
        reportBox.width,
        await report.evaluate((panel) => panel.parentElement.clientWidth),
        "the report fills the available transcript column"
      );
      assert.equal(siblingBox.width, reportBox.width);
      assert.ok(reportBox.height > 400);
      const tableViewport = report.getByRole("region", {
        name: "Markdown table",
      });
      assert.ok(
        await tableViewport.evaluate(
          (element) => element.scrollWidth > element.clientWidth
        )
      );
      verifyCheckpoint.resolve();
      const enlarge = report.getByRole("button", {
        name: `Enlarge ${agents[0]}`,
        exact: true,
      });
      await enlarge.click();
      const viewer = page.getByRole("dialog", { name: agents[0], exact: true });
      await viewer
        .getByText("End of signal review.", { exact: true })
        .waitFor();
      assert.ok((await viewer.boundingBox()).width > reportBox.width);
      const fullscreen = viewer.getByRole("button", {
        name: "Full screen",
        exact: true,
      });
      await fullscreen.click();
      assert.deepEqual(await viewer.boundingBox(), {
        x: 0,
        y: 0,
        width: 1440,
        height: 1000,
      });
      await viewer
        .getByRole("button", { name: "Open polarion-report.csv", exact: true })
        .click({ timeout: 5000 });
      const sheet = page.getByRole("dialog", { name: "polarion-report.csv" });
      // Wait for the nested dialog to accept input before dismissing it.
      await sheet.getByRole("cell", { name: "Timing", exact: true }).click();
      await page.keyboard.press("Escape");
      await sheet.waitFor({ state: "detached" });
      await viewer
        .getByRole("button", { name: "Exit full screen", exact: true })
        .waitFor();
      await page.keyboard.press("Escape");
      await fullscreen.waitFor();
      assert.ok((await viewer.boundingBox()).width < 1440);
      await page.keyboard.press("Escape");
      await viewer.waitFor({ state: "detached" });
      await page.waitForFunction(
        (name) => document.activeElement?.getAttribute("aria-label") === name,
        `Enlarge ${agents[0]}`
      );
      await page.reload();
      await files.waitFor({ timeout: 5000 });
      assert.equal(
        await report
          .getByRole("button", { name: `Full screen ${agents[0]}` })
          .count(),
        0,
        "the card offers one viewer control; full screen lives in the viewer"
      );
      await enlarge.click();
      await fullscreen.click();
      await viewer
        .getByText("End of signal review.", { exact: true })
        .waitFor();
      if (process.env.APPROVAL_ACTIVITY_EVIDENCE)
        await page.screenshot({ path: process.env.APPROVAL_ACTIVITY_EVIDENCE });
      await page.setViewportSize({ width: 390, height: 844 });
      assert.deepEqual(await viewer.boundingBox(), {
        x: 0,
        y: 0,
        width: 390,
        height: 844,
      });
      await viewer.getByRole("button", { name: "Close", exact: true }).click();
      await viewer.waitFor({ state: "detached" });
      assert.equal(submissions.length, 1);
      assert.deepEqual(Object.keys(submissions[0].command.resume).sort(), [
        "11111111111111111111111111111111",
        "22222222222222222222222222222222",
      ]);
      assert.equal(
        submissions[0].config.configurable.approval_mode,
        "allow_read"
      );
      assert.ok(stateRequests.includes("true"));
      assert.deepEqual(pageErrors, []);
      await context.close();
    } finally {
      verifyCheckpoint.resolve();
      await browser.close();
      await server.close();
    }
  }
);

test(
  "Allow reads keeps approving each session while another session is open",
  {
    skip: process.env.AUTOPILOT_BROWSER_TEST !== "1",
    timeout: 45000,
  },
  async () => {
    const { chromium } = await loadPlaywright();
    const browser = await chromium.launch({ headless: true });
    const server = await staticServer();
    const fallback = makePolicyFixture();
    const started = { first: deferred(), second: deferred() };
    const finish = { first: deferred(), second: deferred() };
    const resumed = { first: deferred(), second: deferred() };
    const submissions = [];
    const pending = { first: [], second: [] };
    const date = "2026-10-21T12:00:00Z";
    const interrupt = (id, name) => ({
      id,
      value: {
        action_requests: [{ name, args: {} }],
        review_configs: [
          { action_name: name, allowed_decisions: ["approve", "reject"] },
        ],
      },
    });
    const read = {
      first: interrupt("a".repeat(32), "search_jira_tickets"),
      second: interrupt("b".repeat(32), "search_jira_tickets"),
    };
    const write = interrupt("c".repeat(32), "send_email");
    const state = (id) => ({
      values: {
        messages: [
          { type: "human", id: `history-${id}`, content: `History for ${id}` },
        ],
        files: {},
        todos: [],
      },
      tasks: pending[id].map((item) => ({
        id: item.id,
        name: "tools",
        interrupts: [item],
      })),
      next: pending[id].length ? ["tools"] : [],
      checkpoint: { thread_id: id, checkpoint_id: "head", checkpoint_ns: "" },
      metadata: {},
      parent_checkpoint: null,
      created_at: date,
    });
    const policy = {
      async route(route, account) {
        const path = new URL(route.request().url()).pathname;
        const json = (value) =>
          route.fulfill({
            contentType: "application/json",
            body: JSON.stringify(value),
          });
        if (path.endsWith("/user/approval-policy")) {
          return json({
            default_mode: "interactive",
            available_modes: ["interactive", "allow_read"],
            read_tools: ["search_jira_tickets"],
          });
        }
        if (path.endsWith("/threads/search")) {
          return json(
            Object.keys(pending).map((id) => ({
              thread_id: id,
              status: "idle",
              created_at: date,
              updated_at: date,
              metadata: { custom_name: `Session ${id}` },
              values: state(id).values,
            }))
          );
        }
        const match =
          /\/threads\/(first|second)\/(history|state|runs|runs\/stream)$/.exec(
            path
          );
        if (!match) return fallback.route(route, account);
        const [, id, endpoint] = match;
        if (endpoint === "history") return json([state(id)]);
        if (endpoint === "state") return json(state(id));
        if (endpoint === "runs") return json([]);
        const body = route.request().postDataJSON();
        const isResume = !!body.command;
        if (isResume) {
          submissions.push({ id, body });
          pending[id] = pending[id].filter(
            (item) => !(item.id in body.command.resume)
          );
        } else {
          assert.equal(body.config.configurable.approval_mode, "allow_read");
          started[id].resolve();
          await finish[id].promise;
          pending[id] = id === "first" ? [read[id], write] : [read[id]];
        }
        await route.fulfill({
          contentType: "text/event-stream",
          body: [
            `event: metadata\ndata: ${JSON.stringify({ run_id: `${id}-${isResume ? "resume" : "start"}`, thread_id: id })}\n\n`,
            `event: values\ndata: ${JSON.stringify({ ...state(id).values, __interrupt__: pending[id] })}\n\n`,
            "event: end\ndata: {}\n\n",
          ].join(""),
        });
        if (isResume) resumed[id].resolve();
      },
    };
    try {
      const { page, pageErrors } = await authenticatedPage(
        browser,
        { ...server, baseUrl: `${server.baseUrl}?threadId=first&sidebar=1` },
        policy,
        "developer"
      );
      await page.setViewportSize({ width: 1440, height: 900 });
      const mode = (label) =>
        page.getByRole("combobox", { name: `Approval mode: ${label}` });
      const choose = async (label) => {
        await page.getByRole("combobox", { name: /^Approval mode/ }).click();
        await page
          .getByRole("option", { name: new RegExp(`^${label}`) })
          .click();
        await mode(label).waitFor();
      };
      const switchTo = async (id) => {
        await page.getByText(`Session ${id}`, { exact: true }).click();
        await page
          .getByText(`History for ${id}`, { exact: true })
          .waitFor({ timeout: 5000 });
      };
      const send = async (id) => {
        await page
          .getByRole("textbox", { name: "Message", exact: true })
          .fill(`Run ${id}`);
        await page
          .getByRole("button", { name: "Send message", exact: true })
          .click();
        await started[id].promise;
      };
      await choose("Allow reads");
      await send("first");
      await switchTo("second");
      await mode("Interactive").waitFor();
      await choose("Allow reads");
      await send("second");

      finish.first.resolve();
      await Promise.race([
        resumed.first.promise,
        page
          .waitForTimeout(5000)
          .then(() =>
            assert.fail("The background session did not resume its read")
          ),
      ]);
      finish.second.resolve();
      await resumed.second.promise;
      assert.deepEqual(
        submissions.map(({ id, body }) => ({
          id,
          mode: body.config.configurable.approval_mode,
          autopilot: body.config.configurable.autopilot,
          decisions: body.command.resume,
        })),
        ["first", "second"].map((id) => ({
          id,
          mode: "allow_read",
          autopilot: false,
          decisions: { [read[id].id]: { decisions: [{ type: "approve" }] } },
        }))
      );
      await switchTo("first");
      await mode("Allow reads").waitFor();
      await page
        .getByRole("button", { name: "Approve", exact: true })
        .waitFor();
      await choose("Interactive");
      await switchTo("second");
      await mode("Allow reads").waitFor();
      await switchTo("first");
      await mode("Interactive").waitFor();
      assert.deepEqual(pageErrors, []);
    } finally {
      finish.first.resolve();
      finish.second.resolve();
      await browser.close();
      await server.close();
    }
  }
);
