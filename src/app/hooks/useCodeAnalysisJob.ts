"use client";

import { useCallback, useSyncExternalStore } from "react";
import {
  cancelTrackedAnalysisJob,
  getJobSnapshot,
  getServerJobSnapshot,
  refreshAnalysisJob,
  subscribeJob,
} from "@/lib/code-analysis/job-store";

const noopUnsubscribe = () => {};

/** Subscribe to a deduplicated, visibility-aware job poller shared across surfaces. */
export function useCodeAnalysisJob(jobId: string | null) {
  const subscribe = useCallback(
    (onStoreChange: () => void) =>
      jobId ? subscribeJob(jobId, onStoreChange) : noopUnsubscribe,
    [jobId]
  );
  const getSnapshot = useCallback(() => getJobSnapshot(jobId), [jobId]);
  const snapshot = useSyncExternalStore(
    subscribe,
    getSnapshot,
    getServerJobSnapshot
  );

  const refresh = useCallback(
    () => (jobId ? refreshAnalysisJob(jobId) : Promise.resolve()),
    [jobId]
  );
  const cancel = useCallback(
    () => (jobId ? cancelTrackedAnalysisJob(jobId) : Promise.resolve()),
    [jobId]
  );

  const job = snapshot.job?.job_id === jobId ? snapshot.job : null;
  return {
    error: snapshot.jobId === jobId ? snapshot.error : null,
    stages: snapshot.jobId === jobId ? snapshot.stages : [],
    checkedAt: snapshot.jobId === jobId ? snapshot.checkedAt : null,
    job,
    refresh,
    cancel,
  };
}
