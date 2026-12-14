"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { Client, Run } from "@langchain/langgraph-sdk";
import { toast } from "sonner";
import {
  listActiveThreadRuns,
  pendingMessageRuns,
} from "@/lib/message-delivery";
import {
  readStreamRunId,
  rememberStreamRunId,
} from "@/app/utils/threadRecovery";
import { isThreadUnavailable } from "@/app/hooks/useRecoverableThread";

interface Options {
  client: Client;
  scope: string;
  threadId: string | null;
  loading: boolean;
  threadLoading: boolean;
  paused?: boolean;
  blockJoin?: boolean;
  joinStream: (runId: string) => Promise<void>;
  refreshThread: (isCurrent: () => boolean) => Promise<void>;
  onThreadUnavailable?: (threadId: string) => void;
}

const EMPTY_RUNS: Run[] = [];
const RETRY_DELAY = 1000;

/** Observe durable follow-ups until the server confirms they have finished. */
export function useMessageRuns(options: Options) {
  const { client, scope, threadId, loading, threadLoading } = options;
  // Identity, rather than just the thread ID, isolates late callbacks when a
  // user navigates A → B → A or changes credentials during a request.
  const session = useMemo(
    () => ({
      client,
      scope,
      threadId,
      observed: new Set<string>(),
      joining: null as string | null,
      joinGeneration: 0,
      stopping: false,
      revision: 0,
      recoveryNotified: false,
      retryTimer: undefined as ReturnType<typeof setTimeout> | undefined,
    }),
    [client, scope, threadId]
  );
  const current = useRef(session);
  const latest = useRef(options);
  useLayoutEffect(() => {
    current.current = session;
    latest.current = options;
  }, [session, options]);
  const cancellations = useRef(new Map<string, number>());
  const [state, setState] = useState({
    session,
    runs: EMPTY_RUNS,
    stopping: false,
  });
  const [activity, setActivity] = useState({
    session,
    checked: false,
    busy: false,
    running: false,
  });
  const runs = state.session === session ? state.runs : EMPTY_RUNS;
  const stopping = state.session === session && state.stopping;

  useEffect(() => () => clearTimeout(session.retryTimer), [session]);

  useEffect(() => {
    if (!threadId) return;
    let disposed = false;
    let inflight = false;
    let idle = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    // Poll quickly while work is active, slowly when idle (other tabs can still
    // start runs), and not at all while the tab is hidden.
    const schedule = () => {
      clearTimeout(timer);
      if (disposed || current.current !== session || document.hidden) return;
      timer = setTimeout(
        refresh,
        idle && !latest.current.loading ? 10_000 : 2000
      );
    };
    async function refresh() {
      if (inflight) return;
      if (session.stopping) {
        idle = false;
        schedule();
        return;
      }
      inflight = true;
      const revision = session.revision;
      try {
        const listed = await listActiveThreadRuns(client, threadId!);
        const found = pendingMessageRuns(listed);
        if (
          disposed ||
          current.current !== session ||
          revision !== session.revision
        )
          return;
        const busy = listed.some(
          (run) => run.status === "pending" || run.status === "running"
        );
        const running = listed.some((run) => run.status === "running");
        idle = !busy && !found.length;
        setActivity((previous) =>
          previous.session === session &&
          previous.checked &&
          previous.busy === busy &&
          previous.running === running
            ? previous
            : { session, checked: true, busy, running }
        );
        const connected = readStreamRunId(threadId!);
        setState((previous) => {
          const merged = new Map(
            (previous.session === session ? previous.runs : EMPTY_RUNS).map(
              (run) => [run.run_id, run]
            )
          );
          for (const run of found) {
            // The SDK owns automatic reconnects. A failed reconnect can be
            // discovered again once its loading flag clears.
            if (
              latest.current.loading &&
              connected === run.run_id &&
              session.joining !== run.run_id
            )
              continue;
            if (!session.observed.has(run.run_id)) {
              const old = merged.get(run.run_id);
              // Only these fields affect observation, ordering and queue counts.
              // Keep identity stable when polling returns the same run again.
              if (
                !old ||
                old.status !== run.status ||
                old.created_at !== run.created_at ||
                old.metadata?.message_delivery !==
                  run.metadata?.message_delivery
              )
                merged.set(run.run_id, run);
            }
          }
          const nextRuns = [...merged.values()].sort((a, b) =>
            a.created_at.localeCompare(b.created_at)
          );
          if (
            previous.session === session &&
            previous.stopping === session.stopping &&
            previous.runs.length === nextRuns.length &&
            previous.runs.every((run, index) => run === nextRuns[index])
          )
            return previous;
          return {
            session,
            stopping: session.stopping,
            runs: nextRuns,
          };
        });
      } catch (error) {
        const unavailable = await isThreadUnavailable(client, threadId!, error);
        if (disposed || current.current !== session) return;
        if (unavailable) {
          disposed = true;
          latest.current.onThreadUnavailable?.(threadId!);
          return;
        }
        // Retain known activity until discovery succeeds again.
      } finally {
        inflight = false;
        schedule();
      }
    }
    const onVisibilityChange = () => {
      if (!document.hidden) void refresh();
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    void refresh();
    return () => {
      disposed = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [client, threadId, session, loading]);

  useEffect(() => {
    if (
      loading ||
      threadLoading ||
      options.blockJoin ||
      stopping ||
      session.joining ||
      !runs.length ||
      !threadId
    )
      return;
    // An accepted steer can supersede the review from the preceding run.
    // Running follow-ups can also contain the active review after a disconnect.
    const run = runs.find(
      (item) =>
        !options.paused ||
        item.status !== "pending" ||
        item.metadata?.message_delivery === "steer"
    );
    if (!run) return;
    session.joining = run.run_id;
    const joinGeneration = ++session.joinGeneration;
    rememberStreamRunId(threadId, run.run_id);
    void (async () => {
      try {
        // useStream resolves even when its network request fails. Check the
        // server before dropping the run or permitting automatic approvals.
        await latest.current.joinStream(run.run_id);
        if (
          current.current !== session ||
          session.stopping ||
          session.joinGeneration !== joinGeneration
        )
          return;
        const status = await client.runs.get(threadId, run.run_id);
        if (
          current.current !== session ||
          session.stopping ||
          session.joinGeneration !== joinGeneration
        )
          return;
        if (
          ["success", "error", "interrupted", "timeout"].includes(status.status)
        ) {
          const isCurrent = () =>
            current.current === session &&
            !session.stopping &&
            session.joinGeneration === joinGeneration;
          // A terminal run can outlive its failed stream connection. Load its
          // saved output before retiring the stream and any stale approvals.
          await latest.current.refreshThread(isCurrent);
          if (!isCurrent()) return;
          session.observed.add(run.run_id);
          session.joining = null;
          session.recoveryNotified = false;
          setState((previous) =>
            previous.session !== session
              ? previous
              : {
                  ...previous,
                  runs: previous.runs.filter(
                    (item) => item.run_id !== run.run_id
                  ),
                }
          );
          return;
        }
      } catch {
        // Keep pending runs controllable during a transient network failure.
      }
      if (
        current.current !== session ||
        session.stopping ||
        session.joinGeneration !== joinGeneration
      )
        return;
      if (!session.recoveryNotified) {
        session.recoveryNotified = true;
        toast.error("Reconnecting to the running message…", {
          position: "top-center",
        });
      }
      session.retryTimer = setTimeout(() => {
        if (
          current.current !== session ||
          session.stopping ||
          session.joinGeneration !== joinGeneration
        )
          return;
        session.joining = null;
        setState((previous) =>
          previous.session !== session
            ? previous
            : { ...previous, runs: [...previous.runs] }
        );
      }, RETRY_DELAY);
    })();
  }, [
    client,
    threadId,
    session,
    loading,
    threadLoading,
    options.paused,
    options.blockJoin,
    stopping,
    runs,
  ]);

  const submit = useCallback(
    async (create: () => Promise<Run>, targetScope: string) => {
      const origin = current.current;
      if (origin.stopping || origin.scope !== targetScope) return false;
      const version = cancellations.current.get(targetScope) ?? 0;
      const run = await create();
      if ((cancellations.current.get(targetScope) ?? 0) !== version) {
        await origin.client.runs.cancel(run.thread_id, run.run_id, true);
        return false;
      }
      const target = current.current;
      if (target.scope !== targetScope || target.client !== origin.client)
        return true;
      target.revision++;
      setState((previous) => ({
        session: target,
        stopping: target.stopping,
        runs: [
          ...(previous.session === target ? previous.runs : EMPTY_RUNS).filter(
            (item) => item.run_id !== run.run_id
          ),
          run,
        ],
      }));
      return true;
    },
    []
  );

  const stop = useCallback(
    async (currentRunId: string | null): Promise<boolean> => {
      const target = current.current;
      if (!target.threadId || target.stopping) return false;
      cancellations.current.set(
        target.scope,
        (cancellations.current.get(target.scope) ?? 0) + 1
      );
      target.stopping = true;
      target.joinGeneration++;
      target.revision++;
      clearTimeout(target.retryTimer);
      setState((previous) => ({
        session: target,
        stopping: true,
        runs: previous.session === target ? previous.runs : EMPTY_RUNS,
      }));
      try {
        const listed = await listActiveThreadRuns(
          target.client,
          target.threadId
        );
        const active = listed.filter(
          (run) => run.status === "pending" || run.status === "running"
        );
        // Remove successors before releasing the currently connected run.
        await Promise.all(
          active
            .filter(
              (run) => run.status === "pending" && run.run_id !== currentRunId
            )
            .map((run) =>
              target.client.runs.cancel(target.threadId!, run.run_id, true)
            )
        );
        for (const connected of active.filter(
          (run) => run.status === "running" || run.run_id === currentRunId
        )) {
          await target.client.runs.cancel(
            target.threadId,
            connected.run_id,
            true
          );
        }
        if (current.current !== target) return false;
        target.joining = null;
        setActivity({
          session: target,
          checked: true,
          busy: false,
          running: false,
        });
        setState({ session: target, runs: EMPTY_RUNS, stopping: false });
        return true;
      } catch {
        if (current.current === target) {
          // Permit joining again if a failed Stop raced with stream completion.
          target.joining = null;
          toast.error("Could not stop all messages. Try again.", {
            position: "top-center",
          });
        }
        return false;
      } finally {
        target.stopping = false;
        if (current.current === target)
          setState((previous) => ({ ...previous, stopping: false }));
      }
    },
    []
  );

  return {
    submit,
    stop,
    pendingCount: runs.length,
    // Drafts must wait for server discovery too: the active response may have
    // started in another tab or outlived its browser stream.
    serverBusy:
      activity.session !== session || !activity.checked || activity.busy,
    serverActive:
      activity.session === session && activity.checked && activity.busy,
    serverRunning:
      runs.some((run) => run.status === "running") ||
      (activity.session === session && activity.checked && activity.running),
    steering: runs.some((run) => run.metadata?.message_delivery === "steer"),
    stopping,
    queuedCount: runs.filter(
      (run) =>
        run.metadata?.message_delivery === "queue" &&
        run.run_id !== session.joining
    ).length,
  };
}
