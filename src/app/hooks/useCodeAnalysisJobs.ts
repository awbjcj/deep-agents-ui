"use client";

import { useCallback, useEffect, useRef, useSyncExternalStore } from "react";
import {
  getServerThreadJobsSnapshot,
  getThreadJobsSnapshot,
  subscribeThreadJobs,
  updateThreadSubscriber,
  type ThreadSubscriberHandle,
} from "@/lib/code-analysis/job-store";

const noopUnsubscribe = () => {};

/** Discover durable jobs independently of the active agent and its tool views. */
export function useCodeAnalysisJobs(
  threadId: string | null,
  isLoading: boolean,
  refreshRevision = 0,
  latestMessageKey = ""
) {
  const isLoadingRef = useRef(isLoading);
  isLoadingRef.current = isLoading;
  const latestMessageKeyRef = useRef(latestMessageKey);
  latestMessageKeyRef.current = latestMessageKey;
  const handleRef = useRef<ThreadSubscriberHandle | null>(null);
  const lastSyncRef = useRef<{
    threadId: string | null;
    isLoading: boolean;
    refreshRevision: number;
  }>({ threadId, isLoading, refreshRevision });

  const subscribe = useCallback(
    (onStoreChange: () => void) => {
      if (!threadId) {
        handleRef.current = null;
        return noopUnsubscribe;
      }
      const handle: ThreadSubscriberHandle = {
        listener: onStoreChange,
        isLoading: isLoadingRef.current,
        getLatestMessageKey: () => latestMessageKeyRef.current,
      };
      handleRef.current = handle;
      const unsubscribe = subscribeThreadJobs(threadId, handle);
      return () => {
        if (handleRef.current === handle) {
          handleRef.current = null;
        }
        unsubscribe();
      };
    },
    [threadId]
  );

  const getSnapshot = useCallback(
    () => getThreadJobsSnapshot(threadId),
    [threadId]
  );

  const snapshot = useSyncExternalStore(
    subscribe,
    getSnapshot,
    getServerThreadJobsSnapshot
  );

  useEffect(() => {
    const previous = lastSyncRef.current;
    lastSyncRef.current = { threadId, isLoading, refreshRevision };
    if (!threadId || !handleRef.current) return;
    // Thread switches already triggered an immediate discovery in subscribe().
    if (previous.threadId !== threadId) return;
    if (
      previous.isLoading !== isLoading ||
      previous.refreshRevision !== refreshRevision
    ) {
      updateThreadSubscriber(threadId, handleRef.current, {
        isLoading,
        triggerRefresh: previous.refreshRevision !== refreshRevision,
      });
    }
  }, [threadId, isLoading, refreshRevision]);

  return {
    jobs: snapshot.jobs,
    error: snapshot.error,
    retrying: snapshot.retrying,
    anchors: snapshot.anchors,
  };
}
