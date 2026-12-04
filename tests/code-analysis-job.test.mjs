import test from "node:test";
import assert from "node:assert/strict";

import {
  analysisPollDelay,
  analysisJobSchema,
  analysisTargets,
  preparedDependencies,
  shouldPoll,
} from "../src/lib/code-analysis.ts";
import { groupAnalysisJobs } from "../src/lib/code-analysis-timeline.ts";
import {
  analysisActivity,
  analysisCoverage,
  analysisElapsed,
  analysisPercentage,
  analysisPhase,
  preparationProgress,
} from "../src/lib/code-analysis-progress.ts";

test("unknown-duration analysis does not invent progress or a finish time", () => {
  const job = analysisJobSchema.parse({
    job_id: "job",
    status: "running",
    operation: "analyze",
    progress: 5,
    phase: "waiting_for_model",
    started_at: "2026-11-06T05:51:41Z",
  });
  assert.equal(analysisPercentage(job), null);
  assert.equal(analysisPhase(job)[0], "Waiting for model response");
  assert.equal(
    analysisElapsed(job, Date.parse("2026-11-06T05:53:44Z")),
    "2m 3s"
  );
  const failed = {
    ...job,
    operation: "prepare",
    status: "failed",
    finished_at: "2026-11-06T06:10:56Z",
  };
  assert.equal(analysisElapsed(failed, Date.now()), "19m 15s");
  assert.match(analysisPhase(failed)[1], /Analysis has not started/);
});

test("progress data rejects invalid counts and excludes arbitrary worker content", () => {
  const job = analysisJobSchema.parse({
    job_id: "job",
    status: "running",
    result: {
      activity: { tool_calls: 3, read_range_count: 2, command: "PRIVATE" },
      preparation: {
        completed_entries: 10,
        total_entries: 5,
        target_index: 1,
        target_count: 1,
      },
    },
  });
  assert.deepEqual(analysisActivity(job), {
    tool_calls: 3,
    read_range_count: 2,
  });
  assert.equal(preparationProgress(job), null);
});

test("transient job failures use a bounded polling backoff", () => {
  assert.deepEqual(
    [0, 1, 2, 3, 4, 5, Number.POSITIVE_INFINITY].map(analysisPollDelay),
    [2000, 4000, 8000, 16000, 30000, 30000, 2000]
  );
});

test("cancel acknowledgement remains pending until the process has exited", () => {
  assert.equal(shouldPoll("cancel_requested"), true);
  assert.equal(shouldPoll("cancelled"), false);
  assert.equal(shouldPoll("succeeded"), false);
});

test("durable job output preserves bounded progress and immutable target identities", () => {
  const job = analysisJobSchema.parse({
    job_id: "job-1",
    status: "running",
    phase: "fetching_targets",
    progress: 37,
    result: {
      targets: [
        {
          server_id: "gerrit-primary",
          repository: "team/repo",
          revision: "a".repeat(40),
        },
        { repository: "team/repo", revision: "missing-server" },
      ],
    },
  });

  assert.equal(job.progress, 37);
  assert.deepEqual(analysisTargets(job.result), [
    {
      serverId: "gerrit-primary",
      repository: "team/repo",
      revision: "a".repeat(40),
    },
  ]);
});

test("older preparation receipts still parse without automatic dependency metadata", () => {
  const job = analysisJobSchema.parse({
    job_id: "prepare-1",
    operation: "prepare",
    status: "succeeded",
    result: { workspace_handle: "workspace-1", target_count: 1 },
  });

  assert.equal(job.result.workspace_handle, "workspace-1");
  assert.equal(preparedDependencies(job), null);
});

test("later replies and status checks preserve each job's conversation position", () => {
  const jobs = [
    { job_id: "analysis" },
    { job_id: "workspace" },
    { job_id: "before-chat" },
  ];
  const rows = [
    { stableKey: "request", toolCalls: [] },
    {
      stableKey: "launch",
      toolCalls: [
        {
          name: "analyze_code_workspace",
          args: {},
          result: '{"job_id":"analysis"}',
        },
      ],
    },
    {
      stableKey: "later",
      toolCalls: [
        {
          name: "get_code_analysis_job",
          args: {},
          result: { job_id: "analysis" },
        },
      ],
    },
  ];
  const groups = groupAnalysisJobs(
    rows,
    jobs,
    new Map([
      ["analysis", "later"],
      ["workspace", "request"],
      ["before-chat", ""],
    ])
  );
  assert.deepEqual(groups.get("launch"), [jobs[0]]);
  assert.deepEqual(groups.get("request"), [jobs[1]]);
  assert.deepEqual(groups.get(""), [jobs[2]]);
  assert.equal(groups.has("later"), false);
});

test("analysisCoverage ignores empty objects and parses bounded coverage counts", () => {
  const emptyJob = analysisJobSchema.parse({
    job_id: "job-empty",
    status: "succeeded",
    result: { coverage: {} },
  });
  assert.equal(analysisCoverage(emptyJob), null);

  const populatedJob = analysisJobSchema.parse({
    job_id: "job-cov",
    status: "succeeded",
    result: {
      coverage: {
        tool_calls: 12,
        read_range_count: 7,
        searched_path_count: 3,
      },
    },
  });
  assert.deepEqual(analysisCoverage(populatedJob), {
    tool_calls: 12,
    read_range_count: 7,
    searched_path_count: 3,
  });
});
