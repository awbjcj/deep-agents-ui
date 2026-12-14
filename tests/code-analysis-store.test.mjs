import assert from "node:assert/strict";
import test from "node:test";

import {
  AnalysisApiError,
  BUSY_THREAD_RETRY_STATUSES,
  isRetryableAnalysisError,
  shouldPoll,
} from "../src/lib/code-analysis.ts";
import {
  cancelTrackedAnalysisJob,
  getJobSnapshot,
  getThreadJobsSnapshot,
  isWorkspaceReleased,
  markWorkspaceReleased,
  refreshAnalysisJob,
  resetAnalysisJobStoreForTests,
  seedAnalysisJob,
  subscribeJob,
  subscribeThreadJobs,
  subscribeWorkspaceReleased,
} from "../src/lib/code-analysis/job-store.ts";
import { listWorkspaceSource } from "../src/lib/code-workspace.ts";
import {
  codeAnalysisJobId,
  EMPTY_JOB_GROUPS,
  groupAnalysisJobs,
} from "../src/lib/code-analysis-timeline.ts";
import {
  hasSavedAnalysisReport,
  saveAnalysisReportDeduplicated,
} from "../src/app/hooks/useAnalysisReportFile.ts";

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function makeVisibilityEnvironment() {
  const docTarget = new EventTarget();
  let hidden = false;
  Object.defineProperty(docTarget, "hidden", {
    configurable: true,
    get: () => hidden,
    set: (value) => {
      hidden = Boolean(value);
    },
  });
  const winTarget = new EventTarget();
  return {
    document: docTarget,
    window: winTarget,
    setHidden(value) {
      hidden = Boolean(value);
      docTarget.dispatchEvent(new Event("visibilitychange"));
    },
  };
}

async function flushMicrotasks(turns = 6) {
  for (let i = 0; i < turns; i += 1) {
    await new Promise((resolve) => setImmediate(resolve));
  }
}

test("thread discovery keeps the license failure visible alongside a large prepared analysis", async (t) => {
  t.after(resetAnalysisJobStoreForTests);
  const thread_id = "thread-with-dependencies";
  t.mock.method(globalThis, "fetch", async () =>
    jsonResponse([
      {
        job_id: "license-failure",
        thread_id,
        status: "failed",
        error_code: "plastic_license_invalid",
      },
      {
        job_id: "earlier-analysis",
        thread_id,
        status: "failed",
        payload: {
          target_handles: Array.from({ length: 21 }, (_, i) => `target-${i}`),
        },
      },
    ])
  );
  const unsubscribe = subscribeThreadJobs(thread_id, {
    listener: () => {},
    isLoading: false,
    getLatestMessageKey: () => "",
  });
  t.after(unsubscribe);
  await flushMicrotasks();
  const snapshot = getThreadJobsSnapshot(thread_id);
  assert.equal(snapshot.error, null);
  assert.equal(snapshot.jobs[0].error_code, "plastic_license_invalid");
  assert.equal(snapshot.jobs[1].payload.target_handles.length, 21);
});

test("AnalysisApiError classifies HTTP statuses and retry overrides deterministically", () => {
  for (const status of [401, 403, 404, 422]) {
    const error = new AnalysisApiError("Client error", { status });
    assert.equal(error.retryable, false, `status ${status} is non-retryable`);
    assert.equal(isRetryableAnalysisError(error), false);
    assert.equal(
      isRetryableAnalysisError(error, {
        retryStatuses: BUSY_THREAD_RETRY_STATUSES,
      }),
      false
    );
  }

  for (const status of [408, 429, 503]) {
    const error = new AnalysisApiError("Transient error", { status });
    assert.equal(error.retryable, true, `status ${status} is retryable`);
    assert.equal(isRetryableAnalysisError(error), true);
  }

  const conflictDefault = new AnalysisApiError("Thread is busy", {
    status: 409,
  });
  assert.equal(conflictDefault.retryable, false);
  assert.equal(isRetryableAnalysisError(conflictDefault), false);
  assert.equal(
    isRetryableAnalysisError(conflictDefault, {
      retryStatuses: BUSY_THREAD_RETRY_STATUSES,
    }),
    true
  );

  const conflictConfigured = new AnalysisApiError("Thread is busy", {
    status: 409,
    retryStatuses: BUSY_THREAD_RETRY_STATUSES,
  });
  assert.equal(conflictConfigured.retryable, true);
  assert.equal(isRetryableAnalysisError(conflictConfigured), true);
});

