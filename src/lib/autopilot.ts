import type { ResumeInterruptValue } from "@/app/types/types";
import {
  toolReview,
  type ApprovalInterrupt as AutopilotInterrupt,
} from "./approval-review";

export type { AutopilotInterrupt };

export function canUseAutopilot(role?: string): boolean {
  return role === "admin" || role === "developer";
}

const MANUAL_REVIEW =
  "This intervention needs manual review. Autopilot is off.";

const CANNOT_APPROVE =
  "This intervention cannot be approved automatically. Autopilot is off.";

/** Preserve each action's approval permission and position. */
export function actionApprovalPermissions(
  item: AutopilotInterrupt
): { name: string; canApprove: boolean }[] {
  const review = toolReview(item);
  if (review === "invalid") throw new Error(MANUAL_REVIEW);
  if (review === "unavailable") throw new Error(CANNOT_APPROVE);
  return review.actions.map(({ name }, index) => ({
    name,
    canApprove:
      review.configs[index]?.allowedDecisions?.includes("approve") ?? true,
  }));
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
