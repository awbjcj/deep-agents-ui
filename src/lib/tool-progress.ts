import type { ToolCall } from "@/app/types/types";

const phases = {
  waiting: "approval",
  running: "running",
  failed: "error",
  completed: "completed",
  cancelled: "cancelled",
} as const satisfies Record<string, ToolCall["status"]>;

type Phase = keyof typeof phases;
interface Attempt {
  id: string;
  phase: Phase;
  retired: readonly string[];
}
export interface ToolProgress {
  readonly runId: string | null;
  readonly attempts: ReadonlyMap<string, Attempt>;
}
export const EMPTY_PROGRESS: ToolProgress = {
  runId: null,
  attempts: new Map(),
};

export function beginRun(previous: ToolProgress, runId: string): ToolProgress {
  return previous.runId === runId ? previous : { runId, attempts: new Map() };
}

const key = (namespace: string, id: string, name: string) =>
  JSON.stringify([namespace, id, name]);
const identifier = (id: unknown): id is string =>
  typeof id === "string" && /^[\w.:/~+=|@-]{1,256}$/.test(id);

/** Only store phase and identity. Results and arguments belong to the checkpoint. */
export function ingestProgress(
  previous: ToolProgress,
  value: unknown,
  namespace?: readonly string[]
): ToolProgress {
  if (!value || typeof value !== "object") return previous;
  const event = value as Record<string, unknown>;
  if (
    event.kind !== "tool_progress" ||
    !identifier(event.tool_call_id) ||
    !identifier(event.name) ||
    !identifier(event.attempt_id) ||
    typeof event.phase !== "string" ||
    !Object.hasOwn(phases, event.phase) ||
    typeof event.namespace !== "string" ||
    event.namespace.length > 1024 ||
    (event.run_id !== undefined &&
      (!identifier(event.run_id) ||
        (previous.runId && previous.runId !== event.run_id)))
  )
    return previous;
  const parent = namespace?.join("|");
  if (parent && event.namespace && parent !== event.namespace) return previous;
  const graph = parent || event.namespace;
  const index = key(graph, event.tool_call_id, event.name);
  const before = previous.attempts.get(index);
  const phase = event.phase as Phase;
  const id = event.attempt_id;
  if (
    before &&
    (before.retired.includes(id) ||
      (before.id === id &&
        (before.phase === phase ||
          before.phase === "completed" ||
          before.phase === "cancelled" ||
          before.phase === "failed" ||
          phase === "waiting")))
  )
    return previous;
  const attempts = new Map(previous.attempts);
  const retired =
    before && before.id !== id
      ? [...before.retired.slice(-15), before.id]
      : (before?.retired ?? []);
  attempts.set(index, { id, phase, retired });
  if (attempts.size > 512) {
    const oldest = attempts.keys().next().value;
    if (oldest !== undefined) attempts.delete(oldest);
  }
  return {
    runId:
      previous.runId ??
      (typeof event.run_id === "string" ? event.run_id : null),
    attempts,
  };
}

export function observedStatus(
  progress: ToolProgress,
  namespace: string,
  id: string,
  name: string
): ToolCall["status"] | undefined {
  const attempt = progress.attempts.size
    ? progress.attempts.get(key(namespace, id, name))
    : undefined;
  return attempt && phases[attempt.phase];
}

export function isActiveToolStatus(
  status: ToolCall["status"] | "active"
): boolean {
  return (
    status === "pending" ||
    status === "running" ||
    status === "approval" ||
    status === "waiting" ||
    status === "active"
  );
}

export function hasToolResultStatus(status: ToolCall["status"]): boolean {
  return status === "completed" || status === "error" || status === "cancelled";
}

export function resolvePendingToolStatus(params: {
  progress: ToolProgress;
  namespace: string;
  id: string;
  name: string;
  isWaiting: boolean;
  isRunning: boolean;
  isPriorTurn: boolean;
}): ToolCall["status"] {
  const { progress, namespace, id, name, isWaiting, isRunning, isPriorTurn } =
    params;
  if (isPriorTurn || (!isWaiting && !isRunning)) return "interrupted";
  const phase = observedStatus(progress, namespace, id, name);
  if (!isRunning && isWaiting && phase === "running") return "waiting";
  return phase ?? (isWaiting ? "waiting" : "pending");
}

export function toolGroupSummary(calls: readonly ToolCall[]): string {
  let running = 0;
  let approval = 0;
  let waiting = 0;
  let preparing = 0;
  let stopped = 0;
  let failed = 0;
  for (const call of calls) {
    switch (call.status) {
      case "running":
        running++;
        break;
      case "approval":
        approval++;
        break;
      case "waiting":
        waiting++;
        break;
      case "pending":
        preparing++;
        break;
      case "cancelled":
      case "interrupted":
        stopped++;
        break;
      case "error":
        failed++;
        break;
    }
  }
  if (running) return `Running ${running} of ${calls.length} tools`;
  if (approval) return "Waiting for approval";
  if (waiting) return "Waiting for results";
  if (preparing)
    return preparing === 1 ? "Preparing tool" : `Preparing ${preparing} tools`;
  if (stopped) return `${calls.length} tool calls · ${stopped} stopped`;
  return failed
    ? `Used ${calls.length} tools · ${failed} failed`
    : `Used ${calls.length} tools`;
}

/** The SDK can report a name before tool_calls contains a parsed call. */
export function preparingCalls(
  message: object
): { id: string; name: string }[] {
  if (
    !("tool_call_chunks" in message) ||
    !Array.isArray(message.tool_call_chunks)
  )
    return [];
  const parts = new Map<number, { id?: string; name?: string }>();
  for (const item of message.tool_call_chunks as unknown[]) {
    if (!item || typeof item !== "object") continue;
    const chunk = item as Record<string, unknown>;
    if (
      typeof chunk.index !== "number" ||
      !Number.isSafeInteger(chunk.index) ||
      chunk.index < 0
    )
      continue;
    const part = parts.get(chunk.index) ?? {};
    if (identifier(chunk.id)) part.id = chunk.id;
    if (identifier(chunk.name)) part.name = chunk.name;
    parts.set(chunk.index, part);
  }
  return [...parts]
    .sort(([a], [b]) => a - b)
    .flatMap(([, part]) =>
      part.id && part.name ? [{ id: part.id, name: part.name }] : []
    );
}
