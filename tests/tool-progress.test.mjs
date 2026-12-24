import test from "node:test";
import assert from "node:assert/strict";
import {
  beginRun,
  ingestProgress,
  EMPTY_PROGRESS,
  toolGroupSummary,
} from "../src/lib/tool-progress.ts";
import { reconcileConversation } from "../src/app/hooks/internal/conversationProjection.ts";
import { agentActivity } from "../src/lib/agent-activity.ts";

const call = (id = "one", name = "lookup") => ({
  id,
  name,
  args: { input: "private" },
});
const ai = {
  type: "ai",
  id: "a",
  content: "",
  tool_calls: [call(), call("two")],
};
const event = (phase, patch = {}) => ({
  kind: "tool_progress",
  name: "lookup",
  phase,
  attempt_id: "attempt",
  run_id: "run",
  tool_call_id: "one",
  namespace: "",
  ...patch,
});
const initial = beginRun(EMPTY_PROGRESS, "run");
const project = (
  progress,
  ns = "",
  messages = [ai],
  waiting = false,
  running = true
) =>
  reconcileConversation(null, messages, {
    isWaiting: waiting,
    isRunning: running,
    progress,
    namespace: ns,
  });
const statuses = (progress, ns = "") =>
  project(progress, ns)[0].toolCalls.map((c) => c.status);

test("prepare until verified dispatch and preserve the original rows for unrelated changes", () => {
  const prepared = project(initial);
  assert.equal(agentActivity(prepared, true, false), "Preparing 2 tools");
  assert.equal(toolGroupSummary(prepared[0].toolCalls), "Preparing 2 tools");
  const active = ingestProgress(initial, event("running"));
  const live = reconcileConversation(prepared, [ai], {
    isWaiting: false,
    isRunning: true,
    progress: active,
  });
  assert.deepEqual(statuses(active), ["running", "pending"]);
  assert.equal(live[0].toolCalls[1], prepared[0].toolCalls[1]);
  assert.equal(agentActivity(live, true, false), "Running tool");
  assert.equal(toolGroupSummary(live[0].toolCalls), "Running 1 of 2 tools");
  const complete = ingestProgress(active, event("completed"));
  assert.deepEqual(statuses(complete), ["completed", "pending"]);
  assert.equal(ingestProgress(complete, event("running")), complete);
  assert.equal(ingestProgress(complete, event("completed")), complete);
});

test("real results, rejected approvals and restored checkpoints override progress", () => {
  const active = ingestProgress(initial, event("running"));
  const result = {
    type: "tool",
    id: "t",
    name: "lookup",
    tool_call_id: "one",
    content: "out",
    status: "error",
  };
  assert.equal(
    project(active, "", [ai, result])[0].toolCalls[0].status,
    "error"
  );
  assert.equal(
    project(active, "", [
      ai,
      { ...result, artifact: { outcome: "rejected" } },
    ])[0].toolCalls[0].status,
    "cancelled"
  );
  const approval = ingestProgress(initial, event("waiting"));
  assert.equal(
    project(approval, "", [ai], true, false)[0].toolCalls[0].status,
    "approval"
  );
  assert.equal(
    project(active, "", [ai], false, false)[0].toolCalls[0].status,
    "interrupted"
  );
  const retry = ingestProgress(
    approval,
    event("running", { attempt_id: "new" })
  );
  assert.equal(ingestProgress(retry, event("waiting")), retry);
  assert.deepEqual(
    statuses(ingestProgress(retry, event("cancelled", { attempt_id: "new" }))),
    ["cancelled", "pending"]
  );
});

