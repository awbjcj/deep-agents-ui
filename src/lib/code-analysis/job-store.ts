import {
  analysisPollDelay,
  AnalysisApiError,
  cancelAnalysisJob,
  getAnalysisJob,
  getRecentAnalysisJobs,
  retryPlasticLicenseJob,
  type AnalysisJobView,
} from "../code-analysis";
import { analysisPhase } from "../code-analysis-progress";
import { isAbortError, isRetryableAnalysisError } from "./http";
import { isActiveJobStatus, isOlderJobSnapshot } from "./status";

const LONG_POLL_WAIT_SECONDS = 10;
const POLL_FLOOR_MS = 2_000;
const FOCUS_THROTTLE_MS = 1_000;

export interface JobStage {
  readonly label: string;
  readonly observedAt: number;
}

export interface JobSnapshot {
  readonly jobId: string | null;
  readonly job: AnalysisJobView | null;
  readonly error: string | null;
  readonly retrying: boolean;
  readonly replacementId: string | null;
  readonly checkedAt: number | null;
  readonly stages: readonly JobStage[];
}

export interface ThreadJobsSnapshot {
  readonly threadId: string | null;
  readonly jobs: AnalysisJobView[];
  readonly error: string | null;
  readonly retrying: boolean;
  readonly anchors: Map<string, string>;
}

export interface ThreadSubscriberHandle {
  readonly listener: () => void;
  isLoading: boolean;
  getLatestMessageKey: () => string;
}

const EMPTY_STAGES: readonly JobStage[] = [];
const EMPTY_JOBS: AnalysisJobView[] = [];
const EMPTY_ANCHORS = new Map<string, string>();

const EMPTY_JOB_SNAPSHOT: JobSnapshot = {
  jobId: null,
  job: null,
  error: null,
  retrying: false,
  replacementId: null,
  checkedAt: null,
  stages: EMPTY_STAGES,
};

const EMPTY_THREAD_SNAPSHOT: ThreadJobsSnapshot = {
  threadId: null,
  jobs: EMPTY_JOBS,
  error: null,
  retrying: false,
  anchors: EMPTY_ANCHORS,
};

interface JobEntry {
  readonly jobId: string;
  job: AnalysisJobView | null;
  error: string | null;
  checkedAt: number | null;
  stages: readonly JobStage[];
  snapshot: JobSnapshot;
  readonly listeners: Set<() => void>;
  sequence: number;
  failures: number;
  inFlight: boolean;
  pendingRefresh: boolean;
  terminalError: boolean;
  timer: ReturnType<typeof setTimeout> | undefined;
  pollController: AbortController | null;
  cancelRequest: Promise<void> | null;
  retryRequest: Promise<AnalysisJobView> | null;
}

interface ThreadEntry {
  readonly threadId: string;
  jobs: AnalysisJobView[];
  error: string | null;
  anchors: Map<string, string>;
  readonly knownAnchors: Map<string, string>;
  snapshot: ThreadJobsSnapshot;
  readonly subscribers: Set<ThreadSubscriberHandle>;
  sequence: number;
  failures: number;
  notFoundFailures: number;
  inFlight: boolean;
  pendingRefresh: boolean;
  terminalError: boolean;
  postSettleChecks: number;
  timer: ReturnType<typeof setTimeout> | undefined;
  controller: AbortController | null;
}

const jobs = new Map<string, JobEntry>();
const threads = new Map<string, ThreadEntry>();
const releasedWorkspaces = new Map<string, Set<string>>();
const releaseListeners = new Map<string, Set<() => void>>();

let activeSubscriptionCount = 0;
let globalListenersAttached = false;
let lastResumeAt = 0;

function deepEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (
    typeof a !== "object" ||
    a === null ||
    typeof b !== "object" ||
    b === null
  ) {
    return false;
  }
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) {
      return false;
    }
    for (let i = 0; i < a.length; i += 1) {
      if (!deepEqual(a[i], b[i])) return false;
    }
    return true;
  }
  const keysA = Object.keys(a);
  const keysB = Object.keys(b);
  if (keysA.length !== keysB.length) return false;
  for (const key of keysA) {
    if (!Object.prototype.hasOwnProperty.call(b, key)) return false;
    if (!deepEqual(Reflect.get(a, key), Reflect.get(b, key))) return false;
  }
  return true;
}

