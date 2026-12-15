import assert from "node:assert/strict";
import { createServer } from "node:http";
import test from "node:test";
import { loadPlaywright } from "./browser-fixtures.mjs";
import {
  authenticatedPage,
  deferred,
  makePolicyFixture,
  staticServer,
} from "./tool-permissions-browser-fixture.mjs";

const firstId = "1".repeat(32);
const secondId = "2".repeat(32);

function review(id, name) {
  return {
    id,
    value: {
      action_requests: [{ name, args: {} }],
      review_configs: [
        { action_name: name, allowed_decisions: ["approve", "reject"] },
      ],
    },
  };
}

async function fixture(
  t,
  {
    failAfterAcceptance = false,
    loseResponseAfterCommit = false,
    singleReview = false,
    delayFirstEvent = false,
    initialHistory,
    currentReviews,
    reconnectAtApproval = false,
    holdAfterCompletion,
  } = {}
) {
  const { chromium } = await loadPlaywright();
  const browser = await chromium.launch({ headless: true });
  const server = await staticServer();
  const fallback = makePolicyFixture();
  const started = deferred();
  const accept = deferred();
  const finish = deferred();
  const close = deferred();
  const historyRefresh = deferred();
  const submissions = [];
  let pending = currentReviews ?? [
    review(firstId, "search_jira_tickets"),
    ...(singleReview ? [] : [review(secondId, "send_email")]),
  ];
  let streamOpen = false;
  let replayed = false;
  let completed = false;
  const messages = [
    { type: "human", id: "human", content: "Prepare the weekly summary" },
    { type: "ai", id: "previous", content: "I found the weekly records." },
  ];
  const state = (reviews = pending) => ({
    values: {
      messages: completed
        ? [
            ...messages,
            { type: "ai", id: "done", content: "Weekly summary is ready." },
          ]
        : messages,
      files: {},
      todos: [],
    },
    tasks: reviews.map((interrupt, index) => ({
      id: `task-${index}`,
      name: "tools",
      interrupts: [interrupt],
    })),
    next: reviews.length ? ["tools"] : [],
    checkpoint: {
      thread_id: "progress",
      checkpoint_id: "head",
      checkpoint_ns: "",
    },
    parent_checkpoint: null,
    metadata: {},
    created_at: "2026-10-20T12:00:00Z",
  });
  const stream = createServer(async (request, response) => {
    response.setHeader("Access-Control-Allow-Origin", "*");
    response.setHeader("Access-Control-Allow-Headers", "*");
    response.setHeader("Access-Control-Expose-Headers", "Content-Location");
    if (request.method === "OPTIONS") {
      response.end();
      return;
    }
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const { command } = JSON.parse(Buffer.concat(chunks).toString());

    started.resolve();
    await accept.promise;
    if (!failAfterAcceptance)
      pending = pending.filter((item) => !(item.id in command.resume));
    streamOpen = true;
    response.writeHead(200, {
      "Content-Type": "text/event-stream",
      ...(delayFirstEvent
        ? {}
        : { "Content-Location": "/threads/progress/runs/resume" }),
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Expose-Headers": "Content-Location",
    });
    response.flushHeaders();
    if (delayFirstEvent) await finish.promise;
    response.write(
      `event: metadata\ndata: {"run_id":"resume","thread_id":"progress"}\n\nevent: values\ndata: ${JSON.stringify(
        {
          ...state().values,
          messages: [
            ...messages,
            { type: "ai", id: "progress", content: "Working after approval" },
          ],
        }
      )}\n\n`
    );
    await finish.promise;
    if (holdAfterCompletion) {
      completed = true;
      if (holdAfterCompletion === "end")
        response.write("event: end\ndata: {}\n\n");
      await close.promise;
      streamOpen = false;
      response.end();
      return;
    }
    streamOpen = false;
    if (loseResponseAfterCommit) completed = true;
    response.end(
      failAfterAcceptance || loseResponseAfterCommit
        ? 'event: error\ndata: {"message":"Connection interrupted"}\n\n'
        : "event: end\ndata: {}\n\n"
    );
  });
  await new Promise((resolve) => stream.listen(0, "127.0.0.1", resolve));
  const streamUrl = `http://127.0.0.1:${stream.address().port}/stream`;
  const policy = {
    async route(route, account) {
      const request = route.request();
      const path = new URL(request.url()).pathname;
      const json = (body) =>
        route.fulfill({
          contentType: "application/json",
          body: JSON.stringify(body),
        });
      if (path.endsWith("/user/approval-policy"))
        return json({
          default_mode: "interactive",
          available_modes: ["interactive", "allow_read"],
          read_tools: [
            "search_jira_tickets",
            "get_confluence_page",
            "get_polarion_work_item",
          ],
        });
      if (path.endsWith("/threads/progress/history")) {
        if (replayed) {
          historyRefresh.resolve();
          await finish.promise;
        }
        return json([state(initialHistory ?? pending)]);
      }
      if (path.endsWith("/threads/progress/state")) return json(state());
      if (
        reconnectAtApproval &&
        path.endsWith("/threads/progress/runs/resume/stream")
      ) {
        replayed = true;
        return route.fulfill({
          contentType: "text/event-stream",
          body: `event: values\ndata: ${JSON.stringify({ __interrupt__: pending })}\n\nevent: end\ndata: {}\n\n`,
        });
      }
      if (path.endsWith("/threads/progress/runs/stream")) {
        if (request.method() === "POST")
          submissions.push(request.postDataJSON());
        return route.continue({ url: streamUrl });
      }
      if (path.endsWith("/threads/progress/runs/resume"))
        return json({ status: completed ? "success" : "running" });
      if (
        path.endsWith("/threads/progress/runs") ||
        path.endsWith("/threads/search")
      )
        return json([]);
      return fallback.route(route, account);
    },
  };
  const { page, context, pageErrors } = await authenticatedPage(
    browser,
    { ...server, baseUrl: `${server.baseUrl}?threadId=progress` },
    policy,
    "developer"
  );
  page.setDefaultTimeout(5000);
  // Playwright's route.fulfill buffers responses; use a real SSE server so the
  // test can hold the resumed stream open after it acknowledges the request.
  await page.evaluate(
    ({ origin }) => {
      const originalFetch = window.fetch.bind(window);
      window.fetch = (input, init) => {
        const url = new URL(
          input instanceof Request ? input.url : String(input),
          location.href
        );
        if (url.pathname.endsWith("/threads/progress/runs/stream")) {
          const local = new URL(url.pathname, origin).href;
          return originalFetch(
            input instanceof Request ? new Request(local, input) : local,
            init
          );
        }
        return originalFetch(input, init);
      };
    },
    { origin: streamUrl }
  );
  t.after(async () => {
    accept.resolve();
    finish.resolve();
    close.resolve();
    await context.close();
    await browser.close();
    await server.close();
    await new Promise((resolve) => stream.close(resolve));
  });
  return {
    page,
    pageErrors,
    submissions,
    started: started.promise,
    accept: accept.resolve,
    finish: finish.resolve,
    historyRefresh: historyRefresh.promise,
    isStreamOpen: () => streamOpen,
  };
}

