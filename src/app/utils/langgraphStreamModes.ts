import type { Client, Run, StreamMode } from "@langchain/langgraph-sdk";
import type { ApprovalDecisions } from "./interruptResume";

type StreamModeRequest = StreamMode | StreamMode[] | undefined;
type RunStreamPayload = NonNullable<Parameters<Client["runs"]["stream"]>[2]>;

const APPROVAL_STREAM_IDLE_MS = 5000;
const TERMINAL_RUN_STATUSES = new Set<Run["status"]>([
  "success",
  "interrupted",
  "error",
  "timeout",
]);

/** Local-only guard checked when the SDK actually starts a queued stream. */
export const APPROVAL_DISPATCH_GUARD: unique symbol =
  Symbol("approval-dispatch");
export const PARTIAL_STREAM_VALUES: unique symbol = Symbol("partial-values");
export interface ApprovalDispatchGuard {
  signal: AbortSignal;
  onDispatch: () => ApprovalDecisions | void;
  onAccepted?: () => void;
}

// "tools" was a valid mode in older SDK versions; the newer typings dropped
// it from the union, but the runtime still rejects it server-side. We keep
// stripping it on the way out for backward compatibility, using a widened
// Set so the literal is acceptable here.
const UNSUPPORTED_STREAM_MODES = new Set<string>(["tools"]);

export function filterUnsupportedStreamMode<T extends StreamModeRequest>(
  streamMode: T
): T | undefined {
  if (Array.isArray(streamMode)) {
    const filtered = streamMode.filter(
      (mode) => !UNSUPPORTED_STREAM_MODES.has(mode)
    );
    return (filtered.length > 0 ? filtered : undefined) as T | undefined;
  }

  if (streamMode && UNSUPPORTED_STREAM_MODES.has(streamMode)) {
    return undefined;
  }

  return streamMode;
}

function filterPayloadStreamMode<T extends { streamMode?: StreamModeRequest }>(
  payload: T | undefined
): T | undefined {
  if (!payload || !("streamMode" in payload)) return payload;

  const streamMode = filterUnsupportedStreamMode(payload.streamMode);
  if (streamMode === payload.streamMode) return payload;

  return {
    ...payload,
    streamMode,
  };
}

function isAbortSignal(value: unknown): value is AbortSignal {
  return typeof AbortSignal !== "undefined" && value instanceof AbortSignal;
}

async function* preserveTranscript(
  stream: AsyncIterable<{ event: string; data: unknown }>
) {
  for await (const part of stream) {
    const values = part.data;
    if (
      part.event === "values" &&
      values &&
      typeof values === "object" &&
      !Array.isArray(values)
    ) {
      const { __interrupt__: interrupts, ...snapshot } = values as Record<
        string,
        unknown
      >;
      const { messages, ...patch } = snapshot;
      const hasTranscript = Array.isArray(messages) && messages.length > 0;
      const hasInterrupts = "__interrupt__" in values;
      // A reconnect can begin with an interrupt-only frame. Seed the SDK
      // from its current or persisted values before it applies interrupts.
      if (hasTranscript) {
        yield hasInterrupts ? { ...part, data: snapshot } : part;
      } else {
        yield {
          ...part,
          event: "custom",
          data: { [PARTIAL_STREAM_VALUES]: patch },
        };
      }
      if (hasInterrupts) yield { ...part, data: { __interrupt__: interrupts } };
    } else {
      yield part;
    }
  }
}