function isDocumentHidden(): boolean {
  return typeof document !== "undefined" && document.hidden === true;
}

function handleWindowFocus(): void {
  if (isDocumentHidden()) return;
  const now = Date.now();
  if (now - lastResumeAt < FOCUS_THROTTLE_MS) return;
  lastResumeAt = now;
  resumeSubscribedPollers();
}

function handleVisibilityChange(): void {
  if (isDocumentHidden()) {
    pauseAllTimers();
    return;
  }
  lastResumeAt = Date.now();
  resumeSubscribedPollers();
}

function attachGlobalListeners(): void {
  if (globalListenersAttached) return;
  if (typeof window !== "undefined") {
    window.addEventListener("focus", handleWindowFocus);
  }
  if (typeof document !== "undefined") {
    document.addEventListener("visibilitychange", handleVisibilityChange);
  }
  globalListenersAttached = true;
}

function detachGlobalListeners(): void {
  if (!globalListenersAttached) return;
  if (typeof window !== "undefined") {
    window.removeEventListener("focus", handleWindowFocus);
  }
  if (typeof document !== "undefined") {
    document.removeEventListener("visibilitychange", handleVisibilityChange);
  }
  globalListenersAttached = false;
}

function onSubscriptionAdded(): void {
  activeSubscriptionCount += 1;
  if (activeSubscriptionCount === 1) {
    attachGlobalListeners();
  }
}

function onSubscriptionRemoved(): void {
  activeSubscriptionCount = Math.max(0, activeSubscriptionCount - 1);
  if (activeSubscriptionCount === 0) {
    detachGlobalListeners();
  }
}

function pauseAllTimers(): void {
  for (const entry of jobs.values()) {
    if (entry.timer !== undefined) {
      clearTimeout(entry.timer);
      entry.timer = undefined;
    }
  }
  for (const entry of threads.values()) {
    if (entry.timer !== undefined) {
      clearTimeout(entry.timer);
      entry.timer = undefined;
    }
  }
}

function resumeSubscribedPollers(): void {
  for (const entry of jobs.values()) {
    if (entry.listeners.size === 0 || entry.terminalError) continue;
    if (entry.job !== null && !isActiveJobStatus(entry.job.status)) continue;
    if (entry.inFlight) {
      entry.pendingRefresh = true;
    } else {
      void fetchJob(entry, { useLongPoll: false, forceAbort: false });
    }
  }
  for (const entry of threads.values()) {
    if (entry.subscribers.size === 0 || entry.terminalError) continue;
    entry.notFoundFailures = 0;
    if (entry.inFlight) {
      entry.pendingRefresh = true;
    } else {
      void discoverThread(entry);
    }
  }
}

function notifyJobListeners(entry: JobEntry): void {
  for (const listener of entry.listeners) {
    listener();
  }
}

function notifyThreadSubscribers(entry: ThreadEntry): void {
  for (const subscriber of entry.subscribers) {
    subscriber.listener();
  }
}

function notifyReleaseListeners(threadId: string): void {
  const listeners = releaseListeners.get(threadId);
  if (!listeners) return;
  for (const listener of listeners) {
    listener();
  }
}

function maybeResetWorkspaceReleasedForJob(job: AnalysisJobView): void {
  if (
    !job.thread_id ||
    (job.operation !== "prepare" && job.operation !== "analyze")
  ) {
    return;
  }
  const knownAtRelease = releasedWorkspaces.get(job.thread_id);
  if (!knownAtRelease) return;
  if (!knownAtRelease.has(job.job_id) || isActiveJobStatus(job.status)) {
    releasedWorkspaces.delete(job.thread_id);
    notifyReleaseListeners(job.thread_id);
  }
}