const options = {
  skip: process.env.APPROVAL_CONCURRENCY_BROWSER_TEST !== "1",
  timeout: 30000,
};

test(
  "Allow reads clears a six-item Polarion batch before a slow response",
  options,
  async (t) => {
    const name = "get_polarion_work_item";
    const batch = review(firstId, name);
    batch.value.action_requests = Array.from({ length: 6 }, (_, index) => ({
      name,
      args: { work_item_id: `TEST-${index}`, full_content: true },
    }));
    batch.value.review_configs = Array(6).fill(batch.value.review_configs[0]);
    const h = await fixture(t, {
      currentReviews: [batch],
      delayFirstEvent: true,
    });
    const cards = h.page.getByRole("article", { name: "Approval for " + name });
    await cards.first().waitFor();
    assert.equal(await cards.count(), 6);
    await h.page.getByRole("combobox", { name: /^Approval mode/ }).click();
    await h.page.getByRole("option", { name: /^Allow reads/ }).click();
    await h.started;
    assert.equal(await cards.count(), 0);
    assert.equal(await h.page.getByText("6 of 6 reviewed").count(), 0);
    assert.deepEqual(
      h.submissions.map((item) => item.command.resume),
      [{ [firstId]: { decisions: Array(6).fill({ type: "approve" }) } }]
    );
    h.accept();
    await h.page
      .getByText("Approving reads automatically")
      .waitFor({ state: "detached" });
    assert.equal(h.isStreamOpen(), true);
    assert.equal(await cards.count(), 0);
    h.finish();
    assert.deepEqual(h.pageErrors, []);
  }
);