test("shouldPoll uses a positive allowlist so unknown future statuses fail safe", () => {
  assert.equal(shouldPoll("queued"), true);
  assert.equal(shouldPoll("running"), true);
  assert.equal(shouldPoll("cancel_requested"), true);

  for (const terminalOrUnknown of [
    "succeeded",
    "failed",
    "cancelled",
    "interrupted",
    "archived",
    "expired",
    "",
  ]) {
    assert.equal(shouldPoll(terminalOrUnknown), false);
  }
});

test("AnalysisJobStore shares one poller across multiple subscribers and skips refetch for terminal seeded jobs", async (t) => {
  resetAnalysisJobStoreForTests();
  const originalFetch = globalThis.fetch;
  let jobGets = 0;
  t.after(() => {
    globalThis.fetch = originalFetch;
    resetAnalysisJobStoreForTests();
  });

  globalThis.fetch = async (url) => {
    const path = String(url);
    if (path.includes("/code-analysis/jobs/job-running")) {
      jobGets += 1;
      return jsonResponse({
        job_id: "job-running",
        thread_id: "thread-1",
        operation: "analyze",
        status: "running",
        phase: "analyzing",
      });
    }
    if (path.includes("/code-analysis/jobs/job-done")) {
      jobGets += 1;
      return jsonResponse({
        job_id: "job-done",
        thread_id: "thread-1",
        operation: "analyze",
        status: "succeeded",
      });
    }
    throw new Error(`Unexpected fetch: ${path}`);
  };

  let notificationsA = 0;
  let notificationsB = 0;
  const unsubA = subscribeJob("job-running", () => {
    notificationsA += 1;
  });
  const unsubB = subscribeJob("job-running", () => {
    notificationsB += 1;
  });
  await flushMicrotasks();

  assert.equal(jobGets, 1, "two subscribers must share one active poller");
  assert.equal(getJobSnapshot("job-running").job?.status, "running");
  assert.ok(notificationsA >= 1);
  assert.ok(notificationsB >= 1);

  unsubA();
  unsubB();

  seedAnalysisJob({
    job_id: "job-done",
    thread_id: "thread-1",
    operation: "analyze",
    status: "succeeded",
    phase: "complete",
    progress: 100,
    result: {},
    report_id: null,
    error_code: null,
    error_message: null,
  });
  const unsubDone = subscribeJob("job-done", () => {});
  await flushMicrotasks();
  assert.equal(
    jobGets,
    1,
    "terminal seeded job must cause 0 refetches on mount"
  );
  assert.equal(getJobSnapshot("job-done").job?.status, "succeeded");
  unsubDone();
});