function ensureJobEntry(jobId: string): JobEntry {
  const existing = jobs.get(jobId);
  if (existing) return existing;
  const entry: JobEntry = {
    jobId,
    job: null,
    error: null,
    checkedAt: null,
    stages: EMPTY_STAGES,
    snapshot: { ...EMPTY_JOB_SNAPSHOT, jobId },
    listeners: new Set(),
    sequence: 0,
    failures: 0,
    inFlight: false,
    pendingRefresh: false,
    terminalError: false,
    timer: undefined,
    pollController: null,
    cancelRequest: null,
    retryRequest: null,
  };
  jobs.set(jobId, entry);
  return entry;
}

function ensureThreadEntry(threadId: string): ThreadEntry {
  const existing = threads.get(threadId);
  if (existing) return existing;
  const entry: ThreadEntry = {
    threadId,
    jobs: EMPTY_JOBS,
    error: null,
    anchors: EMPTY_ANCHORS,
    knownAnchors: new Map(),
    snapshot: { ...EMPTY_THREAD_SNAPSHOT, threadId },
    subscribers: new Set(),
    sequence: 0,
    failures: 0,
    notFoundFailures: 0,
    inFlight: false,
    pendingRefresh: false,
    terminalError: false,
    postSettleChecks: 0,
    timer: undefined,
    controller: null,
  };
  threads.set(threadId, entry);
  return entry;
}

function commitJobSnapshot(
  entry: JobEntry,
  nextJob: AnalysisJobView | null,
  nextError: string | null,
  now: number
): boolean {
  if (entry.job && nextJob && isOlderJobSnapshot(entry.job, nextJob))
    nextJob = entry.job;
  const jobChanged = !deepEqual(entry.job, nextJob);
  const resolvedJob = jobChanged ? nextJob : entry.job;
  let nextStages = entry.stages;
  if (resolvedJob) {
    const [label] = analysisPhase(resolvedJob);
    if (entry.stages.at(-1)?.label !== label) {
      nextStages = [...entry.stages.slice(-4), { label, observedAt: now }];
    }
  }
  const stagesChanged = nextStages !== entry.stages;
  const errorChanged = entry.error !== nextError;
  const retrying = Boolean(
    nextError &&
    !entry.terminalError &&
    (resolvedJob === null || isActiveJobStatus(resolvedJob.status))
  );
  const firstObservation = entry.checkedAt === null && resolvedJob !== null;

  if (
    !jobChanged &&
    !stagesChanged &&
    !errorChanged &&
    !firstObservation &&
    retrying === entry.snapshot.retrying
  ) {
    return false;
  }

  entry.job = resolvedJob;
  entry.error = nextError;
  entry.stages = nextStages;
  if (
    resolvedJob !== null &&
    (jobChanged || firstObservation || errorChanged)
  ) {
    entry.checkedAt = now;
  }
  entry.snapshot = {
    jobId: entry.jobId,
    job: entry.job,
    error: entry.error,
    retrying,
    replacementId: entry.snapshot.replacementId,
    checkedAt: entry.checkedAt,
    stages: entry.stages,
  };
  notifyJobListeners(entry);
  return true;
}

function anySubscriberLoading(entry: ThreadEntry): boolean {
  for (const subscriber of entry.subscribers) {
    if (subscriber.isLoading) return true;
  }
  return false;
}

function threadHasActiveDemand(entry: ThreadEntry): boolean {
  return (
    anySubscriberLoading(entry) ||
    entry.jobs.some((job) => isActiveJobStatus(job.status))
  );
}

function commitThreadSnapshot(
  entry: ThreadEntry,
  nextJobs: AnalysisJobView[],
  nextError: string | null,
  nextAnchors: Map<string, string>
): boolean {
  const jobsSame =
    nextJobs === entry.jobs ||
    (nextJobs.length === entry.jobs.length &&
      nextJobs.every((job, index) => job === entry.jobs[index]));
  const resolvedJobs = jobsSame ? entry.jobs : nextJobs;
  const errorSame = entry.error === nextError;
  const anchorsSame = nextAnchors === entry.anchors;
  const retrying = Boolean(nextError && !entry.terminalError);

  if (
    jobsSame &&
    errorSame &&
    anchorsSame &&
    retrying === entry.snapshot.retrying
  ) {
    return false;
  }

  entry.jobs = resolvedJobs;
  entry.error = nextError;
  entry.anchors = nextAnchors;
  entry.snapshot = {
    threadId: entry.threadId,
    jobs: entry.jobs,
    error: entry.error,
    retrying,
    anchors: entry.anchors,
  };
  notifyThreadSubscribers(entry);
  return true;
}