test(
  "Allow reads sends pending reads with a manual continuation before a long stream",
  options,
  async (t) => {
    const pages = review("3".repeat(32), "get_confluence_page");
    pages.value.action_requests = Array.from({ length: 8 }, (_, page_id) => ({
      name: "get_confluence_page",
      args: { page_id, full_content: true },
    }));
    const h = await fixture(t, {
      currentReviews: [
        review(firstId, "continue_run"),
        review(secondId, "search_jira_tickets"),
        pages,
        review("4".repeat(32), "send_email"),
      ],
    });
    const card = (name) =>
      h.page.getByRole("article", { name: "Approval for " + name });
    await h.page.evaluate(() =>
      localStorage.setItem("vsda:run-limit:developer-fixture", "2500")
    );
    await h.page.getByRole("combobox", { name: /^Approval mode/ }).click();
    await h.page.getByRole("option", { name: /^Allow reads/ }).click();
    await h.page
      .getByRole("combobox", { name: /^Approval mode: Allow reads/ })
      .waitFor();
    await card("continue_run")
      .getByRole("button", { name: "Approve", exact: true })
      .evaluate((button) => button.click());
    await h.started;
    assert.equal(h.submissions[0].config.recursion_limit, 2500);
    assert.equal(
      h.submissions[0].config.configurable.approval_mode,
      "allow_read"
    );
    assert.equal(h.submissions[0].multitask_strategy, "reject");
    assert.deepEqual(
      h.submissions.map((item) => item.command.resume),
      [
        {
          [firstId]: { decisions: [{ type: "approve" }] },
          [secondId]: { decisions: [{ type: "approve" }] },
          [pages.id]: {
            decisions: Array.from({ length: 8 }, () => ({ type: "approve" })),
          },
        },
      ]
    );
    h.accept();
    await h.page.getByText("Working after approval").waitFor();
    await card("search_jira_tickets").waitFor({ state: "detached" });
    await card("send_email").waitFor();
    assert.equal(h.isStreamOpen(), true);
    h.finish();
    assert.deepEqual(h.pageErrors, []);
  }
);

test(
  "reconnecting at an approval keeps the conversation visible during a slow history refresh",
  options,
  async (t) => {
    const h = await fixture(t, { reconnectAtApproval: true });
    const prompt = h.page.getByText("Prepare the weekly summary", {
      exact: true,
    });
    const previous = h.page.getByText("I found the weekly records.", {
      exact: true,
    });
    const approve = h.page.getByRole("article", {
      name: "Approval for send_email",
    });
    await approve.waitFor();
    await previous.waitFor();
    await h.page.addInitScript(() =>
      sessionStorage.setItem("lg:stream:progress", "resume")
    );
    await h.page.reload({ waitUntil: "domcontentloaded" });
    await h.historyRefresh;
    await approve.waitFor();
    assert.equal(await prompt.isVisible(), true);
    assert.equal(await previous.isVisible(), true);
    h.finish();
    assert.deepEqual(h.pageErrors, []);
  }
);