test("AnalysisJobStore stops polling on non-retryable 4xx and preserves pollError when cancel fails", async (t) => {
  resetAnalysisJobStoreForTests();
  const originalFetch = globalThis.fetch;
  let statusCalls = 0;
  let cancelCalls = 0;
  let failStatusWith = 404;
  t.after(() => {
    globalThis.fetch = originalFetch;
    resetAnalysisJobStoreForTests();
  });

  globalThis.fetch = async (url, init) => {
    const path = String(url);
    if (path.endsWith("/cancel")) {
      assert.equal(init?.method, "POST");
      cancelCalls += 1;
      return jsonResponse({ detail: "Cancel request failed" }, 500);
    }
    if (path.includes("/code-analysis/jobs/job-4xx")) {
      statusCalls += 1;
      return jsonResponse({ detail: "Job missing" }, failStatusWith);
    }
    if (path.includes("/code-analysis/jobs/job-cancel")) {
      statusCalls += 1;
      return jsonResponse({ detail: "Offline" }, 503);
    }
    throw new Error(`Unexpected fetch: ${path}`);
  };

  const unsub4xx = subscribeJob("job-4xx", () => {});
  await flushMicrotasks();
  assert.equal(statusCalls, 1);
  assert.equal(getJobSnapshot("job-4xx").error, "Job missing");
  assert.equal(getJobSnapshot("job-4xx").retrying, false);
  await new Promise((resolve) => setTimeout(resolve, 60));
  assert.equal(statusCalls, 1, "404 must not schedule another poll");
  unsub4xx();

  statusCalls = 0;
  const unsubCancel = subscribeJob("job-cancel", () => {});
  await flushMicrotasks();
  assert.equal(getJobSnapshot("job-cancel").error, "Offline");
  assert.equal(getJobSnapshot("job-cancel").retrying, true);

  await assert.rejects(
    () => cancelTrackedAnalysisJob("job-cancel"),
    (error) =>
      error instanceof AnalysisApiError &&
      error.message === "Cancel request failed"
  );
  assert.equal(cancelCalls, 1);
  assert.equal(
    getJobSnapshot("job-cancel").error,
    "Offline",
    "failed cancel() must not clobber pollError"
  );
  unsubCancel();

  failStatusWith = 403;
  await refreshAnalysisJob("job-4xx");
  assert.equal(getJobSnapshot("job-4xx").error, "Job missing");
});

test("late discovery cannot move a finished job back to running", async (t) => {
  t.after(resetAnalysisJobStoreForTests);
  const running = {
    job_id: "prepare-finished",
    thread_id: "thread-stale-list",
    operation: "prepare",
    status: "running",
  };
  let releaseList;
  const delayedList = new Promise((resolve) => {
    releaseList = resolve;
  });
  t.mock.method(globalThis, "fetch", async (url) => {
    if (String(url).includes("/jobs?")) return delayedList;
    return jsonResponse({ ...running, status: "succeeded" });
  });
  const unsubscribe = subscribeThreadJobs(running.thread_id, {
    listener: () => {},
    isLoading: false,
    getLatestMessageKey: () => "",
  });
  t.after(unsubscribe);
  await refreshAnalysisJob(running.job_id);
  releaseList(jsonResponse([running]));
  await flushMicrotasks();
  assert.equal(getJobSnapshot(running.job_id).job.status, "succeeded");
  assert.equal(
    getThreadJobsSnapshot(running.thread_id).jobs[0].status,
    "succeeded"
  );
});

test("job cancellation is shared and survives the last subscriber unmounting", async (t) => {
  t.after(resetAnalysisJobStoreForTests);
  const job = {
    job_id: "cancel-in-flight",
    operation: "prepare",
    status: "running",
  };
  let cancellationCalls = 0;
  let acknowledgeCancel;
  const cancellation = new Promise((resolve) => {
    acknowledgeCancel = resolve;
  });
  t.mock.method(globalThis, "fetch", async (url) => {
    if (String(url).endsWith("/cancel")) {
      cancellationCalls++;
      await cancellation;
      return jsonResponse({ ...job, status: "cancel_requested" });
    }
    return jsonResponse(job);
  });
  seedAnalysisJob(job);
  const unsubscribe = subscribeJob(job.job_id, () => {});
  const first = cancelTrackedAnalysisJob(job.job_id);
  const second = cancelTrackedAnalysisJob(job.job_id);
  unsubscribe();
  await refreshAnalysisJob(job.job_id);
  acknowledgeCancel();
  await Promise.all([first, second]);
  assert.equal(cancellationCalls, 1);
  assert.equal(getJobSnapshot(job.job_id).job.status, "cancel_requested");
});

