import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { prerender } from "react-dom/static";
import { renderToStaticMarkup } from "react-dom/server";
import { PendingToolApprovals } from "../src/app/components/PendingToolApproval.tsx";

function approvalPanel(interrupts, submittingIds = []) {
  return createElement(PendingToolApprovals, {
    interrupts,
    submittingIds,
    onSubmit() {},
  });
}

const sameNamedWrites = ["First", "Second"].map((title) => ({
  id: title.toLowerCase(),
  value: {
    action_requests: [
      {
        name: "create_jira_ticket",
        args: { title },
        description: `Create the **${title.toLowerCase()}** reviewed ticket.`,
      },
    ],
  },
}));

test("same-named approvals render the arguments for each interrupt", async () => {
  const { prelude } = await prerender(approvalPanel(sameNamedWrites));
  const html = (await new Response(prelude).text()).replaceAll("<!-- -->", "");
  assert.match(html, /Create the <strong>first<\/strong> reviewed ticket/);
  assert.match(html, /Create the <strong>second<\/strong> reviewed ticket/);
  assert.equal([...html.matchAll(/>Approve<\/button>/g)].length, 2);
});

test("a multi-action interrupt renders an ordered review with its allowed decisions", () => {
  const batch = {
    id: "search-batch",
    value: {
      action_requests: [
        {
          name: "search_jira_tickets",
          args: { jql: "project = DEMO ORDER BY created DESC" },
        },
        {
          name: "search_confluence",
          args: { cql: 'space = "DEMO"' },
        },
      ],
      review_configs: [
        {
          action_name: "search_jira_tickets",
          allowed_decisions: ["approve", "edit", "reject"],
        },
        {
          action_name: "search_confluence",
          allowed_decisions: ["approve", "reject"],
        },
      ],
    },
  };
  const html = renderToStaticMarkup(approvalPanel([batch]));
  assert.match(html, /Review pending actions/);
  assert.match(html, /0 of 2 reviewed/);
  assert.ok(
    html.indexOf("Approval for search_jira_tickets") <
      html.indexOf("Approval for search_confluence")
  );
  assert.equal([...html.matchAll(/>Edit<\/button>/g)].length, 1);
  assert.match(html, /<button[^>]*disabled=""[^>]*>Continue<\/button>/);
});

test("concurrent panels disable only their own submission", () => {
  const html = renderToStaticMarkup(approvalPanel(sameNamedWrites, ["first"]));
  assert.match(html, /Approving\.\.\./);
  assert.match(html, />Approve<\/button>/);
});

test("explicit incomplete or conflicting permissions never enable default controls", () => {
  const name = "create_jira_ticket";
  for (const review_configs of [
    [],
    [{ action_name: "other", allowed_decisions: ["approve"] }],
    [{ action_name: name, allowedDecisions: null }],
    [
      {
        action_name: name,
        actionName: "other",
        allowed_decisions: ["approve"],
      },
    ],
    [
      {
        action_name: name,
        allowedDecisions: ["approve"],
        allowed_decisions: ["reject"],
      },
    ],
    [
      { action_name: name, allowed_decisions: ["approve"] },
      { action_name: name, allowed_decisions: ["reject"] },
    ],
  ]) {
    const item = structuredClone(sameNamedWrites[0]);
    item.value.review_configs = review_configs;
    const html = renderToStaticMarkup(approvalPanel([item]));
    assert.match(html, /approval could not be displayed/i);
    assert.doesNotMatch(html, />(Approve|Edit|Reject)<\/button>/);
  }
});

test("a single named rule applies to every occurrence in a batch", () => {
  const review = {
    id: "batch",
    value: {
      action_requests: sameNamedWrites.flatMap(
        (item) => item.value.action_requests
      ),
      review_configs: [
        { actionName: "create_jira_ticket", allowedDecisions: ["reject"] },
      ],
    },
  };
  const html = renderToStaticMarkup(approvalPanel([review]));
  assert.equal([...html.matchAll(/>Reject<\/button>/g)].length, 2);
  assert.doesNotMatch(html, />(Approve|Edit)<\/button>/);
});
