import assert from "node:assert/strict";
import test from "node:test";
import {
  staticServer,
  authenticatedPage,
  deferred,
  makePolicyFixture,
} from "./tool-permissions-browser-fixture.mjs";
import { createApprovalSubmissionSession } from "../src/app/hooks/useApprovalSubmission.ts";

import { loadPlaywright } from "./browser-fixtures.mjs";

const firstId = "1".repeat(32);
const secondId = "2".repeat(32);
const review = (id, name) => ({
  id,
  value: {
    action_requests: [{ name, args: {} }],
    review_configs: [
      { action_name: name, allowed_decisions: ["approve", "reject"] },
    ],
  },
});

async function fixture(
  t,
  {
    old,
    current = old,
    noOp = false,
    stateFailures = [],
    holdFirstLookup = false,
    holdStream = false,
    failStream = false,
    staleHistory = false,
    completedHistoryId,
    priorTool = false,
    afterResume,
  }
) {
  const { chromium } = await loadPlaywright();
  const browser = await chromium.launch({ headless: true });
  const server = await staticServer();
  const fallback = makePolicyFixture();
  let pending = current;
  let readCurrent = false;
  let stateReads = 0;
  let notifyPostflight;
  const postflight = new Promise((resolve) => {
    notifyPostflight = resolve;
  });
  const submissions = [];
  const verifyResume = deferred();
  const lookupStarted = deferred();
  const releaseLookup = deferred();
  const streamStarted = deferred();
  const releaseStream = deferred();
  const human = { type: "human", id: "human", content: "Test" };
  const messages = [human];
  if (priorTool) {
    messages.push(
      {
        type: "ai",
        id: "lookup",
        content: "",
        tool_calls: [{ id: "call", name: "lookup_record", args: {} }],
      },
      {
        type: "tool",
        id: "result",
        tool_call_id: "call",
        name: "lookup_record",
        content: "Previously retrieved record",
      }
    );
  }
  const state = (reviews, transcript = messages) => ({
    values: {
      messages: transcript,
      files: {},
      todos: [],
    },
    tasks: reviews.map((interrupt, i) => ({
      id: `task-${i}`,
      name: "tools",
      interrupts: [interrupt],
    })),
    next: reviews.length ? ["tools"] : [],
    checkpoint: {
      thread_id: "reviews",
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
      if (path.endsWith("/user/approval-policy"))
        return json({
          default_mode: "interactive",
          available_modes: ["interactive", "allow_read", "autopilot"],
          read_tools: ["search_jira_tickets"],
        });
      if (path.endsWith("/threads/reviews/history")) {
        if (priorTool && submissions.length) return json([state(old, [human])]);
        const history = state(staleHistory || !readCurrent ? old : pending);
        for (const task of history.tasks) {
          if (task.interrupts[0].id === completedHistoryId)
            task.result = { messages: [{ type: "tool", content: "Done" }] };
        }
        return json([history]);
      }
      if (path.endsWith("/threads/reviews/state")) {
        readCurrent = true;
        stateReads += 1;
        if (stateReads === 1) {
          lookupStarted.resolve();
          if (holdFirstLookup) await releaseLookup.promise;
        }
        if (submissions.length > 0) {
          notifyPostflight();
          if (priorTool) await verifyResume.promise;
        }
        const failure = stateFailures[stateReads - 1];
        if (failure)
          return route.fulfill({ status: failure, body: "State unavailable" });
        return json(state(pending));
      }
      if (path.endsWith("/threads/reviews/runs/stream")) {
        const request = route.request().postDataJSON();
        submissions.push(request);
        streamStarted.resolve();
        if (holdStream) await releaseStream.promise;
        if (failStream) {
          return route.fulfill({
            status: 500,
            contentType: "application/json",
            body: JSON.stringify({ detail: "Stream failed" }),
          });
        }
        if (!noOp)
          pending = pending.filter(
            (item) => !(item.id in request.command.resume)
          );
        const streamed = pending;
        if (afterResume && submissions.length === 1) pending = afterResume;
        return route.fulfill({
          contentType: "text/event-stream",
          body: `event: metadata\ndata: {"run_id":"resume","thread_id":"reviews"}\n\nevent: values\ndata: ${JSON.stringify({ ...state(streamed).values, __interrupt__: streamed })}\n\nevent: end\ndata: {}\n\n`,
        });
      }
      if (
        path.endsWith("/threads/reviews/runs") ||
        path.endsWith("/threads/search")
      )
        return json([]);
      return fallback.route(route, account);
    },
  };
  const { page, context, pageErrors } = await authenticatedPage(
    browser,
    { ...server, baseUrl: `${server.baseUrl}?threadId=reviews` },
    policy,
    "developer"
  );
  page.setDefaultTimeout(8000);
  t.after(async () => {
    releaseLookup.resolve();
    releaseStream.resolve();
    verifyResume.resolve();
    await context.close();
    await browser.close();
    await server.close();
  });
  return {
    page,
    submissions,
    pageErrors,
    postflight,
    verifyResume,
    lookupStarted: lookupStarted.promise,
    releaseLookup: releaseLookup.resolve,
    streamStarted: streamStarted.promise,
    releaseStream: releaseStream.resolve,
    reads: () => stateReads,
  };
}

const options = {
  skip: process.env.APPROVAL_CONCURRENCY_BROWSER_TEST !== "1",
  timeout: 30000,
};

for (const decision of ["Approve", "Reject"]) {
  test(
    `${decision} dismisses the review without dropping tool history`,
    options,
    async (t) => {
      const { page, postflight, verifyResume } = await fixture(t, {
        old: [review(firstId, "send_email")],
        priorTool: true,
      });
      const tool = page.getByRole("button", {
        name: "lookup_record",
        exact: true,
      });
      const result = page.getByText("Previously retrieved record", {
        exact: true,
      });
      await tool.click();
      await result.waitFor();
      const approval = page.getByRole("article", {
        name: "Approval for send_email",
      });
      await approval
        .getByRole("button", { name: decision, exact: true })
        .click();
      if (decision === "Reject")
        await approval.getByRole("button", { name: "Confirm reject" }).click();

      await postflight;
      await approval.waitFor({ state: "detached" });
      await result.waitFor();
      assert.equal(await tool.getAttribute("aria-expanded"), "true");
      verifyResume.resolve();
      await page
        .getByRole("button", { name: "Send message", exact: true })
        .waitFor();
      assert.equal(await result.isVisible(), true);
    }
  );
}

test(
  "review together sends independent decisions in one resume",
  options,
  async (t) => {
    const { page, submissions, pageErrors } = await fixture(t, {
      old: [
        review(firstId, "send_email"),
        review(secondId, "create_jira_ticket"),
      ],
    });
    await page.getByRole("button", { name: "Review together" }).click();
    const first = page.getByRole("article", {
      name: "Approval for send_email",
    });
    const second = page.getByRole("article", {
      name: "Approval for create_jira_ticket",
    });
    await first.getByRole("button", { name: "Approve", exact: true }).click();
    await second.getByRole("button", { name: "Reject", exact: true }).click();
    await second.getByRole("button", { name: "Confirm reject" }).click();
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await page.waitForFunction(
      () => !document.querySelector('[aria-label="Approval for send_email"]')
    );
    assert.equal(submissions.length, 1);
    assert.deepEqual(submissions[0].command.resume, {
      [firstId]: { decisions: [{ type: "approve" }] },
      [secondId]: { decisions: [{ type: "reject" }] },
    });
    assert.deepEqual(pageErrors, []);
  }
);

test(
  "a stale manual review refreshes the conversation without sending",
  options,
  async (t) => {
    const { page, submissions } = await fixture(t, {
      old: [review(firstId, "send_email")],
      current: [review(secondId, "create_jira_ticket")],
    });
    await page
      .getByRole("article", { name: "Approval for send_email" })
      .getByRole("button", { name: "Approve", exact: true })
      .click();
    await page
      .getByRole("article", { name: "Approval for create_jira_ticket" })
      .waitFor();
    assert.equal(
      await page
        .getByRole("article", { name: "Approval for send_email" })
        .count(),
      0
    );
    assert.equal(submissions.length, 0);
  }
);

test(
  "an unconsumed approval reloads its current arguments even if the stream dropped it",
  options,
  async (t) => {
    const oldReview = review(firstId, "send_email");
    oldReview.value.action_requests[0].args.subject = "Original subject";
    const currentReview = structuredClone(oldReview);
    currentReview.value.action_requests[0].args.subject = "Updated subject";
    const { page, submissions } = await fixture(t, {
      old: [oldReview],
      afterResume: [currentReview],
      staleHistory: true,
    });
    const card = page.getByRole("article", {
      name: "Approval for send_email",
    });
    await card.getByText(/Original subject/).waitFor();
    await card.getByRole("button", { name: "Approve", exact: true }).click();
    await card.getByText(/Updated subject/).waitFor();
    await page
      .getByText("The approval is still pending. Review it and try again.")
      .waitFor();
    assert.equal(submissions.length, 1);
  }
);

test(
  "the history of a completed task cannot reopen its approval alongside a waiting sibling",
  options,
  async (t) => {
    const continuation = review(firstId, "continue_run");
    const h = await fixture(t, {
      old: [continuation, review(secondId, "search_jira_tickets")],
      current: [continuation],
      completedHistoryId: secondId,
    });
    await h.page
      .getByRole("article", { name: "Approval for continue_run" })
      .waitFor();
    assert.equal(
      await h.page
        .getByRole("article", { name: "Approval for search_jira_tickets" })
        .count(),
      0
    );
    assert.equal(h.submissions.length, 0);
    assert.deepEqual(h.pageErrors, []);
  }
);

test(
  "a stale history response cannot replace the current approval",
  options,
  async (t) => {
    const { page, submissions } = await fixture(t, {
      old: [review(firstId, "send_email")],
      current: [review(secondId, "create_jira_ticket")],
      staleHistory: true,
    });
    await page
      .getByRole("article", { name: "Approval for send_email" })
      .getByRole("button", { name: "Approve", exact: true })
      .click();
    await page
      .getByRole("article", { name: "Approval for create_jira_ticket" })
      .waitFor();
    assert.equal(
      await page
        .getByRole("article", { name: "Approval for send_email" })
        .count(),
      0
    );
    assert.equal(submissions.length, 0);
  }
);

test(
  "a confirmed resume stays cleared when history is stale",
  options,
  async (t) => {
    const { page, submissions, postflight } = await fixture(t, {
      old: [review(firstId, "send_email")],
      staleHistory: true,
    });
    const approval = page.getByRole("article", {
      name: "Approval for send_email",
    });
    await approval
      .getByRole("button", { name: "Approve", exact: true })
      .click();
    await postflight;
    await page
      .getByRole("button", { name: "Send message", exact: true })
      .waitFor();
    assert.equal(await approval.count(), 0);
    assert.equal(submissions.length, 1);
  }
);

test(
  "a successful stream that leaves the review pending is reported",
  options,
  async (t) => {
    const { page, submissions } = await fixture(t, {
      old: [review(firstId, "send_email")],
      noOp: true,
    });
    const approval = page.getByRole("article", {
      name: "Approval for send_email",
    });
    await approval
      .getByRole("button", { name: "Approve", exact: true })
      .click();
    await page.getByText(/Could not submit the approval/).waitFor();
    await page.getByText(/The approval is still pending/).waitFor();
    assert.equal(
      await approval
        .getByRole("button", { name: "Approve", exact: true })
        .isEnabled(),
      true
    );
    assert.equal(submissions.length, 1);
  }
);

test(
  "Allow reads skips a stale subagent review and approves the remaining read",
  options,
  async (t) => {
    const read1 = review(firstId, "search_jira_tickets");
    const read2 = review(secondId, "search_jira_tickets");
    const { page, submissions } = await fixture(t, {
      old: [read1, read2],
      current: [read2],
    });
    await page.getByRole("combobox", { name: /^Approval mode/ }).click();
    await page.getByRole("option", { name: /^Allow reads/ }).click();
    await page.waitForResponse((response) =>
      response.url().endsWith("/threads/reviews/runs/stream")
    );
    assert.equal(submissions.length, 1);
    assert.deepEqual(Object.keys(submissions[0].command.resume), [secondId]);
  }
);

test(
  "clearing the last stale review restores ordinary message sending",
  options,
  async (t) => {
    const { page, submissions } = await fixture(t, {
      old: [review(firstId, "send_email")],
      current: [],
    });
    await page
      .getByRole("article", { name: "Approval for send_email" })
      .getByRole("button", { name: "Approve", exact: true })
      .click();
    await page
      .getByRole("article", { name: "Approval for send_email" })
      .waitFor({ state: "detached" });
    await page
      .getByRole("button", { name: "Send message", exact: true })
      .waitFor();
    assert.equal(submissions.length, 0);
  }
);

test(
  "review together preserves per-interrupt batches and decision permissions",
  options,
  async (t) => {
    const first = {
      id: firstId,
      value: {
        action_requests: [
          { name: "send_email", args: { to: "one" } },
          { name: "create_jira_ticket", args: {} },
        ],
        review_configs: [
          { action_name: "send_email", allowed_decisions: ["approve"] },
          { action_name: "create_jira_ticket", allowed_decisions: ["reject"] },
        ],
      },
    };
    const second = {
      id: secondId,
      value: {
        action_requests: [{ name: "send_email", args: { to: "two" } }],
        review_configs: [
          { action_name: "send_email", allowed_decisions: ["reject"] },
        ],
      },
    };
    const { page, submissions } = await fixture(t, { old: [first, second] });
    await page.getByRole("button", { name: "Review together" }).click();
    const email = page.getByRole("article", {
      name: "Approval for send_email",
    });
    assert.equal(await email.count(), 2);
    await email
      .nth(0)
      .getByRole("button", { name: "Approve", exact: true })
      .click();
    assert.equal(
      await email
        .nth(1)
        .getByRole("button", { name: "Approve", exact: true })
        .count(),
      0
    );
    const jira = page.getByRole("article", {
      name: "Approval for create_jira_ticket",
    });
    await jira.getByRole("button", { name: "Reject", exact: true }).click();
    await jira.getByRole("button", { name: "Confirm reject" }).click();
    await email
      .nth(1)
      .getByRole("button", { name: "Reject", exact: true })
      .click();
    await email.nth(1).getByRole("button", { name: "Confirm reject" }).click();
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await page.waitForFunction(
      () => !document.querySelector('[aria-label="Approval for send_email"]')
    );
    assert.deepEqual(submissions[0].command.resume, {
      [firstId]: { decisions: [{ type: "approve" }, { type: "reject" }] },
      [secondId]: { decisions: [{ type: "reject" }] },
    });
  }
);

test(
  "Allow reads fills only the read decisions in a mixed review",
  options,
  async (t) => {
    const mixed = review(firstId, "search_jira_tickets");
    const write = review(firstId, "send_email").value;
    mixed.value.action_requests.push(...write.action_requests);
    mixed.value.review_configs.push({
      ...write.review_configs[0],
      allowed_decisions: ["reject"],
    });
    const { page, submissions, pageErrors } = await fixture(t, {
      old: [mixed],
    });
    const choose = async (mode) => {
      await page.getByRole("combobox", { name: /^Approval mode/ }).click();
      await page.getByRole("option", { name: new RegExp("^" + mode) }).click();
    };
    await choose("Allow reads");
    await page.getByText("1 of 2 reviewed").waitFor();
    assert.equal(
      await page
        .getByRole("button", { name: "Continue", exact: true })
        .isEnabled(),
      false
    );
    await choose("Interactive");
    await page.getByText("0 of 2 reviewed").waitFor();
    await choose("Allow reads");
    await page.getByText("1 of 2 reviewed").waitFor();
    const card = page.getByRole("article", { name: "Approval for send_email" });
    assert.equal(
      await card.getByRole("button", { name: "Approve", exact: true }).count(),
      0
    );
    await card.getByRole("button", { name: "Reject", exact: true }).click();
    await card.getByRole("button", { name: "Confirm reject" }).click();
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await card.waitFor({ state: "detached" });
    assert.deepEqual(
      submissions.map((s) => s.command.resume),
      [{ [firstId]: { decisions: [{ type: "approve" }, { type: "reject" }] } }]
    );
    assert.deepEqual(pageErrors, []);
  }
);

test(
  "Allow reads can be selected again after a failed preflight with no resume sent",
  options,
  async (t) => {
    const { page, submissions } = await fixture(t, {
      old: [review(firstId, "search_jira_tickets")],
      stateFailures: [403],
    });
    const enable = async () => {
      await page.getByRole("combobox", { name: /^Approval mode/ }).click();
      await page.getByRole("option", { name: /^Allow reads/ }).click();
    };
    await enable();
    await page
      .getByRole("combobox", {
        name: "Approval mode: Interactive",
        exact: true,
      })
      .waitFor();
    assert.equal(submissions.length, 0);
    await enable();
    await page
      .getByRole("article", { name: "Approval for search_jira_tickets" })
      .waitFor({ state: "detached" });
    assert.deepEqual(
      submissions.map((item) => Object.keys(item.command.resume)),
      [[firstId]]
    );
  }
);

test(
  "a queued continuation includes fresh read reviews from the previous run",
  options,
  async (t) => {
    const continuation = review(firstId, "continue_run");
    const nextRead = review("3".repeat(32), "search_jira_tickets");
    const h = await fixture(t, {
      old: [continuation, review(secondId, "search_jira_tickets")],
      holdStream: true,
      afterResume: [continuation, nextRead],
    });
    await h.page.getByRole("combobox", { name: /^Approval mode/ }).click();
    await h.page.getByRole("option", { name: /^Allow reads/ }).click();
    await h.streamStarted;
    await h.page
      .getByRole("article", { name: "Approval for continue_run" })
      .getByRole("button", { name: "Approve", exact: true })
      .click();
    await h.page.getByText(/Decision queued for/).waitFor();
    h.releaseStream();
    await h.page
      .getByRole("button", { name: "Send message", exact: true })
      .waitFor();
    assert.deepEqual(
      h.submissions.map((item) => Object.keys(item.command.resume).sort()),
      [[secondId], [firstId, nextRead.id]]
    );
    assert.deepEqual(h.pageErrors, []);
  }
);

test(
  "a continuation joins an automatic read that is still checking the checkpoint",
  options,
  async (t) => {
    const h = await fixture(t, {
      old: [
        review(firstId, "continue_run"),
        review(secondId, "search_jira_tickets"),
      ],
      holdFirstLookup: true,
    });
    await h.page.getByRole("combobox", { name: /^Approval mode/ }).click();
    await h.page.getByRole("option", { name: /^Allow reads/ }).click();
    await h.lookupStarted;
    await h.page
      .getByRole("article", { name: "Approval for continue_run" })
      .getByRole("button", { name: "Approve", exact: true })
      .click();
    h.releaseLookup();
    await h.streamStarted;
    assert.deepEqual(
      h.submissions.map((item) => Object.keys(item.command.resume).sort()),
      [[firstId, secondId]]
    );
    await h.page
      .getByRole("button", { name: "Send message", exact: true })
      .waitFor();
    assert.equal(h.submissions.length, 1);
    assert.deepEqual(h.pageErrors, []);
  }
);

test(
  "Allow reads respects explicit rejections and skips reads that changed during review",
  options,
  async (t) => {
    const continuation = review(firstId, "continue_run");
    const rejected = review(secondId, "search_jira_tickets");
    const read = review("3".repeat(32), "search_jira_tickets");
    const changed = structuredClone(read);
    changed.value.action_requests[0].args = { query: "new" };
    const h = await fixture(t, {
      old: [continuation, rejected, read],
      current: [continuation, rejected, changed],
      holdFirstLookup: true,
      holdStream: true,
    });
    await h.page.getByRole("combobox", { name: /^Approval mode/ }).click();
    await h.page.getByRole("option", { name: /^Allow reads/ }).click();
    await h.page
      .getByRole("combobox", { name: /^Approval mode: Allow reads/ })
      .waitFor();
    await h.page
      .getByRole("article", { name: "Approval for continue_run" })
      .getByRole("button", { name: "Approve", exact: true })
      .evaluate((button) => button.click());
    await h.lookupStarted;
    const ticket = h.page
      .getByRole("article", { name: "Approval for search_jira_tickets" })
      .first();
    await ticket.getByRole("button", { name: "Reject", exact: true }).click();
    await ticket.getByRole("button", { name: "Confirm reject" }).click();
    h.releaseLookup();
    await h.streamStarted;
    assert.deepEqual(h.submissions[0].command.resume, {
      [firstId]: { decisions: [{ type: "approve" }] },
      [secondId]: { decisions: [{ type: "reject" }] },
    });
    h.releaseStream();
    assert.deepEqual(h.pageErrors, []);
  }
);

test(
  "opting out during a manual checkpoint lookup sends only the manual decision",
  options,
  async (t) => {
    const h = await fixture(t, {
      old: [
        review(firstId, "continue_run"),
        review(secondId, "search_jira_tickets"),
      ],
      holdFirstLookup: true,
    });
    const mode = h.page.getByRole("combobox", { name: /^Approval mode/ });
    await mode.click();
    await h.page.getByRole("option", { name: /^Allow reads/ }).click();
    await h.page
      .getByRole("combobox", { name: /^Approval mode: Allow reads/ })
      .waitFor();
    await h.page
      .getByRole("article", { name: "Approval for continue_run" })
      .getByRole("button", { name: "Approve", exact: true })
      .evaluate((button) => button.click());
    await h.lookupStarted;
    await mode.click();
    await h.page.getByRole("option", { name: /^Interactive/ }).click();
    h.releaseLookup();
    await h.postflight;
    assert.deepEqual(
      h.submissions.map((item) => Object.keys(item.command.resume)),
      [[firstId]]
    );
    await h.page
      .getByRole("article", { name: "Approval for search_jira_tickets" })
      .waitFor();
    assert.deepEqual(h.pageErrors, []);
  }
);

test(
  "manual decisions made during the checkpoint lookup share one resume",
  options,
  async (t) => {
    const h = await fixture(t, {
      old: [
        review(firstId, "send_email"),
        review(secondId, "create_jira_ticket"),
      ],
      holdFirstLookup: true,
    });
    const email = h.page.getByRole("article", {
      name: "Approval for send_email",
    });
    const ticket = h.page.getByRole("article", {
      name: "Approval for create_jira_ticket",
    });
    await email.getByRole("button", { name: "Approve", exact: true }).click();
    await h.lookupStarted;
    await ticket.getByRole("button", { name: "Reject", exact: true }).click();
    await ticket.getByRole("button", { name: "Confirm reject" }).click();
    assert.equal(h.submissions.length, 0);
    h.releaseLookup();
    await h.page
      .getByRole("button", { name: "Send message", exact: true })
      .waitFor();
    assert.deepEqual(
      h.submissions.map((item) => item.command.resume),
      [
        {
          [firstId]: { decisions: [{ type: "approve" }] },
          [secondId]: { decisions: [{ type: "reject" }] },
        },
      ]
    );
    assert.deepEqual(h.pageErrors, []);
  }
);

test(
  "Allow reads recovers from a transient checkpoint failure without another click",
  options,
  async (t) => {
    const h = await fixture(t, {
      old: [review(firstId, "search_jira_tickets")],
      stateFailures: [503],
    });
    const card = h.page.getByRole("article", {
      name: "Approval for search_jira_tickets",
    });
    await card.waitFor();
    await h.page.getByRole("combobox", { name: /^Approval mode/ }).click();
    await h.page.getByRole("option", { name: /^Allow reads/ }).click();
    await card.waitFor({ state: "detached" });
    await h.page
      .getByRole("button", { name: "Send message", exact: true })
      .waitFor();
    assert.deepEqual(
      h.submissions.map((item) => Object.keys(item.command.resume)),
      [[firstId]]
    );
    assert.equal(h.reads(), 3);
    assert.equal(
      await h.page
        .getByRole("combobox", {
          name: "Approval mode: Allow reads",
          exact: true,
        })
        .count(),
      1
    );
  }
);

test(
  "a changed review cannot borrow an independent click in the same batch",
  options,
  async (t) => {
    const email = review(firstId, "send_email");
    email.value.action_requests[0].args.subject = "Original subject";
    const changed = structuredClone(email);
    changed.value.action_requests[0].args.subject = "New subject";
    const ticket = review(secondId, "create_jira_ticket");
    const h = await fixture(t, {
      old: [email, ticket],
      current: [changed, ticket],
      holdFirstLookup: true,
    });
    const emailCard = h.page.getByRole("article", {
      name: "Approval for send_email",
    });
    const ticketCard = h.page.getByRole("article", {
      name: "Approval for create_jira_ticket",
    });
    await emailCard
      .getByRole("button", { name: "Approve", exact: true })
      .click();
    await h.lookupStarted;
    await ticketCard
      .getByRole("button", { name: "Approve", exact: true })
      .click();
    h.releaseLookup();
    await h.page
      .getByText(
        "This approval is no longer pending. Review the current action."
      )
      .waitFor();
    await emailCard.getByText(/New subject/).waitFor();
    assert.equal(
      await emailCard
        .getByRole("button", { name: "Approve", exact: true })
        .isEnabled(),
      true
    );
    await ticketCard.waitFor({ state: "detached" });
    assert.deepEqual(
      h.submissions.map((item) => Object.keys(item.command.resume)),
      [[secondId]]
    );
  }
);

test(
  "a transient verification failure rechecks the checkpoint after a write without replaying it",
  options,
  async (t) => {
    const h = await fixture(t, {
      old: [review(firstId, "send_email")],
      stateFailures: [null, 503],
    });
    await h.page
      .getByRole("article", { name: "Approval for send_email" })
      .getByRole("button", { name: "Approve", exact: true })
      .click();
    await h.postflight;
    await h.page
      .getByRole("button", { name: "Send message", exact: true })
      .waitFor();
    assert.equal(h.reads(), 3);
    assert.deepEqual(
      h.submissions.map((item) => Object.keys(item.command.resume)),
      [[firstId]]
    );
    assert.equal(
      await h.page.getByText(/Could not submit the approval/).count(),
      0
    );
  }
);

test("stale coalesced manual review unlocks immediately while sibling stream stays open and does not inherit sibling stream error", async () => {
  const snapshots = [];
  const session = createApprovalSubmissionSession((snap) => {
    snapshots.push(snap);
  });
  const streamGate = deferred();
  let siblingSettled = false;
  let staleOutcome = null;
  let siblingError = null;

  const firstReview = {
    resume: { [firstId]: { decisions: [{ type: "approve" }] } },
    reviewed: [review(firstId, "send_email")],
  };
  const secondReview = {
    resume: { [secondId]: { decisions: [{ type: "approve" }] } },
    reviewed: [review(secondId, "create_jira_ticket")],
  };

  const firstPromise = session
    .submit(firstReview, async ({ takeReviews, releaseUnmatched }) => {
      const batch = takeReviews();
      assert.equal(batch.length, 2);
      releaseUnmatched([firstId]);
      assert.deepEqual(
        snapshots.at(-1)?.ids,
        [secondId],
        "stale review ID must leave submittingIds immediately on releaseUnmatched"
      );
      await streamGate.promise;
      throw new Error("Sibling stream failed");
    })
    .then(
      (res) => {
        staleOutcome = { resolved: res };
      },
      (err) => {
        staleOutcome = { rejected: err };
      }
    );

  const secondPromise = session
    .submit(secondReview, async () => {
      throw new Error("Should coalesce into first submission");
    })
    .then(
      () => {
        siblingSettled = true;
      },
      (err) => {
        siblingSettled = true;
        siblingError = err;
      }
    );

  await firstPromise;
  assert.deepEqual(staleOutcome, { resolved: [] });
  assert.equal(
    siblingSettled,
    false,
    "sibling review must stay pending while stream is still open"
  );

  streamGate.resolve();
  await secondPromise;
  assert.equal(siblingSettled, true);
  assert.equal(siblingError?.message, "Sibling stream failed");
  assert.deepEqual(
    staleOutcome,
    { resolved: [] },
    "already-released stale review must not inherit sibling stream error"
  );
  assert.deepEqual(snapshots.at(-1)?.ids, []);
});

test(
  "stale coalesced manual review unlocks immediately in UI while sibling stream stays open and does not inherit sibling stream error",
  options,
  async (t) => {
    const email = review(firstId, "send_email");
    email.value.action_requests[0].args.subject = "Original subject";
    const changed = structuredClone(email);
    changed.value.action_requests[0].args.subject = "New subject";
    const ticket = review(secondId, "create_jira_ticket");
    const h = await fixture(t, {
      old: [email, ticket],
      current: [changed, ticket],
      holdFirstLookup: true,
      holdStream: true,
      failStream: true,
    });
    const emailCard = h.page.getByRole("article", {
      name: "Approval for send_email",
    });
    const ticketCard = h.page.getByRole("article", {
      name: "Approval for create_jira_ticket",
    });

    await emailCard
      .getByRole("button", { name: "Approve", exact: true })
      .click();
    await h.lookupStarted;
    await ticketCard
      .getByRole("button", { name: "Approve", exact: true })
      .click();
    h.releaseLookup();

    await h.streamStarted;
    await h.page
      .getByText(
        "This approval is no longer pending. Review the current action."
      )
      .waitFor();
    await emailCard.getByText(/New subject/).waitFor();
    assert.equal(
      await emailCard
        .getByRole("button", { name: "Approve", exact: true })
        .isEnabled(),
      true,
      "stale coalesced review must unlock while sibling stream is still open"
    );
    assert.equal(
      await ticketCard
        .getByRole("button", { name: "Approving...", exact: true })
        .isDisabled(),
      true
    );

    h.releaseStream();
    await h.page.getByText(/Could not submit the approval/).waitFor();
    assert.equal(
      await emailCard
        .getByRole("button", { name: "Approve", exact: true })
        .isEnabled(),
      true
    );
    assert.equal(
      await ticketCard
        .getByRole("button", { name: "Approve", exact: true })
        .isEnabled(),
      true
    );
    assert.deepEqual(h.pageErrors, []);
  }
);

test(
  "Allow reads resumes a merged batch once even when multiple tasks report it",
  options,
  async (t) => {
    const batch = review(firstId, "search_jira_tickets");
    batch.value.action_requests.push({
      name: "search_jira_tickets",
      args: { jql: "project = TEST" },
    });
    const { page, submissions, pageErrors, releaseLookup } = await fixture(t, {
      old: [batch, structuredClone(batch)],
      holdFirstLookup: true,
    });
    await page.getByRole("combobox", { name: /^Approval mode/ }).click();
    await page.getByRole("option", { name: /^Allow reads/ }).click();
    await page.getByText("Approving reads automatically").waitFor();
    assert.equal(
      await page.getByRole("button", { name: "Continue", exact: true }).count(),
      0
    );
    releaseLookup();
    await page
      .getByText("Approving reads automatically")
      .waitFor({ state: "detached" });
    assert.deepEqual(
      submissions.map((s) => s.command.resume),
      [
        {
          [firstId]: { decisions: [{ type: "approve" }, { type: "approve" }] },
        },
      ]
    );
    assert.equal(await page.getByText("2 of 2 reviewed").count(), 0);
    assert.deepEqual(pageErrors, []);
  }
);

test(
  "Allow reads leaves a large Jira log for the user alongside automatic reads",
  options,
  async (t) => {
    const log = review(secondId, "get_jira_attachment");
    log.value.action_requests[0].args = {
      ticket_key: "ABC-7",
      attachment_id: "42",
      log_analysis: { filename: "capture.mf4", size_bytes: 10000001 },
    };
    log.value.review_configs[0].requires_human_approval = true;
    const { page, submissions, pageErrors } = await fixture(t, {
      old: [review(firstId, "search_jira_tickets"), log],
    });
    const prompt = page.getByRole("article", {
      name: "Approval for get_jira_attachment",
    });
    await page.getByRole("combobox", { name: /^Approval mode/ }).click();
    await page.getByRole("option", { name: /^Allow reads/ }).click();
    await page
      .getByRole("article", { name: "Approval for search_jira_tickets" })
      .waitFor({ state: "detached" });
    await prompt.waitFor();
    assert.deepEqual(
      submissions.map((s) => Object.keys(s.command.resume)),
      [[firstId]]
    );
    assert.equal(
      await prompt.getByRole("button", { name: "Edit", exact: true }).count(),
      0
    );
    await prompt.getByRole("button", { name: "Approve", exact: true }).click();
    await prompt.waitFor({ state: "detached" });
    assert.deepEqual(submissions[1].command.resume, {
      [secondId]: { decisions: [{ type: "approve" }] },
    });
    assert.deepEqual(pageErrors, []);
  }
);