test("AnalysisJobStore pauses polling while document.hidden and resumes on visibilitychange", async (t) => {
  resetAnalysisJobStoreForTests();
  const originalFetch = globalThis.fetch;
  const originalDocument = globalThis.document;
  const originalWindow = globalThis.window;
  const env = makeVisibilityEnvironment();
  let polls = 0;

  t.after(() => {
    globalThis.fetch = originalFetch;
    globalThis.document = originalDocument;
    globalThis.window = originalWindow;
    resetAnalysisJobStoreForTests();
  });

  globalThis.document = env.document;
  globalThis.window = env.window;
  globalThis.fetch = async (url) => {
    const path = String(url);
    if (path.includes("/code-analysis/jobs/job-vis")) {
      polls += 1;
      return jsonResponse({
        job_id: "job-vis",
        thread_id: "thread-1",
        operation: "analyze",
        status: "running",
        phase: "analyzing",
      });
    }
    throw new Error(`Unexpected fetch: ${path}`);
  };

  env.document.hidden = true;
  const unsub = subscribeJob("job-vis", () => {});
  await flushMicrotasks();
  assert.equal(polls, 0, "hidden document must not start polling on mount");

  env.setHidden(false);
  await flushMicrotasks();
  assert.equal(polls, 1, "becoming visible must resume polling");

  env.setHidden(true);
  await new Promise((resolve) => setTimeout(resolve, 40));
  assert.equal(polls, 1, "hiding document must keep timers paused");

  env.setHidden(false);
  await flushMicrotasks();
  assert.equal(polls, 2, "returning to foreground must poll again");
  unsub();
});

test("markWorkspaceReleased syncs across subscribers and resets when a new active job is seeded", (t) => {
  resetAnalysisJobStoreForTests();
  t.after(() => resetAnalysisJobStoreForTests());

  seedAnalysisJob({
    job_id: "prep-1",
    thread_id: "thread-rel",
    operation: "prepare",
    status: "succeeded",
    phase: "complete",
    progress: 100,
    result: { workspace_handle: "ws-1" },
    report_id: null,
    error_code: null,
    error_message: null,
  });

  let subACalls = 0;
  let subBCalls = 0;
  const unsubA = subscribeWorkspaceReleased("thread-rel", () => {
    subACalls += 1;
  });
  const unsubB = subscribeWorkspaceReleased("thread-rel", () => {
    subBCalls += 1;
  });

  assert.equal(isWorkspaceReleased("thread-rel"), false);
  markWorkspaceReleased("thread-rel");
  assert.equal(isWorkspaceReleased("thread-rel"), true);
  assert.equal(subACalls, 1);
  assert.equal(subBCalls, 1);

  seedAnalysisJob({
    job_id: "prep-2",
    thread_id: "thread-rel",
    operation: "prepare",
    status: "running",
    phase: "fetching_source",
    progress: 10,
    result: {},
    report_id: null,
    error_code: null,
    error_message: null,
  });
  assert.equal(isWorkspaceReleased("thread-rel"), false);
  assert.equal(subACalls, 2);
  assert.equal(subBCalls, 2);

  unsubA();
  unsubB();
});

