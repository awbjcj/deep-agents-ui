import type { ResumeInterruptValue } from "@/app/types/types";

export interface AutopilotInterrupt {
  id?: string;
  value?: unknown;
}

export function canUseAutopilot(role?: string): boolean {
  return role === "admin" || role === "developer";
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

const MANUAL_REVIEW =
  "This intervention needs manual review. Autopilot is off.";

const CANNOT_APPROVE =
  "This intervention cannot be approved automatically. Autopilot is off.";

/** Validate the review and preserve each action's approval permission and position. */
export function actionApprovalPermissions(
  item: AutopilotInterrupt
): { name: string; canApprove: boolean }[] {
  const { id, value } = item;
  if (
    typeof id !== "string" ||
    !id ||
    !record(value) ||
    !Array.isArray(value.action_requests) ||
    value.action_requests.length === 0 ||
    (value.review_configs !== undefined && !Array.isArray(value.review_configs))
  ) {
    throw new Error(MANUAL_REVIEW);
  }
  const configs = (value.review_configs ?? []) as unknown[];
  const reviews = new Map<string, Record<string, unknown>[]>();
  for (const config of configs) {
    if (!record(config)) throw new Error(MANUAL_REVIEW);
    const name = config.action_name ?? config.actionName;
    if (typeof name !== "string" || !name.trim())
      throw new Error(MANUAL_REVIEW);
    reviews.set(name, [...(reviews.get(name) ?? []), config]);
  }
  return value.action_requests.map((action) => {
    if (
      !record(action) ||
      typeof action.name !== "string" ||
      !action.name.trim() ||
      !record(action.args)
    ) {
      throw new Error(MANUAL_REVIEW);
    }
    const actionReviews = reviews.get(action.name);
    if (value.review_configs !== undefined && !actionReviews) {
      throw new Error(MANUAL_REVIEW);
    }
    const canApprove = (actionReviews ?? []).every((config) => {
      const allowed =
        "allowed_decisions" in config
          ? config.allowed_decisions
          : config.allowedDecisions;
      if (allowed !== undefined && !Array.isArray(allowed))
        throw new Error(CANNOT_APPROVE);
      return allowed === undefined || allowed.includes("approve");
    });
    return { name: action.name, canApprove };
  });
}

export function approvableActionNames(item: AutopilotInterrupt): string[] {
  return actionApprovalPermissions(item).map(({ name, canApprove }) => {
    if (!canApprove) throw new Error(CANNOT_APPROVE);
    return name;
  });
}

function approveAll(names: readonly string[]): ResumeInterruptValue {
  return { decisions: names.map(() => ({ type: "approve" as const })) };
}

/** Approve every action in every pending interrupt without editing arguments. */
export function buildAutopilotResume(
  pending: readonly AutopilotInterrupt[]
): Record<string, ResumeInterruptValue> {
  const entries: [string, ResumeInterruptValue][] = [];
  const ids = new Set<string>();
  for (const item of pending) {
    const names = approvableActionNames(item);
    const id = item.id as string;
    if (ids.has(id)) throw new Error(MANUAL_REVIEW);
    ids.add(id);
    entries.push([id, approveAll(names)]);
  }
  return Object.fromEntries(entries);
}

function uniqueInterruptIds(
  pending: readonly AutopilotInterrupt[]
): Set<string> {
  const counts = new Map<string, number>();
  for (const { id } of pending)
    if (typeof id === "string") counts.set(id, (counts.get(id) ?? 0) + 1);
  return new Set(
    Array.from(counts.entries())
      .filter(([, count]) => count === 1)
      .map(([id]) => id)
  );
}

/**
 * Compute per-action Allow-reads coverage across pending interrupts using the
 * same unique-ID and approval-permission rules as automatic resumption.
 */
export function coveredReadActions(
  pending: readonly AutopilotInterrupt[],
  readTools?: ReadonlySet<string>
): Map<AutopilotInterrupt, boolean[]> {
  const coverage = new Map<AutopilotInterrupt, boolean[]>();
  if (!readTools) return coverage;
  const uniqueIds = uniqueInterruptIds(pending);
  for (const item of pending) {
    if (typeof item.id !== "string" || !uniqueIds.has(item.id)) continue;
    try {
      coverage.set(
        item,
        actionApprovalPermissions(item).map(
          ({ name, canApprove }) => canApprove && readTools.has(name)
        )
      );
    } catch {
      // Reviews outside the automatic approval contract remain manual.
    }
  }
  return coverage;
}

/**
 * Approve only interrupts whose every action is a read-only tool.
 *
 * Anything else, including malformed or duplicate requests, is left pending
 * for manual review instead of failing, because Allow reads expects writes.
 */
export function buildReadOnlyResume(
  pending: readonly AutopilotInterrupt[],
  readTools: ReadonlySet<string>
): Record<string, ResumeInterruptValue> {
  const entries: [string, ResumeInterruptValue][] = [];
  const uniqueIds = uniqueInterruptIds(pending);
  for (const item of pending) {
    if (typeof item.id !== "string" || !uniqueIds.has(item.id)) continue;
    let names: string[];
    try {
      names = approvableActionNames(item);
    } catch {
      continue;
    }
    if (names.every((name) => readTools.has(name)))
      entries.push([item.id, approveAll(names)]);
  }
  return Object.fromEntries(entries);
}