function seedJobInternal(job: AnalysisJobView, now: number): AnalysisJobView {
  const entry = ensureJobEntry(job.job_id);
  if (entry.job && isOlderJobSnapshot(entry.job, job)) return entry.job;
  maybeResetWorkspaceReleasedForJob(job);
  const resumePolling = entry.terminalError && !entry.inFlight;
  entry.failures = 0;
  entry.terminalError = false;
  commitJobSnapshot(entry, job, null, now);
  if (!isActiveJobStatus(job.status)) {
    clearTimeout(entry.timer);
    entry.timer = undefined;
    entry.pendingRefresh = false;
  } else if (resumePolling) {
    scheduleJobPoll(entry, POLL_FLOOR_MS);
  }
  return entry.job ?? job;
}

function syncJobIntoThread(job: AnalysisJobView): void {
  maybeResetWorkspaceReleasedForJob(job);
  if (!job.thread_id) return;
  const threadEntry = threads.get(job.thread_id);
  if (!threadEntry) return;
  const index = threadEntry.jobs.findIndex(
    (item) => item.job_id === job.job_id
  );
  if (index === -1) return;
  if (deepEqual(threadEntry.jobs[index], job)) return;
  const hadActiveDemand = threadHasActiveDemand(threadEntry);
  const nextJobs = threadEntry.jobs.slice();
  nextJobs[index] = job;
  commitThreadSnapshot(
    threadEntry,
    nextJobs,
    threadEntry.error,
    threadEntry.anchors
  );
  if (hadActiveDemand && !threadHasActiveDemand(threadEntry)) {
    // Confirm the final thread job list once after a job settles so removed
    // jobs still disappear without leaving idle polling running forever.
    scheduleThreadPoll(threadEntry, 1_000);
  }
}

function scheduleJobPoll(entry: JobEntry, delayMs: number): void {
  clearTimeout(entry.timer);
  entry.timer = undefined;
  if (entry.listeners.size === 0 || entry.terminalError || isDocumentHidden()) {
    return;
  }
  if (entry.job !== null && !isActiveJobStatus(entry.job.status)) {
    return;
  }
  entry.timer = setTimeout(
    () => {
      entry.timer = undefined;
      void fetchJob(entry, {
        useLongPoll: entry.job !== null && isActiveJobStatus(entry.job.status),
        forceAbort: false,
      });
    },
    Math.max(0, delayMs)
  );
}

