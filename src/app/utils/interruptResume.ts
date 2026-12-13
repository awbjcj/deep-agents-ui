import type { ResumeInterruptValue } from "../types/types";

/** A safe, actionable explanation that can be shown when a review fails. */
export class ApprovalReviewError extends Error {}

/** The checkpoint lookup failed before a resume could be dispatched. */
export class ApprovalPreflightError extends ApprovalReviewError {}

/** Retry one transient checkpoint GET. Every resume POST stays outside this boundary. */
export async function readApprovalCheckpoint<T>(
  read: (signal: AbortSignal) => Promise<T>,
  signal: AbortSignal
): Promise<T> {
  const attempt = () => {
    signal.throwIfAborted();
    return read(AbortSignal.any([signal, AbortSignal.timeout(15_000)]));
  };
  try {
    return await attempt();
  } catch (error) {
    if (!(error instanceof Error)) throw error;
    const status = "status" in error ? error.status : undefined;
    const transient =
      error.name === "ConnectionError" ||
      error.name === "TimeoutError" ||
      (typeof status === "number" &&
        [408, 500, 502, 503, 504].includes(status));
    if (signal.aborted || !transient) throw error;
    await new Promise<void>((resolve) => {
      const finish = () => {
        clearTimeout(timer);
        signal.removeEventListener("abort", finish);
        resolve();
      };
      const timer = setTimeout(finish, 400);
      signal.addEventListener("abort", finish, { once: true });
    });
    return attempt();
  }
}

export interface ApprovalInterrupt {
  id?: string;
  value?: unknown;
}

export type ApprovalDecisions = Record<string, ResumeInterruptValue>;

/** LangGraph recognizes an ID-addressed resume only for 128-bit hex IDs. */
export function isResumeId(id: string | undefined): id is string {
  return typeof id === "string" && /^[0-9a-f]{32}$/.test(id);
}

export function validateResumeIds(ids: readonly string[]): void {
  if (!ids.length || !ids.every(isResumeId)) {
    throw new ApprovalReviewError(
      "This approval has an invalid ID. Refresh the conversation."
    );
  }
}

/** Find pending interrupts in an expanded thread state, including subagents. */
export function pendingApprovalInterrupts(
  state: unknown
): { id: string; value?: unknown }[] {
  const found = new Map<string, { id: string; value?: unknown }>();
  const visit = (value: unknown): void => {
    if (!value || typeof value !== "object" || Array.isArray(value)) return;
    const node = value as Record<string, unknown>;
    if (Array.isArray(node.interrupts)) {
      for (const item of node.interrupts) {
        if (item && typeof item === "object" && !Array.isArray(item)) {
          const interrupt = item as { id?: unknown };
          if (typeof interrupt.id === "string" && interrupt.id)
            found.set(interrupt.id, item as { id: string; value?: unknown });
        }
      }
    }
    if (Array.isArray(node.tasks)) node.tasks.forEach(visit);
    visit(node.state);
  };
  visit(state);
  return [...found.values()];
}

function reviewValue(value: unknown): unknown {
  if (!value || typeof value !== "object" || Array.isArray(value)) return value;
  const source = value as Record<string, unknown>;
  if (!(
    "actionRequests" in source ||
    "action_requests" in source ||
    "reviewConfigs" in source ||
    "review_configs" in source
  ))
    return value;
  const {
    actionRequests,
    action_requests,
    reviewConfigs,
    review_configs,
    ...rest
  } = source;
  const canonicalItems = (
    items: unknown,
    pairs: readonly [string, string][]
  ) => {
    if (!Array.isArray(items)) return items;
    return items.map((item) => {
      if (!item || typeof item !== "object" || Array.isArray(item)) return item;
      const normalized = { ...item } as Record<string, unknown>;
      for (const [camel, snake] of pairs) {
        const selected = normalized[camel] ?? normalized[snake];
        delete normalized[camel];
        delete normalized[snake];
        if (selected !== undefined) normalized[snake] = selected;
      }
      return normalized;
    });
  };
  return {
    ...rest,
    action_requests: canonicalItems(actionRequests ?? action_requests, [
      ["name", "action_name"],
    ]),
    review_configs: canonicalItems(reviewConfigs ?? review_configs, [
      ["allowedDecisions", "allowed_decisions"],
      ["actionName", "action_name"],
    ]),
  };
}

/** Stable identity for a review as it moves between streamed and saved snapshots. */
export function approvalReviewKey(interrupt: ApprovalInterrupt): string {
  return JSON.stringify(
    [interrupt.id, reviewValue(interrupt.value)],
    (_key, item) => {
      if (!item || typeof item !== "object" || Array.isArray(item)) return item;
      return Object.fromEntries(
        Object.entries(item).sort(([a], [b]) => a.localeCompare(b))
      );
    }
  );
}

/** Keep only decisions whose reviewed interrupt is still the same on the server. */
export function currentApprovalDecisions(
  resume: ApprovalDecisions,
  reviewed: readonly ApprovalInterrupt[],
  current: readonly ApprovalInterrupt[]
): ApprovalDecisions {
  const old = new Map(reviewed.map((item) => [item.id, item]));
  const live = new Map(current.map((item) => [item.id, item]));
  return Object.fromEntries(
    Object.entries(resume).filter(([id]) => {
      const before = old.get(id);
      const after = live.get(id);
      return (
        before &&
        after &&
        approvalReviewKey(before) === approvalReviewKey(after)
      );
    })
  );
}
