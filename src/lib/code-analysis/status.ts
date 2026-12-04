import { z } from "zod";

export const engineIdSchema = z.enum(["deep_agent", "copilot"]);
export type AnalysisEngine = z.infer<typeof engineIdSchema>;

export const ANALYSIS_ENGINE_LABELS = {
  deep_agent: "Deep Agent",
  copilot: "Copilot",
} as const satisfies Record<AnalysisEngine, string>;

/** Positive allowlist of non-terminal job statuses so unknown future states fail safe. */
export const ACTIVE_JOB_STATUSES: ReadonlySet<string> = new Set([
  "queued",
  "running",
  "cancel_requested",
]);

export const FAILED_JOB_STATUSES: ReadonlySet<string> = new Set([
  "failed",
  "interrupted",
]);

export function isActiveJobStatus(status: string): boolean {
  return ACTIVE_JOB_STATUSES.has(status);
}

export function isFailedJobStatus(status: string): boolean {
  return FAILED_JOB_STATUSES.has(status);
}

/** Keep polling only while the worker is in a known non-terminal state. */
export function shouldPoll(status: string): boolean {
  return isActiveJobStatus(status);
}