async function fetchJob(
  entry: JobEntry,
  options: { useLongPoll: boolean; forceAbort: boolean }
): Promise<void> {
  if (entry.cancelRequest || (entry.inFlight && !options.forceAbort)) return;
  clearTimeout(entry.timer);
  entry.timer = undefined;
  if (options.forceAbort) {
    entry.pollController?.abort();
  }
  const seq = ++entry.sequence;
  const controller = new AbortController();
  entry.pollController = controller;
  entry.inFlight = true;
  const attemptStarted = Date.now();
  let runPendingRefresh = false;

  try {
    const next = await getAnalysisJob(
      entry.jobId,
      controller.signal,
      options.useLongPoll ? { waitSeconds: LONG_POLL_WAIT_SECONDS } : undefined
    );
    if (seq !== entry.sequence || controller.signal.aborted) return;
    const now = Date.now();
    entry.failures = 0;
    entry.terminalError = false;
    commitJobSnapshot(entry, next, null, now);
    syncJobIntoThread(entry.job ?? next);
    if (!isActiveJobStatus((entry.job ?? next).status)) {
      entry.pendingRefresh = false;
      return;
    }
    if (entry.listeners.size > 0 && !isDocumentHidden()) {
      if (entry.pendingRefresh) {
        entry.pendingRefresh = false;
        runPendingRefresh = true;
      } else {
        const elapsed = now - attemptStarted;
        scheduleJobPoll(entry, Math.max(0, POLL_FLOOR_MS - elapsed));
      }
    }
  } catch (caught) {
    if (
      seq !== entry.sequence ||
      controller.signal.aborted ||
      isAbortError(caught)
    ) {
      return;
    }
    const message =
      caught instanceof Error
        ? caught.message
        : "Could not load analysis status";
    const retryable = isRetryableAnalysisError(caught);
    if (!retryable) {
      entry.terminalError = true;
      entry.pendingRefresh = false;
    }
    commitJobSnapshot(entry, entry.job, message, Date.now());
    if (retryable && entry.listeners.size > 0 && !isDocumentHidden()) {
      if (entry.pendingRefresh) {
        entry.pendingRefresh = false;
        runPendingRefresh = true;
      } else {
        scheduleJobPoll(entry, analysisPollDelay(entry.failures++));
      }
    }
  } finally {
    if (entry.pollController === controller) {
      entry.pollController = null;
      entry.inFlight = false;
    }
    if (
      runPendingRefresh &&
      entry.listeners.size > 0 &&
      !entry.terminalError &&
      !isDocumentHidden() &&
      (entry.job === null || isActiveJobStatus(entry.job.status))
    ) {
      void fetchJob(entry, { useLongPoll: false, forceAbort: false });
    }
  }
}

function resolveThreadAnchors(
  entry: ThreadEntry,
  nextJobs: readonly AnalysisJobView[]
): Map<string, string> {
  if (nextJobs.length === 0) {
    return entry.anchors.size === 0 ? entry.anchors : EMPTY_ANCHORS;
  }
  let fallback: string | undefined;
  const readFallback = () => {
    if (fallback !== undefined) return fallback;
    for (const subscriber of entry.subscribers) {
      fallback = subscriber.getLatestMessageKey();
      return fallback;
    }
    fallback = "";
    return fallback;
  };
  for (const { job_id } of nextJobs) {
    if (entry.knownAnchors.has(job_id)) continue;
    const defaultAnchor = readFallback();
    let anchor = defaultAnchor;
    if (typeof sessionStorage !== "undefined") {
      const storageKey = JSON.stringify([
        "analysis-position",
        entry.threadId,
        job_id,
      ]);
      try {
        const saved = sessionStorage.getItem(storageKey);
        if (saved !== null) {
          anchor = saved;
        } else {
          sessionStorage.setItem(storageKey, defaultAnchor);
        }
      } catch {
        // Private browsing can disable storage. Keep the position in memory.
      }
    }
    entry.knownAnchors.set(job_id, anchor);
  }
  const anchorsUnchanged =
    entry.anchors.size === nextJobs.length &&
    nextJobs.every(
      ({ job_id }) =>
        entry.anchors.get(job_id) === entry.knownAnchors.get(job_id)
    );
  if (anchorsUnchanged) return entry.anchors;
  return new Map(
    nextJobs.map(({ job_id }) => [
      job_id,
      entry.knownAnchors.get(job_id) ?? readFallback(),
    ])
  );
}

function scheduleThreadPoll(entry: ThreadEntry, delayMs: number): void {
  clearTimeout(entry.timer);
  entry.timer = undefined;
  if (
    entry.subscribers.size === 0 ||
    entry.terminalError ||
    isDocumentHidden()
  ) {
    return;
  }
  entry.timer = setTimeout(
    () => {
      entry.timer = undefined;
      void discoverThread(entry);
    },
    Math.max(0, delayMs)
  );
}