async function* streamApproval(
  runs: Client["runs"],
  threadId: string | null,
  assistantId: string,
  payload: RunStreamPayload,
  guard: ApprovalDispatchGuard
) {
  guard.signal.throwIfAborted();
  // The SDK can defer this call. Recheck permission for accompanying reads
  // at the last cancellable point before starting the HTTP request.
  const resume = guard.onDispatch();
  const request = new AbortController();
  const signal = payload.signal
    ? AbortSignal.any([payload.signal, request.signal])
    : request.signal;
  let accepted = false;
  let lastEventAt = performance.now();
  let statusTimer: ReturnType<typeof setTimeout> | undefined;
  let terminalStatus: Run["status"] | undefined;
  const acknowledge = () => {
    if (accepted) return;
    accepted = true;
    guard.onAccepted?.();
  };

  // A live connection can outlast the run. Check the accepted run after a
  // quiet period so the caller can verify the saved checkpoint.
  const scheduleStatusCheck = (
    id: string,
    runId: string,
    delay = APPROVAL_STREAM_IDLE_MS
  ) => {
    statusTimer = setTimeout(async () => {
      if (signal.aborted) return;
      const checkedAfter = lastEventAt;
      const remaining =
        APPROVAL_STREAM_IDLE_MS - (performance.now() - checkedAfter);
      if (remaining > 0) {
        scheduleStatusCheck(id, runId, remaining);
        return;
      }
      const run = await runs
        .get(id, runId, {
          signal: AbortSignal.any([
            signal,
            AbortSignal.timeout(APPROVAL_STREAM_IDLE_MS),
          ]),
        })
        .catch(() => undefined);
      if (signal.aborted) return;
      if (
        run &&
        lastEventAt === checkedAfter &&
        TERMINAL_RUN_STATUSES.has(run.status)
      ) {
        terminalStatus = run.status;
        request.abort();
      } else {
        scheduleStatusCheck(id, runId);
      }
    }, delay);
  };

  const options: RunStreamPayload = {
    ...payload,
    ...(resume && { command: { ...payload.command, resume } }),
    signal,
    // Proxies can omit Content-Location and delay the first event.
    onConnected: (info) => {
      acknowledge();
      return payload.onConnected?.(info);
    },
    onRunCreated: (run) => {
      payload.onRunCreated?.(run);
      acknowledge();
      const id = threadId ?? run.thread_id;
      if (id && statusTimer === undefined) scheduleStatusCheck(id, run.run_id);
    },
  };
  try {
    const stream =
      threadId === null
        ? runs.stream(null, assistantId, options)
        : runs.stream(threadId, assistantId, options);
    for await (const event of preserveTranscript(stream)) {
      lastEventAt = performance.now();
      if (event.event !== "error") acknowledge();
      yield event;
      if (event.event === "end") return;
    }
  } catch (error) {
    if (!terminalStatus) throw error;
  } finally {
    clearTimeout(statusTimer);
    request.abort();
  }
  if (terminalStatus === "error" || terminalStatus === "timeout")
    throw new Error(`Approval run finished with status ${terminalStatus}.`);
}

export function createStreamModeCompatibilityClient<TClient extends Client>(
  client: TClient
): TClient {
  const runs = new Proxy(client.runs as any, {
    get(target, prop, receiver) {
      if (prop === "stream") {
        return (
          threadId: string | null,
          assistantId: string,
          payload?: any
        ) => {
          const guard: ApprovalDispatchGuard | undefined =
            payload?.metadata?.[APPROVAL_DISPATCH_GUARD];
          if (!guard)
            return preserveTranscript(
              target.stream(
                threadId,
                assistantId,
                filterPayloadStreamMode(payload)
              )
            );
          const metadata = { ...payload.metadata };
          delete metadata[APPROVAL_DISPATCH_GUARD];
          return streamApproval(
            target,
            threadId,
            assistantId,
            filterPayloadStreamMode({ ...payload, metadata }),
            guard
          );
        };
      }

      if (prop === "joinStream") {
        return (threadId: unknown, runId: unknown, options?: any) =>
          preserveTranscript(
            target.joinStream(
              threadId,
              runId,
              isAbortSignal(options)
                ? options
                : filterPayloadStreamMode(options)
            )
          );
      }

      const value = Reflect.get(target, prop, receiver);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });

  return new Proxy(client as any, {
    get(target, prop, receiver) {
      if (prop === "runs") return runs;

      const value = Reflect.get(target, prop, receiver);
      return typeof value === "function" ? value.bind(target) : value;
    },
  }) as TClient;
}