for (const completion of ["end", "status"]) {
  test(
    `approval settles from ${completion} while the connection stays open`,
    options,
    async (t) => {
      const h = await fixture(t, {
        singleReview: true,
        holdAfterCompletion: completion,
      });
      const approval = h.page.getByRole("article", {
        name: "Approval for search_jira_tickets",
      });
      const send = h.page.getByRole("button", {
        name: "Send message",
        exact: true,
      });
      const runStatusPath = "/threads/progress/runs/resume";
      const runStatusReads = [];
      h.page.on("request", (request) => {
        if (new URL(request.url()).pathname === runStatusPath)
          runStatusReads.push(request);
      });
      await approval
        .getByRole("button", { name: "Approve", exact: true })
        .click();
      await h.started;
      h.accept();
      await h.page.getByText("Working after approval").waitFor();
      if (completion === "status") {
        const response = await h.page.waitForResponse(
          (response) => new URL(response.url()).pathname === runStatusPath,
          { timeout: 12_000 }
        );
        assert.equal((await response.json()).status, "running");
        assert.equal(await send.isVisible(), false);
      }
      h.finish();
      await h.page
        .getByText("Weekly summary is ready.")
        .waitFor({ timeout: 12_000 });
      await send.waitFor();
      assert.equal(runStatusReads.length, completion === "status" ? 2 : 0);
      assert.equal(h.isStreamOpen(), true);
      assert.equal(await approval.count(), 0);
      assert.equal(h.submissions.length, 1);
      assert.deepEqual(h.pageErrors, []);
    }
  );
}

test(
  "an old review stays hidden when a refreshed approval is resumed",
  options,
  async (t) => {
    const h = await fixture(t, {
      initialHistory: [review(firstId, "send_email")],
      currentReviews: [review(secondId, "search_jira_tickets")],
    });
    const old = h.page.getByRole("article", {
      name: "Approval for send_email",
    });
    await old.getByRole("button", { name: "Approve", exact: true }).click();
    const current = h.page.getByRole("article", {
      name: "Approval for search_jira_tickets",
    });
    await current.getByRole("button", { name: "Approve", exact: true }).click();
    await h.started;
    h.accept();
    await h.page.getByText("Working after approval").waitFor();
    await current.waitFor({ state: "detached" });
    assert.equal(await old.count(), 0);
    assert.equal(h.isStreamOpen(), true);
    h.finish();
  }
);

test(
  "the only approved review disappears while the agent continues",
  options,
  async (t) => {
    const h = await fixture(t, { singleReview: true });
    const approval = h.page.getByRole("article", {
      name: "Approval for search_jira_tickets",
    });
    await approval
      .getByRole("button", { name: "Approve", exact: true })
      .click();
    await h.started;
    await approval.getByRole("button", { name: "Approving..." }).waitFor();
    h.accept();
    await h.page.getByText("Working after approval").waitFor();
    await approval.waitFor({ state: "detached" });
    assert.equal(h.isStreamOpen(), true);
    h.finish();
    assert.deepEqual(h.pageErrors, []);
  }
);

test(
  "an accepted review disappears while the resumed agent is still running",
  options,
  async (t) => {
    const h = await fixture(t);
    const first = h.page.getByRole("article", {
      name: "Approval for search_jira_tickets",
    });
    const second = h.page.getByRole("article", {
      name: "Approval for send_email",
    });
    await first.getByRole("button", { name: "Approve", exact: true }).click();
    await h.started;
    await first.getByRole("button", { name: "Approving..." }).waitFor();
    assert.equal(
      await second.getByRole("button", { name: "Approve" }).isEnabled(),
      true
    );

    h.accept();
    await h.page.getByText("Working after approval").waitFor();
    await first.waitFor({ state: "detached" });
    assert.equal(h.isStreamOpen(), true);
    assert.equal(
      await second.getByRole("button", { name: "Approve" }).isEnabled(),
      true
    );
    assert.deepEqual(h.submissions[0].command.resume, {
      [firstId]: { decisions: [{ type: "approve" }] },
    });
    h.finish();
    assert.deepEqual(h.pageErrors, []);
  }
);