async function discoverThread(entry: ThreadEntry): Promise<void> {
  if (entry.subscribers.size === 0) return;
  if (entry.inFlight) {
    entry.pendingRefresh = true;
    return;
  }
  clearTimeout(entry.timer);
  entry.timer = undefined;
  const seq = ++entry.sequence;
  const controller = new AbortController();
  entry.controller = controller;
  entry.inFlight = true;
  let runPendingRefresh = false;

  try {
    const fetched = await getRecentAnalysisJobs(
      entry.threadId,
      controller.signal
    );
    if (seq !== entry.sequence || controller.signal.aborted) return;
    const now = Date.now();
    if (fetched === null) {
      // A brand-new thread can return 404 briefly while streaming. Back off
      // while active; once settled, stop discovery so missing threads stay quiet.
      entry.failures = 0;
      commitThreadSnapshot(entry, EMPTY_JOBS, null, EMPTY_ANCHORS);
      if (anySubscriberLoading(entry)) {
        entry.terminalError = false;
        if (entry.pendingRefresh) {
          entry.pendingRefresh = false;
          runPendingRefresh = true;
        } else if (entry.subscribers.size > 0 && !isDocumentHidden()) {
          scheduleThreadPoll(
            entry,
            analysisPollDelay(entry.notFoundFailures++)
          );
        }
      } else {
        entry.terminalError = true;
        entry.pendingRefresh = false;
        entry.postSettleChecks = 0;
        entry.notFoundFailures += 1;
      }
      return;
    }
    entry.failures = 0;
    entry.notFoundFailures = 0;
    entry.terminalError = false;
    const dedupedJobs = fetched.map((job) => seedJobInternal(job, now));
    const nextAnchors = resolveThreadAnchors(entry, dedupedJobs);
    commitThreadSnapshot(entry, dedupedJobs, null, nextAnchors);
    if (entry.pendingRefresh) {
      entry.pendingRefresh = false;
      runPendingRefresh = true;
    } else if (threadHasActiveDemand(entry)) {
      entry.postSettleChecks = 0;
      if (!isDocumentHidden()) {
        scheduleThreadPoll(entry, POLL_FLOOR_MS);
      }
    } else if (entry.postSettleChecks > 0 && !isDocumentHidden()) {
      entry.postSettleChecks -= 1;
      scheduleThreadPoll(entry, 3_000);
    }
  } catch (caught) {
    if (
      seq !== entry.sequence ||
      controller.signal.aborted ||
      isAbortError(caught)
    ) {
      return;
    }
    const message =
      caught instanceof Error ? caught.message : "Progress unavailable";
    const retryable = isRetryableAnalysisError(caught);
    if (!retryable) {
      entry.terminalError = true;
      entry.pendingRefresh = false;
    }
    commitThreadSnapshot(entry, entry.jobs, message, entry.anchors);
    if (retryable && entry.subscribers.size > 0 && !isDocumentHidden()) {
      if (entry.pendingRefresh) {
        entry.pendingRefresh = false;
        runPendingRefresh = true;
      } else {
        scheduleThreadPoll(entry, analysisPollDelay(entry.failures++));
      }
    }
  } finally {
    if (entry.controller === controller) {
      entry.controller = null;
      entry.inFlight = false;
    }
    if (
      runPendingRefresh &&
      entry.subscribers.size > 0 &&
      !entry.terminalError &&
      !isDocumentHidden()
    ) {
      void discoverThread(entry);
    }
  }
}

/** Seed a newly created or fetched job snapshot into the shared store. */
export function seedAnalysisJob(job: AnalysisJobView): AnalysisJobView {
  return seedJobInternal(job, Date.now());
}

/** Share the replacement with every surface that was tracking the failed job. */
export function retryLicenseBlockedAnalysis(
  jobId: string
): Promise<AnalysisJobView> {
  const entry = ensureJobEntry(jobId);
  const previousId = entry.snapshot.replacementId;
  const previous = previousId && jobs.get(previousId)?.job;
  if (previous) return Promise.resolve(previous);
  if (entry.retryRequest) return entry.retryRequest;

  entry.retryRequest = retryPlasticLicenseJob(jobId)
    .then((replacement) => {
      const source = entry.job;
      if (
        replacement.job_id === jobId ||
        (source?.thread_id &&
          (replacement.thread_id !== source.thread_id ||
            replacement.operation !== source.operation))
      ) {
        throw new AnalysisApiError(
          "Received an unexpected analysis retry job.",
          {
            retryable: false,
          }
        );
      }
      seedAnalysisJob(replacement);
      entry.snapshot = { ...entry.snapshot, replacementId: replacement.job_id };
      notifyJobListeners(entry);
      const thread =
        replacement.thread_id && threads.get(replacement.thread_id);
      if (thread) void discoverThread(thread);
      return replacement;
    })
    .finally(() => {
      entry.retryRequest = null;
    });
  return entry.retryRequest;
}

