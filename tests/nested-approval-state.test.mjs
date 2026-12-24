import assert from "node:assert/strict";
import test from "node:test";
import {
  pendingApprovalInterrupts,
  readApprovalCheckpoint,
} from "../src/app/utils/interruptResume.ts";

test("finds and deduplicates approvals across nested subagent snapshots", () => {
  const first = { id: "one", value: { action_requests: [] } };
  const second = { id: "two", value: { action_requests: [] } };
  const state = {
    tasks: [
      {
        interrupts: [],
        state: {
          tasks: [
            {
              interrupts: [first],
              state: { tasks: [{ interrupts: [second, first] }] },
            },
          ],
        },
      },
    ],
  };
  assert.deepEqual(
    pendingApprovalInterrupts(state).map((item) => item.id),
    ["one", "two"]
  );
  assert.deepEqual(
    pendingApprovalInterrupts({
      tasks: [{ state: { checkpoint_id: "not-expanded" } }],
    }),
    []
  );
});

test("only unchanged, still-pending reviews keep their decisions", async () => {
  const { currentApprovalDecisions } =
    await import("../src/app/utils/interruptResume.ts");
  const approve = { decisions: [{ type: "approve" }] };
  const reviewed = [
    {
      id: "one",
      value: { action_requests: [{ name: "search", args: { a: 1, b: 2 } }] },
    },
    {
      id: "two",
      value: {
        action_requests: [{ name: "send_email", args: { to: "alice" } }],
      },
    },
    { id: "three", value: { action_requests: [{ name: "search", args: {} }] } },
  ];
  const current = [
    {
      id: "one",
      value: { action_requests: [{ args: { b: 2, a: 1 }, name: "search" }] },
    },
    {
      id: "two",
      value: { action_requests: [{ name: "send_email", args: { to: "bob" } }] },
    },
  ];
  assert.deepEqual(
    currentApprovalDecisions(
      { one: approve, two: approve, three: approve },
      reviewed,
      current
    ),
    { one: approve }
  );
});

test("malformed interrupt IDs cannot be sent as an ambiguous scalar resume", async () => {
  const { validateResumeIds } =
    await import("../src/app/utils/interruptResume.ts");
  assert.doesNotThrow(() =>
    validateResumeIds(["a".repeat(32), "b".repeat(32)])
  );
  for (const ids of [[], ["first"], ["A".repeat(32)], ["1".repeat(31)]])
    assert.throws(() => validateResumeIds(ids), /invalid ID/);
});

test("the SDK's camelCase aliases match the raw server review", async () => {
  const { currentApprovalDecisions } =
    await import("../src/app/utils/interruptResume.ts");
  const action = { name: "search", args: { query: "x" } };
  const config = {
    action_name: "search",
    allowed_decisions: ["approve", "reject"],
  };
  const raw = { action_requests: [action], review_configs: [config] };
  const normalized = {
    action_requests: [{ ...action, action_name: "search" }],
    actionRequests: [{ ...action, action_name: "search" }],
    review_configs: [{ ...config, allowedDecisions: config.allowed_decisions }],
    reviewConfigs: [{ ...config, allowedDecisions: config.allowed_decisions }],
  };
  const approval = { decisions: [{ type: "approve" }] };
  assert.deepEqual(
    currentApprovalDecisions(
      { a: approval },
      [{ id: "a", value: normalized }],
      [{ id: "a", value: raw }]
    ),
    { a: approval }
  );
});

test("cancelling an approval during retry backoff prevents a second checkpoint GET", async () => {
  const controller = new AbortController();
  let attempts = 0;
  const pending = readApprovalCheckpoint(async () => {
    attempts++;
    throw Object.assign(new Error("Unavailable"), { status: 503 });
  }, controller.signal);
  await new Promise(setImmediate);
  controller.abort();
  await assert.rejects(pending, { name: "AbortError" });
  assert.equal(attempts, 1);
});

test("a conflicting SDK alias or null permission invalidates an earlier decision", async () => {
  const { currentApprovalDecisions } =
    await import("../src/app/utils/interruptResume.ts");
  const action = { name: "search", args: { query: "x" } };
  const config = { action_name: "search", allowed_decisions: ["approve"] };
  const value = { action_requests: [action], review_configs: [config] };
  const resume = { a: { decisions: [{ type: "approve" }] } };
  for (const current of [
    {
      ...value,
      actionRequests: [action],
      action_requests: [{ ...action, name: "write" }],
    },
    { ...value, reviewConfigs: [config], review_configs: [] },
    {
      ...value,
      review_configs: [
        {
          ...config,
          allowedDecisions: ["approve"],
          allowed_decisions: ["reject"],
        },
      ],
    },
    { ...value, review_configs: [{ ...config, allowedDecisions: null }] },
  ]) {
    assert.deepEqual(
      currentApprovalDecisions(
        resume,
        [{ id: "a", value }],
        [{ id: "a", value: current }]
      ),
      {}
    );
  }
});

test("conflicting reviews under one ID cannot pass preflight", async () => {
  const { currentApprovalDecisions } =
    await import("../src/app/utils/interruptResume.ts");
  const read = {
    id: "one",
    value: { action_requests: [{ name: "search", args: {} }] },
  };
  const write = {
    id: "one",
    value: { action_requests: [{ name: "send_email", args: {} }] },
  };
  const conflicts = pendingApprovalInterrupts({
    tasks: [{ interrupts: [write] }, { interrupts: [read] }],
  });
  const resume = { one: { decisions: [{ type: "approve" }] } };
  assert.deepEqual(currentApprovalDecisions(resume, [read], conflicts), {});
  assert.deepEqual(currentApprovalDecisions(resume, conflicts, [read]), {});
});
