"use client";

import { useEffect, useState } from "react";
import {
  analysisPollDelay,
  BUSY_THREAD_RETRY_STATUSES,
  isRetryableAnalysisError,
  saveAnalysisReportToWorkspace,
  shouldPoll,
  type AnalysisJobView,
} from "@/lib/code-analysis";
import { notifyConversationFilesChanged } from "@/lib/conversation-files";

const inFlightSaves = new Map<
  string,
  Promise<{ artifact_path: string; thread_id: string }>
>();

/** Check whether the thread's Files map already contains this report artifact. */
export function hasSavedAnalysisReport(
  existingFiles: Readonly<Record<string, unknown>> | undefined,
  reportId: string | null | undefined
): boolean {
  if (!existingFiles || !reportId) return false;
  const suffix = `/code-analysis/analysis-${reportId}.md`;
  return Object.keys(existingFiles).some((path) => path.endsWith(suffix));
}

/** Deduplicate concurrent workspace report-save requests for the same thread and report. */
export function saveAnalysisReportDeduplicated(
  reportId: string,
  threadId: string
): Promise<{ artifact_path: string; thread_id: string }> {
  const key = `${threadId}:${reportId}`;
  const existing = inFlightSaves.get(key);
  if (existing) return existing;
  const request = saveAnalysisReportToWorkspace(reportId, threadId).finally(
    () => {
      if (inFlightSaves.get(key) === request) {
        inFlightSaves.delete(key);
      }
    }
  );
  inFlightSaves.set(key, request);
  return request;
}

/** Deliver terminal reports after chat settles, retrying busy-thread conflicts. */
export function useAnalysisReportFile(
  job: AnalysisJobView | null,
  existingFiles?: Readonly<Record<string, unknown>>
) {
  const reportId = job?.report_id;
  const threadId = job?.thread_id;
  const ready = Boolean(job && !shouldPoll(job.status) && reportId && threadId);
  const key = ready ? `${threadId}:${reportId}` : null;
  const alreadySaved = ready && hasSavedAnalysisReport(existingFiles, reportId);
  const [state, setState] = useState<{
    key: string;
    saved: boolean;
    error: string | null;
    retrying: boolean;
  } | null>(null);

  useEffect(() => {
    if (!key || !reportId || !threadId || alreadySaved) return;
    let disposed = false;
    let failures = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let pendingRetry = false;

    const clearRetryTimer = () => {
      if (timer !== undefined) {
        clearTimeout(timer);
        timer = undefined;
      }
    };

    const scheduleRetry = (delayMs: number) => {
      clearRetryTimer();
      if (typeof document !== "undefined" && document.hidden) {
        pendingRetry = true;
        return;
      }
      pendingRetry = false;
      timer = setTimeout(() => {
        timer = undefined;
        if (disposed) return;
        if (typeof document !== "undefined" && document.hidden) {
          pendingRetry = true;
          return;
        }
        void save();
      }, delayMs);
    };

    const onVisibilityChange = () => {
      if (disposed) return;
      if (document.hidden) {
        if (timer !== undefined) {
          clearRetryTimer();
          pendingRetry = true;
        }
        return;
      }
      if (pendingRetry) {
        pendingRetry = false;
        void save();
      }
    };

    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", onVisibilityChange);
    }

    const save = async () => {
      try {
        await saveAnalysisReportDeduplicated(reportId, threadId);
        if (disposed) return;
        pendingRetry = false;
        clearRetryTimer();
        setState({ key, saved: true, error: null, retrying: false });
        notifyConversationFilesChanged(threadId);
      } catch (caught) {
        if (disposed) return;
        const retryable = isRetryableAnalysisError(caught, {
          retryStatuses: BUSY_THREAD_RETRY_STATUSES,
        });
        setState({
          key,
          saved: false,
          error: caught instanceof Error ? caught.message : "Save unavailable",
          retrying: retryable,
        });
        if (retryable) {
          scheduleRetry(analysisPollDelay(failures++));
        } else {
          pendingRetry = false;
          clearRetryTimer();
        }
      }
    };
    void save();
    return () => {
      disposed = true;
      clearRetryTimer();
      if (typeof document !== "undefined") {
        document.removeEventListener("visibilitychange", onVisibilityChange);
      }
    };
  }, [key, reportId, threadId, alreadySaved]);

  if (!key) return null;
  if (alreadySaved) {
    return { key, saved: true, error: null, retrying: false };
  }
  return state?.key === key
    ? state
    : { key, saved: false, error: null, retrying: false };
}
