import assert from "node:assert/strict";
import test from "node:test";
import {
  buildAutopilotResume,
  buildReadOnlyResume,
  canUseAutopilot,
  coveredReadActions,
} from "../src/lib/autopilot.ts";

const action = (name) => ({
  name,
  args: { title: "Keep exactly as proposed" },
});
const interrupt = (id, actions, configs) => ({
  id,
  value: { action_requests: actions, review_configs: configs },
});

test("autopilot is restricted to admin and developer roles", () => {
  for (const role of ["admin", "developer"])
    assert.equal(canUseAutopilot(role), true);
  for (const role of [undefined, null, "user", "Admin", "unknown"])
    assert.equal(canUseAutopilot(role), false);
});

test("all parallel interrupts and batched actions receive ordered approve decisions", () => {
  const pending = [
    interrupt("one", [action("write"), action("send")]),
    interrupt("two", [action("write")]),
  ];
  const original = structuredClone(pending);
  assert.deepEqual(buildAutopilotResume(pending), {
    one: { decisions: [{ type: "approve" }, { type: "approve" }] },
    two: { decisions: [{ type: "approve" }] },
  });
  assert.deepEqual(pending, original);
  assert.deepEqual(buildAutopilotResume([]), {});
});

test("snake and camel case review configs both enforce allowed decisions", () => {
  for (const config of [
    { action_name: "write", allowed_decisions: ["approve", "reject"] },
    { actionName: "write", allowedDecisions: ["approve"] },
  ]) {
    assert.deepEqual(
      buildAutopilotResume([interrupt("one", [action("write")], [config])]),
      { one: { decisions: [{ type: "approve" }] } }
    );
  }
  for (const config of [
    { action_name: "write", allowed_decisions: ["edit", "reject"] },
    { actionName: "write", allowedDecisions: [] },
    { actionName: "write", allowedDecisions: "approve" },
  ]) {
    assert.throws(
      () =>
        buildAutopilotResume([interrupt("one", [action("write")], [config])]),
      /cannot be approved automatically/
    );
  }
});

test("unknown and malformed interventions stop automation without inventing answers", () => {
  for (const pending of [
    [{ id: "question", value: "Which project?" }],
    [interrupt(undefined, [action("write")])],
    [interrupt("one", [])],
    [interrupt("one", [null])],
    [interrupt("one", [{ name: "write", args: null }])],
    [interrupt("one", [action("write")], "bad")],
    [interrupt("one", [action("write")], [null])],
    [interrupt("one", [action("write")]), interrupt("one", [action("write")])],
  ])
    assert.throws(() => buildAutopilotResume(pending), /manual review/);
});

test("explicit malformed or unmatched review configs never authorize an approval", () => {
  for (const configs of [
    [{ action_name: "write", allowed_decisions: null }],
    [{ allowed_decisions: ["reject"] }],
    [{ action_name: "other", allowed_decisions: ["approve"] }],
  ]) {
    assert.throws(
      () =>
        buildAutopilotResume([interrupt("one", [action("write")], configs)]),
      /manual review|cannot be approved/
    );
  }
});

test("repeated same-named tools retain their batch approvals", () => {
  const config = {
    action_name: "write",
    allowed_decisions: ["approve", "reject"],
  };
  assert.deepEqual(
    buildAutopilotResume([
      interrupt("batch", [action("write"), action("write")], [config, config]),
    ]),
    {
      batch: { decisions: [{ type: "approve" }, { type: "approve" }] },
    }
  );
});

test("Autopilot approves Jenkins reviews from older checkpoints", () => {
  const name = "generate_ftp_804_reports";
  const pending = [
    interrupt(
      "jenkins",
      [action(name)],
      [
        {
          action_name: name,
          allowed_decisions: ["approve", "edit", "reject"],
          requires_human_approval: true,
        },
      ]
    ),
  ];
  assert.deepEqual(buildAutopilotResume(pending), {
    jenkins: { decisions: [{ type: "approve" }] },
  });
});

const READS = new Set(["search_jira_tickets", "get_jira_ticket"]);

test("repeated reads use the same positional permissions as the review panel", () => {
  const name = "get_jira_ticket";
  const item = interrupt(
    "pair",
    [action(name), action(name)],
    [
      { action_name: name, allowed_decisions: ["approve"] },
      { action_name: name, allowed_decisions: ["reject"] },
    ]
  );
  assert.deepEqual(coveredReadActions([item], READS).get(item), [true, false]);
  assert.deepEqual(buildReadOnlyResume([item], READS), {});
  assert.throws(() => buildAutopilotResume([item]), /cannot be approved/);
});