test(
  "a review returns if an accepted stream fails while it is still pending",
  options,
  async (t) => {
    const h = await fixture(t, { failAfterAcceptance: true });
    const first = h.page.getByRole("article", {
      name: "Approval for search_jira_tickets",
    });
    await first.getByRole("button", { name: "Approve", exact: true }).click();
    await h.started;
    h.accept();
    await h.page.getByText("Working after approval").waitFor();
    await first.waitFor({ state: "detached" });
    h.finish();
    await h.page.getByText(/Could not submit the approval/).waitFor();
    await first.getByRole("button", { name: "Approve", exact: true }).waitFor();
    assert.equal(
      await first.getByRole("button", { name: "Approve" }).isEnabled(),
      true
    );
  }
);

test(
  "a lost approval response recovers the saved reply and leaves sibling decisions pending",
  options,
  async (t) => {
    const h = await fixture(t, { loseResponseAfterCommit: true });
    const approved = h.page.getByRole("article", {
      name: "Approval for search_jira_tickets",
    });
    const sibling = h.page.getByRole("article", {
      name: "Approval for send_email",
    });
    await approved
      .getByRole("button", { name: "Approve", exact: true })
      .click();
    await h.started;
    await sibling.getByRole("button", { name: "Approve", exact: true }).click();
    h.accept();
    await h.page.getByText("Working after approval").waitFor();
    h.finish();
    await h.page.getByText("Weekly summary is ready.").waitFor();
    await sibling
      .getByRole("button", { name: "Approve", exact: true })
      .waitFor();
    assert.equal(await approved.count(), 0);
    assert.equal(h.submissions.length, 1);
    // Recovering a committed checkpoint clears the stream error so automatic modes stay usable.
    await h.page.getByRole("combobox", { name: /^Approval mode/ }).click();
    await h.page.getByRole("option", { name: /^Allow reads/ }).click();
    await h.page
      .getByRole("combobox", { name: /^Approval mode: Allow reads/ })
      .waitFor();
    assert.deepEqual(h.pageErrors, []);
  }
);

test(
  "approval clears on response headers while the first event is delayed",
  options,
  async (t) => {
    const h = await fixture(t, { singleReview: true, delayFirstEvent: true });
    const card = h.page.getByRole("article", {
      name: "Approval for search_jira_tickets",
    });
    await card.getByRole("button", { name: "Approve", exact: true }).click();
    await h.started;
    h.accept();
    await card.waitFor({ state: "detached" });
    assert.equal(h.isStreamOpen(), true);
    h.finish();
    assert.deepEqual(h.pageErrors, []);
  }
);

test(
  "a concurrent manual write decision preserves the automatic read acknowledgement",
  options,
  async (t) => {
    const h = await fixture(t);
    const read = h.page.getByRole("article", {
      name: "Approval for search_jira_tickets",
    });
    const write = h.page.getByRole("article", {
      name: "Approval for send_email",
    });
    await h.page.getByRole("combobox", { name: /^Approval mode/ }).click();
    await h.page.getByRole("option", { name: /^Allow reads/ }).click();
    await h.started;
    await write.getByRole("button", { name: "Approve", exact: true }).click();
    const queued = h.page
      .getByRole("status")
      .filter({ hasText: "Decision queued for send_email" });
    await queued.waitFor();
    assert.equal(await write.count(), 0);
    h.accept();
    await h.page.getByText("Working after approval").waitFor();
    await read.waitFor({ state: "detached" });
    await queued.getByText(/^0:0[1-9]$/).waitFor();
    assert.equal(h.isStreamOpen(), true);
    h.finish();
    await h.page
      .getByRole("button", { name: "Send message", exact: true })
      .waitFor();
    await write.waitFor({ state: "detached" });
    assert.deepEqual(
      h.submissions.map((request) => Object.keys(request.command.resume)),
      [[firstId], [secondId]]
    );
    assert.deepEqual(h.pageErrors, []);
  }
);
