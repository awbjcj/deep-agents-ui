import { z } from "zod";
import type { AnalysisJobView } from "../code-analysis";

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

export function isOlderJobSnapshot(
  current: AnalysisJobView,
  incoming: AnalysisJobView
) {
  if (isActiveJobStatus(incoming.status)) {
    if (
      isFailedJobStatus(current.status) ||
      current.status === "succeeded" ||
      current.status === "cancelled"
    )
      return true;
    if (
      current.status === "cancel_requested" &&
      incoming.status !== "cancel_requested"
    )
      return true;
    if (current.status === "running" && incoming.status === "queued")
      return true;
  }
  return (
    Date.parse(incoming.updated_at ?? "") < Date.parse(current.updated_at ?? "")
  );
}

export const PLASTIC_LICENSE_RENEWAL_URL =
  "https://pep.aptiv.com/projectdb/public/?page=get-plastic-license";

export function canRetryPlasticLicense(job: AnalysisJobView | null) {
  return (
    job?.status === "failed" &&
    job.error_code === "plastic_license_invalid" &&
    (job.operation === "prepare" || job.operation === "analyze") &&
    !job.payload?.workspace_handle
  );
}