test("run, name and SDK namespace isolate late events from sibling agents", () => {
  const child = ingestProgress(
    initial,
    event("running", { namespace: "tools:A" }),
    ["tools:A"]
  );
  assert.deepEqual(statuses(child), ["pending", "pending"]);
  assert.deepEqual(statuses(child, "tools:A"), ["running", "pending"]);
  assert.deepEqual(statuses(child, "tools:B"), ["pending", "pending"]);
  assert.equal(
    ingestProgress(child, event("running", { namespace: "tools:B" }), [
      "tools:A",
    ]),
    child
  );
  const next = beginRun(child, "other");
  assert.deepEqual(statuses(next, "tools:A"), ["pending", "pending"]);
  assert.equal(ingestProgress(next, event("completed")), next);
  assert.equal(beginRun(child, "run"), child);
  assert.deepEqual(
    statuses(ingestProgress(initial, event("running", { name: "changed" }))),
    ["pending", "pending"]
  );
  assert.equal(
    ingestProgress(initial, { kind: "tool_progress", phase: "running" }),
    initial
  );
  assert.equal(ingestProgress(initial, event("unknown")), initial);
  const previous = project(child, "tools:A", [
    ai,
    { type: "human", content: "follow-up" },
  ]);
  assert.equal(previous[0].toolCalls[0].status, "interrupted");
});

test("partial parallel chunks join by output index without materializing arguments", () => {
  const chunks = {
    type: "ai",
    id: "partial",
    content: "",
    tool_call_chunks: [
      { index: 1, id: "two", name: "lookup", args: '{"secret":' },
      { index: 0, id: "one", name: "lookup", args: '{"other":' },
      { index: 1, args: "1" },
    ],
  };
  const projected = project(initial, "", [chunks])[0].toolCalls;
  assert.deepEqual(
    projected.map((c) => [c.id, c.name, c.status, c.args]),
    [
      ["one", "lookup", "pending", {}],
      ["two", "lookup", "pending", {}],
    ]
  );
  const normalized = project(initial, "", [
    { ...chunks, tool_calls: [call(), call("two")] },
  ])[0].toolCalls;
  assert.equal(normalized.length, 2);
  const failed = ingestProgress(initial, event("failed"));
  assert.deepEqual(statuses(failed), ["error", "pending"]);
});

test("paused approval wait demotes running tools to waiting", () => {
  const running = ingestProgress(initial, event("running"));
  const paused = project(running, "", [ai], true, false)[0].toolCalls;
  assert.deepEqual(
    paused.map((c) => c.status),
    ["waiting", "waiting"]
  );
  const approval = ingestProgress(initial, event("waiting"));
  const waitingReview = project(approval, "", [ai], true, false)[0].toolCalls;
  assert.deepEqual(
    waitingReview.map((c) => c.status),
    ["approval", "waiting"]
  );
});

test("stabilizeSubagents updates when namespace or startedAt changes", async () => {
  const { EMPTY_STABLE_SUBAGENTS, stabilizeSubagents } =
    await import("../src/app/hooks/internal/stableSubagents.ts");
  const base = {
    id: "sub-1",
    status: "running",
    namespace: [],
    startedAt: undefined,
    result: undefined,
    values: {},
    error: undefined,
    messages: [],
  };
  const first = stabilizeSubagents(
    EMPTY_STABLE_SUBAGENTS,
    new Map([["sub-1", base]])
  );
  const withNamespace = { ...base, namespace: ["tools:sub-1"] };
  const second = stabilizeSubagents(first, new Map([["sub-1", withNamespace]]));
  assert.notEqual(second, first);
  assert.deepEqual(second.map.get("sub-1")?.namespace, ["tools:sub-1"]);

  const withStarted = { ...withNamespace, startedAt: new Date(1000) };
  const third = stabilizeSubagents(second, new Map([["sub-1", withStarted]]));
  assert.notEqual(third, second);
  assert.equal(third.map.get("sub-1")?.startedAt?.getTime(), 1000);
});

test("hasToolResultStatus treats cancelled writes as inspectable results", async () => {
  const { hasToolResultStatus } = await import("../src/lib/tool-progress.ts");
  assert.equal(hasToolResultStatus("completed"), true);
  assert.equal(hasToolResultStatus("error"), true);
  assert.equal(hasToolResultStatus("cancelled"), true);
  assert.equal(hasToolResultStatus("running"), false);
  assert.equal(hasToolResultStatus("pending"), false);
});