test("metadataResult retries transient 503 before resolving source list", async (t) => {
  const originalFetch = globalThis.fetch;
  let statusAttempts = 0;
  t.after(() => {
    globalThis.fetch = originalFetch;
  });

  globalThis.fetch = async (url) => {
    const path = String(url);
    if (path === "/api/code-analysis/list") {
      return jsonResponse({ job_id: "meta-1" });
    }
    if (path.startsWith("/api/code-analysis/jobs/meta-1")) {
      statusAttempts += 1;
      if (statusAttempts === 1) {
        return jsonResponse({ detail: "Temporary backend outage" }, 503);
      }
      return jsonResponse({
        job_id: "meta-1",
        thread_id: "thread-meta",
        operation: "list",
        status: "succeeded",
        result: {
          page: {
            items: [{ repository: "team/app" }],
            next_cursor: null,
            completeness: "complete",
            warnings: [],
          },
        },
      });
    }
    throw new Error(`Unexpected fetch: ${path}`);
  };

  const controller = new AbortController();
  const page = await listWorkspaceSource(
    "thread-meta",
    {
      server_id: "gerrit",
      resource: "repositories",
      filters: {},
    },
    controller.signal
  );
  assert.equal(statusAttempts, 2);
  assert.deepEqual(page.items, [{ repository: "team/app" }]);
});

test("report file helper skips POST when existingFiles already contains analysis-${reportId}.md and deduplicates in-flight saves", async (t) => {
  const originalFetch = globalThis.fetch;
  let postCalls = 0;
  let releaseSave;
  t.after(() => {
    releaseSave?.();
    globalThis.fetch = originalFetch;
  });

  const existing = {
    "/_artifacts/alice/thread-1/code-analysis/analysis-rep-1.md": "# Report",
  };
  assert.equal(hasSavedAnalysisReport(existing, "rep-1"), true);
  assert.equal(hasSavedAnalysisReport(existing, "rep-2"), false);
  assert.equal(hasSavedAnalysisReport(undefined, "rep-1"), false);

  const pendingSave = new Promise((resolve) => {
    releaseSave = resolve;
  });
  globalThis.fetch = async (url, init) => {
    if (String(url).includes("/code-analysis/reports/rep-2/workspace")) {
      assert.equal(init?.method, "POST");
      postCalls += 1;
      await pendingSave;
      return jsonResponse({
        artifact_path:
          "/_artifacts/alice/thread-1/code-analysis/analysis-rep-2.md",
        thread_id: "thread-1",
      });
    }
    throw new Error(`Unexpected fetch: ${String(url)}`);
  };

  if (!hasSavedAnalysisReport(existing, "rep-1")) {
    await saveAnalysisReportDeduplicated("rep-1", "thread-1");
  }
  assert.equal(postCalls, 0, "already-saved report must skip POST");

  const first = saveAnalysisReportDeduplicated("rep-2", "thread-1");
  const second = saveAnalysisReportDeduplicated("rep-2", "thread-1");
  assert.equal(first, second, "concurrent saves share one in-flight promise");
  releaseSave();
  const [resA, resB] = await Promise.all([first, second]);
  assert.equal(postCalls, 1);
  assert.equal(resA.artifact_path, resB.artifact_path);
});

test("codeAnalysisJobId WeakMap memoization and EMPTY_JOB_GROUPS sentinel stay stable across frames", () => {
  let parseCount = 0;
  const originalParse = JSON.parse;
  JSON.parse = (...args) => {
    parseCount += 1;
    return originalParse(...args);
  };
  try {
    const toolCall = {
      name: "analyze_code_workspace",
      args: {},
      result: '{"job_id":"job-memo"}',
    };
    assert.equal(codeAnalysisJobId(toolCall), "job-memo");
    assert.equal(codeAnalysisJobId(toolCall), "job-memo");
    assert.equal(
      parseCount,
      1,
      "same ToolCall reference must parse JSON at most once"
    );

    const newRef = { ...toolCall };
    assert.equal(codeAnalysisJobId(newRef), "job-memo");
    assert.equal(parseCount, 2);
  } finally {
    JSON.parse = originalParse;
  }

  const emptyA = groupAnalysisJobs([], [], new Map());
  const emptyB = groupAnalysisJobs(
    [{ stableKey: "row-1", toolCalls: [] }],
    [],
    new Map()
  );
  assert.equal(emptyA, EMPTY_JOB_GROUPS);
  assert.equal(emptyB, EMPTY_JOB_GROUPS);
});