/** Subscribe to a single job's shared polling lifecycle. */
export function subscribeJob(jobId: string, listener: () => void): () => void {
  const entry = ensureJobEntry(jobId);
  const wasEmpty = entry.listeners.size === 0;
  entry.listeners.add(listener);
  onSubscriptionAdded();

  if (wasEmpty) {
    if (entry.job === null) {
      entry.terminalError = false;
      entry.failures = 0;
      if (!isDocumentHidden()) {
        void fetchJob(entry, { useLongPoll: false, forceAbort: false });
      }
    } else if (isActiveJobStatus(entry.job.status)) {
      entry.terminalError = false;
      if (!entry.inFlight && !isDocumentHidden()) {
        void fetchJob(entry, { useLongPoll: true, forceAbort: false });
      }
    }
  }

  return () => {
    entry.listeners.delete(listener);
    onSubscriptionRemoved();
    if (entry.listeners.size === 0) {
      clearTimeout(entry.timer);
      entry.timer = undefined;
      entry.pollController?.abort();
      entry.pollController = null;
      entry.inFlight = false;
      entry.pendingRefresh = false;
      entry.sequence += 1;
    }
  };
}

export function getJobSnapshot(jobId: string | null): JobSnapshot {
  if (!jobId) return EMPTY_JOB_SNAPSHOT;
  return ensureJobEntry(jobId).snapshot;
}

export function getServerJobSnapshot(): JobSnapshot {
  return EMPTY_JOB_SNAPSHOT;
}

/** Trigger an immediate job refresh, surfacing offline errors on pollError. */
export function refreshAnalysisJob(jobId: string): Promise<void> {
  const entry = ensureJobEntry(jobId);
  if (entry.cancelRequest) return Promise.resolve();
  entry.terminalError = false;
  entry.pendingRefresh = false;
  return fetchJob(entry, { useLongPoll: false, forceAbort: true });
}

/** Request job cancellation without clobbering pollError if the cancel request fails. */
export function cancelTrackedAnalysisJob(jobId: string): Promise<void> {
  const entry = ensureJobEntry(jobId);
  if (entry.cancelRequest) return entry.cancelRequest;
  clearTimeout(entry.timer);
  entry.timer = undefined;
  entry.pollController?.abort();
  entry.pollController = null;
  entry.inFlight = false;
  entry.pendingRefresh = false;
  entry.sequence += 1;

  entry.cancelRequest = cancelAnalysisJob(jobId)
    .then((next) => {
      entry.failures = 0;
      entry.terminalError = false;
      commitJobSnapshot(entry, next, null, Date.now());
      syncJobIntoThread(entry.job ?? next);
    })
    .finally(() => {
      entry.cancelRequest = null;
      scheduleJobPoll(entry, POLL_FLOOR_MS);
    });
  return entry.cancelRequest;
}

/** Subscribe to a thread's recent code-analysis jobs. */
export function subscribeThreadJobs(
  threadId: string,
  subscriber: ThreadSubscriberHandle
): () => void {
  const entry = ensureThreadEntry(threadId);
  const wasEmpty = entry.subscribers.size === 0;
  entry.subscribers.add(subscriber);
  onSubscriptionAdded();

  if (wasEmpty) {
    entry.terminalError = false;
    entry.notFoundFailures = 0;
    if (!isDocumentHidden()) {
      void discoverThread(entry);
    }
  } else if (
    !entry.inFlight &&
    entry.timer === undefined &&
    threadHasActiveDemand(entry) &&
    !entry.terminalError &&
    !isDocumentHidden()
  ) {
    scheduleThreadPoll(entry, POLL_FLOOR_MS);
  }

  return () => {
    entry.subscribers.delete(subscriber);
    onSubscriptionRemoved();
    if (entry.subscribers.size === 0) {
      clearTimeout(entry.timer);
      entry.timer = undefined;
      entry.controller?.abort();
      entry.controller = null;
      entry.inFlight = false;
      entry.pendingRefresh = false;
      entry.postSettleChecks = 0;
      entry.sequence += 1;
    } else if (!threadHasActiveDemand(entry) && entry.timer !== undefined) {
      clearTimeout(entry.timer);
      entry.timer = undefined;
    }
  };
}