test("conflicting action and permission aliases cannot authorize reads", () => {
  const name = "get_jira_ticket";
  const read = action(name);
  const rule = { action_name: name, allowed_decisions: ["approve"] };
  for (const value of [
    { action_requests: [{ ...read, action_name: "send_email" }] },
    { action_requests: [read], actionRequests: [action("send_email")] },
    {
      action_requests: [read],
      reviewConfigs: [{ actionName: name, allowedDecisions: ["reject"] }],
    },
    {
      action_requests: [read],
      review_configs: [{ ...rule, actionName: "send_email" }],
    },
    {
      action_requests: [read],
      review_configs: [{ ...rule, allowedDecisions: ["reject"] }],
    },
    { action_requests: [read], review_configs: [rule], reviewConfigs: [] },
  ]) {
    const pending = [{ id: "read", value }];
    assert.deepEqual(buildReadOnlyResume(pending, READS), {});
    assert.throws(
      () => buildAutopilotResume(pending),
      /manual review|cannot be approved/
    );
  }
});

test("allow reads approves only interrupts made entirely of read tools", () => {
  const readConfig = {
    action_name: "search_jira_tickets",
    allowed_decisions: ["approve", "edit", "reject"],
  };
  const pending = [
    interrupt("reads", [
      action("search_jira_tickets"),
      action("get_jira_ticket"),
    ]),
    interrupt("write", [action("send_email")]),
    interrupt("mixed", [action("get_jira_ticket"), action("send_email")]),
    interrupt("configured", [action("search_jira_tickets")], [readConfig]),
    interrupt(
      "legacy",
      [action("search_jira_tickets")],
      [{ ...readConfig, requiresHumanApproval: true }]
    ),
  ];
  assert.deepEqual(buildReadOnlyResume(pending, READS), {
    reads: { decisions: [{ type: "approve" }, { type: "approve" }] },
    configured: { decisions: [{ type: "approve" }] },
    legacy: { decisions: [{ type: "approve" }] },
  });
});

test("allow reads leaves malformed, duplicate, and non-approvable reads for the user", () => {
  const search = action("search_jira_tickets");
  for (const pending of [
    [{ id: "question", value: "Which project?" }],
    [interrupt(undefined, [search])],
    [interrupt("empty", [])],
    [interrupt("dup", [search]), interrupt("dup", [search])],
    [
      interrupt(
        "reject-only",
        [search],
        [{ action_name: "search_jira_tickets", allowed_decisions: ["reject"] }]
      ),
    ],
    [interrupt("unmatched", [search], [{ action_name: "other" }])],
  ])
    assert.deepEqual(buildReadOnlyResume(pending, READS), {});
  assert.deepEqual(
    buildReadOnlyResume([interrupt("one", [search])], new Set()),
    {}
  );
});

test("PendingToolApprovals keeps duplicate-ID read batches manual instead of hiding controls", async () => {
  const React = await import("react");
  const { renderToStaticMarkup } = await import("react-dom/server");
  const { PendingToolApprovals } =
    await import("../src/app/components/PendingToolApproval.tsx");
  const duplicateBatch = [
    interrupt("dup-id", [
      action("search_jira_tickets"),
      action("get_jira_ticket"),
    ]),
    interrupt("dup-id", [
      action("search_jira_tickets"),
      action("get_jira_ticket"),
    ]),
  ];
  const html = renderToStaticMarkup(
    React.createElement(PendingToolApprovals, {
      interrupts: duplicateBatch,
      readTools: READS,
      submittingIds: [],
      onSubmit: () => {},
    })
  );
  assert.doesNotMatch(html, /Approving reads automatically/);
  assert.match(html, /Review pending actions/);
});

test("coveredReadActions shares unique-ID and permission rules while exposing per-action coverage for mixed batches", () => {
  const mixed = interrupt("mix-1", [
    action("search_jira_tickets"),
    action("send_email"),
  ]);
  const dupA = interrupt("dup", [action("search_jira_tickets")]);
  const dupB = interrupt("dup", [action("get_jira_ticket")]);
  const rejectOnly = interrupt(
    "ro-1",
    [action("search_jira_tickets")],
    [{ action_name: "search_jira_tickets", allowed_decisions: ["reject"] }]
  );
  const coverage = coveredReadActions([mixed, dupA, dupB, rejectOnly], READS);
  assert.deepEqual(coverage.get(mixed), [true, false]);
  assert.equal(coverage.get(dupA), undefined);
  assert.equal(coverage.get(dupB), undefined);
  assert.deepEqual(coverage.get(rejectOnly), [false]);
});
