"use client";

import { useEffect, useEffectEvent, useState } from "react";
import {
  analysisPollDelay,
  getRecentAnalysisJobs,
  shouldPoll,
  type AnalysisJobView,
} from "@/lib/code-analysis";

/** Discover durable jobs independently of the active agent and its tool views. */
export function useCodeAnalysisJobs(
  threadId: string | null,
  isLoading: boolean,
  refreshRevision = 0,
  latestMessageKey = ""
) {
  const currentMessageKey = useEffectEvent(() => latestMessageKey);
  const [state, setState] = useState<{
    threadId: string | null;
    jobs: AnalysisJobView[];
    error: string | null;
    anchors: Map<string, string>;
  }>({ threadId: null, jobs: [], error: null, anchors: new Map() });

  useEffect(() => {
    setState((previous) =>
      previous.threadId === threadId
        ? previous
        : { threadId, jobs: [], error: null, anchors: new Map() }
    );
    if (!threadId) return;
    let disposed = false;
    let failures = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let inFlight = false;
    let threadUnavailable = false;
    const controller = new AbortController();
    const discover = async () => {
      if (disposed || inFlight || threadUnavailable) return;
      clearTimeout(timer);
      inFlight = true;
      try {
        const jobs = await getRecentAnalysisJobs(threadId, controller.signal);
        if (disposed) return;
        if (jobs === null) {
          threadUnavailable = true;
          setState({ threadId, jobs: [], error: null, anchors: new Map() });
          return;
        }
        failures = 0;
        const fallback = currentMessageKey();
        const positions = new Map<string, string>();
        for (const { job_id } of jobs) {
          const storageKey = JSON.stringify([
            "analysis-position",
            threadId,
            job_id,
          ]);
          try {
            const saved = sessionStorage.getItem(storageKey);
            positions.set(job_id, saved ?? fallback);
            if (saved === null) sessionStorage.setItem(storageKey, fallback);
          } catch {
            // Private browsing can disable storage. Keep the position in memory.
          }
        }
        setState((previous) => ({
          threadId,
          jobs,
          error: null,
          anchors: new Map(
            jobs.map(({ job_id }) => [
              job_id,
              (previous.threadId === threadId
                ? previous.anchors.get(job_id)
                : undefined) ??
                positions.get(job_id) ??
                fallback,
            ])
          ),
        }));
        // Delegated jobs can appear after chat hands back, and completed jobs
        // can be removed elsewhere. Keep discovering at a lower idle cadence.
        timer = setTimeout(
          () => void discover(),
          isLoading || jobs.some((job) => shouldPoll(job.status))
            ? analysisPollDelay(0)
            : 15_000
        );
      } catch (caught) {
        if (disposed) return;
        setState((previous) => ({
          threadId,
          jobs: previous.threadId === threadId ? previous.jobs : [],
          anchors:
            previous.threadId === threadId ? previous.anchors : new Map(),
          error:
            caught instanceof Error ? caught.message : "Progress unavailable",
        }));
        timer = setTimeout(
          () => void discover(),
          analysisPollDelay(failures++)
        );
      } finally {
        inFlight = false;
      }
    };
    const refreshOnFocus = () => void discover();
    const refreshOnVisibility = () => {
      if (!document.hidden) void discover();
    };
    window.addEventListener("focus", refreshOnFocus);
    document.addEventListener("visibilitychange", refreshOnVisibility);
    void discover();
    return () => {
      disposed = true;
      controller.abort();
      clearTimeout(timer);
      window.removeEventListener("focus", refreshOnFocus);
      document.removeEventListener("visibilitychange", refreshOnVisibility);
    };
  }, [threadId, isLoading, refreshRevision]);

  return state.threadId === threadId
    ? state
    : { jobs: [], error: null, anchors: new Map() };
}