export function updateThreadSubscriber(
  threadId: string,
  subscriber: ThreadSubscriberHandle,
  options: { isLoading: boolean; triggerRefresh: boolean }
): void {
  const entry = threads.get(threadId);
  if (!entry || !entry.subscribers.has(subscriber)) return;
  const loadingChanged = subscriber.isLoading !== options.isLoading;
  subscriber.isLoading = options.isLoading;
  if (loadingChanged && !options.isLoading && !anySubscriberLoading(entry)) {
    entry.postSettleChecks = 2;
  } else if (options.isLoading) {
    entry.postSettleChecks = 0;
  }
  if (options.triggerRefresh || loadingChanged) {
    entry.terminalError = false;
    entry.notFoundFailures = 0;
    if (!isDocumentHidden()) {
      if (entry.inFlight) {
        entry.pendingRefresh = true;
      } else {
        void discoverThread(entry);
      }
    }
  } else if (!threadHasActiveDemand(entry) && entry.timer !== undefined) {
    clearTimeout(entry.timer);
    entry.timer = undefined;
  }
}

export function getThreadJobsSnapshot(
  threadId: string | null
): ThreadJobsSnapshot {
  if (!threadId) return EMPTY_THREAD_SNAPSHOT;
  return ensureThreadEntry(threadId).snapshot;
}

export function getServerThreadJobsSnapshot(): ThreadJobsSnapshot {
  return EMPTY_THREAD_SNAPSHOT;
}

/** Mark a thread's managed workspace released so every surface syncs immediately. */
export function markWorkspaceReleased(threadId: string): void {
  const knownJobIds = new Set<string>();
  const threadEntry = threads.get(threadId);
  if (threadEntry) {
    for (const job of threadEntry.jobs) {
      if (job.operation === "prepare" || job.operation === "analyze") {
        knownJobIds.add(job.job_id);
      }
    }
  }
  for (const entry of jobs.values()) {
    const job = entry.job;
    if (
      job &&
      job.thread_id === threadId &&
      (job.operation === "prepare" || job.operation === "analyze")
    ) {
      knownJobIds.add(job.job_id);
    }
  }
  const wasReleased = releasedWorkspaces.has(threadId);
  releasedWorkspaces.set(threadId, knownJobIds);
  if (!wasReleased) {
    notifyReleaseListeners(threadId);
  }
}

export function isWorkspaceReleased(
  threadId: string | null | undefined
): boolean {
  return Boolean(threadId && releasedWorkspaces.has(threadId));
}

export function subscribeWorkspaceReleased(
  threadId: string,
  listener: () => void
): () => void {
  let listeners = releaseListeners.get(threadId);
  if (!listeners) {
    listeners = new Set();
    releaseListeners.set(threadId, listeners);
  }
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      releaseListeners.delete(threadId);
    }
  };
}

/** Reset all module-scoped store state, timers, and listeners between tests. */
export function resetAnalysisJobStoreForTests(): void {
  for (const entry of jobs.values()) {
    clearTimeout(entry.timer);
    entry.pollController?.abort();
  }
  for (const entry of threads.values()) {
    clearTimeout(entry.timer);
    entry.controller?.abort();
  }
  jobs.clear();
  threads.clear();
  releasedWorkspaces.clear();
  releaseListeners.clear();
  activeSubscriptionCount = 0;
  lastResumeAt = 0;
  detachGlobalListeners();
}
