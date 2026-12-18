import { z } from "zod";

import { apiFetch } from "@/lib/auth";
import {
  AnalysisApiError,
  apiJson,
  BUSY_THREAD_RETRY_STATUSES,
  isAbortError,
  isRetryableAnalysisError,
  isRetryableHttpStatus,
  parseApiError,
  type AnalysisApiErrorOptions,
  type ApiJsonInit,
} from "./code-analysis/http";
import {
  ACTIVE_JOB_STATUSES,
  ANALYSIS_ENGINE_LABELS,
  engineIdSchema,
  FAILED_JOB_STATUSES,
  isActiveJobStatus,
  isFailedJobStatus,
  shouldPoll,
  type AnalysisEngine,
} from "./code-analysis/status";

export {
  ACTIVE_JOB_STATUSES,
  ANALYSIS_ENGINE_LABELS,
  AnalysisApiError,
  apiJson,
  BUSY_THREAD_RETRY_STATUSES,
  engineIdSchema,
  FAILED_JOB_STATUSES,
  isAbortError,
  isActiveJobStatus,
  isFailedJobStatus,
  isRetryableAnalysisError,
  isRetryableHttpStatus,
  parseApiError,
  shouldPoll,
  type AnalysisApiErrorOptions,
  type AnalysisEngine,
  type ApiJsonInit,
};

const GIB = 1024 ** 3;
const ANALYSIS_POLL_BASE_MS = 2_000;
const ANALYSIS_POLL_MAX_MS = 30_000;
const MAX_WAIT_SECONDS = 20;

export const analysisLimitsSchema = z
  .object({
    list_default: z.number().int().min(1).max(200).default(50),
    list_max: z.number().int().min(1).max(200).default(200),
    cursor_ttl_seconds: z
      .number()
      .int()
      .positive()
      .default(30 * 60),
    workspace_idle_ttl_seconds: z
      .number()
      .int()
      .positive()
      .default(30 * 60),
    workspace_max_lifetime_seconds: z
      .number()
      .int()
      .positive()
      .default(24 * 60 * 60),
    sweep_interval_seconds: z.number().int().positive().default(60),
    session_max_bytes: z
      .number()
      .int()
      .positive()
      .default(20 * GIB),
    worker_max_bytes: z
      .number()
      .int()
      .positive()
      .default(100 * GIB),
    max_worker_jobs: z.number().int().positive().default(2),
    max_active_jobs_per_session: z.number().int().positive().default(1),
    max_queued_jobs: z.number().int().min(0).default(20),
    prepare_timeout_seconds: z
      .number()
      .int()
      .positive()
      .default(2 * 60 * 60),
    job_timeout_seconds: z
      .number()
      .int()
      .positive()
      .default(30 * 60),
    heartbeat_seconds: z.number().int().positive().default(10),
    heartbeat_loss_seconds: z.number().int().positive().default(60),
    output_max_bytes: z
      .number()
      .int()
      .positive()
      .default(8 * 1024 * 1024),
    report_markdown_max_bytes: z
      .number()
      .int()
      .positive()
      .default(2 * 1024 * 1024),
    max_public_wait_seconds: z.literal(20).default(20),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (value.list_default > value.list_max) {
      ctx.addIssue({
        code: "custom",
        path: ["list_default"],
        message: "Must not exceed list_max",
      });
    }
    if (value.worker_max_bytes < value.session_max_bytes) {
      ctx.addIssue({
        code: "custom",
        path: ["worker_max_bytes"],
        message: "Must cover one session",
      });
    }
    if (value.heartbeat_loss_seconds < value.heartbeat_seconds) {
      ctx.addIssue({
        code: "custom",
        path: ["heartbeat_loss_seconds"],
        message: "Must cover one heartbeat",
      });
    }
    if (
      value.workspace_max_lifetime_seconds < value.workspace_idle_ttl_seconds
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["workspace_max_lifetime_seconds"],
        message: "Must cover idle lifetime",
      });
    }
  });

export type AnalysisLimits = z.infer<typeof analysisLimitsSchema>;

export const nativeAnalysisLimitsSchema = z
  .object({
    max_tokens: z.number().int().positive().default(100_000),
    max_tool_calls: z.number().int().positive().default(200),
  })
  .strict();

export const matlabLimitsSchema = z
  .object({
    concurrent_processes: z.literal(1).default(1),
    startup_timeout_seconds: z.number().int().positive().default(600),
    operation_timeout_seconds: z.number().int().positive().default(300),
    max_dependency_depth: z.number().int().min(0).default(8),
    max_dependency_repositories: z.number().int().min(0).default(10),
    max_artifacts: z.number().int().positive().default(50_000),
    max_artifact_bytes: z
      .number()
      .int()
      .positive()
      .default(256 * 1024 ** 2),
    max_download_bytes: z
      .number()
      .int()
      .positive()
      .default(10 * 1024 ** 3),
    max_archive_bytes: z
      .number()
      .int()
      .positive()
      .default(512 * 1024 ** 2),
    max_dependency_restarts: z.number().int().min(0).default(2),
  })
  .strict();

export const matlabSettingsSchema = z
  .object({
    enabled: z.boolean().default(false),
    dependency_server_ids: z
      .array(z.string().trim().min(1).max(256))
      .default([])
      .refine((values) => new Set(values).size === values.length, {
        message: "Dependency server IDs must be unique",
      }),
    limits: matlabLimitsSchema.prefault({}),
  })
  .strict();
export type MatlabSettings = z.infer<typeof matlabSettingsSchema>;

export const matlabReadinessSchema = z
  .object({
    configured: z.boolean(),
    runtime_ready: z.boolean(),
    toolkit_schemas_ready: z.boolean(),
    skills_ready: z.boolean(),
    initialization_ready: z.boolean(),
    isolation_ready: z.boolean(),
    broker_ready: z.boolean(),
    gerrit_ready: z.boolean(),
    plastic_ready: z.boolean(),
    probe_fresh: z.boolean(),
    verified_at: z.string().nullable().default(null),
    configuration_digest: z.string().nullable().default(null),
    blockers: z.array(z.string()).default([]),
    ready: z.boolean(),
  })
  .strict();

export const exactCopilotModel = z
  .string()
  .min(1)
  .max(256)
  .refine(
    (value) => value === value.trim() && value.toLowerCase() !== "auto",
    "Enter an exact model ID"
  );

/** Mirrors the backend: Copilot accounts live on GitHub Enterprise Cloud tenants. */
export const DEFAULT_GITHUB_HOST = "aptv.ghe.com";

export const githubHostSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(
    /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.ghe\.com$/,
    "Use an exact tenant.ghe.com hostname"
  );

export const copilotSettingsSchema = z
  .object({
    enabled: z.boolean().default(false),
    allowed_models: z.array(exactCopilotModel).default([]),
    allowed_github_hosts: z
      .array(githubHostSchema)
      .default([DEFAULT_GITHUB_HOST]),
    default_model: exactCopilotModel.nullable().default(null),
    max_tokens: z.number().int().positive().default(100000),
    max_tool_calls: z.number().int().positive().default(200),
  })
  .strict()
  .superRefine((value, context) => {
    if (new Set(value.allowed_models).size !== value.allowed_models.length)
      context.addIssue({
        code: "custom",
        path: ["allowed_models"],
        message: "Allowed models must be unique",
      });
    if (
      (value.enabled && !value.default_model) ||
      (value.default_model &&
        !value.allowed_models.includes(value.default_model))
    )
      context.addIssue({
        code: "custom",
        path: ["default_model"],
        message: "Choose an allowed default model before enabling Copilot",
      });
  });

export const copilotCredentialStatusSchema = z
  .object({
    configured: z.boolean(),
    github_host: githubHostSchema.default(DEFAULT_GITHUB_HOST),
    generation: z.number().int().nonnegative(),
    updated_at: z.string().nullable(),
    expires_at: z.string().nullable(),
  })
  .strict();
export type CopilotCredentialStatus = z.infer<
  typeof copilotCredentialStatusSchema
>;

export const copilotQuotaStatusSchema = z
  .object({
    quota_type: z.literal("premium_interactions"),
    entitlement_requests: z.number().int().min(-1),
    used_requests: z.number().int().nonnegative(),
    remaining_percentage: z.number().min(0).max(100),
    reset_date: z.string().nullable(),
    unlimited: z.boolean(),
    exhausted: z.boolean(),
    checked_at: z.string().datetime(),
  })
  .strict()
  .superRefine((value, context) => {
    if (value.unlimited && value.exhausted)
      context.addIssue({
        code: "custom",
        path: ["exhausted"],
        message: "Unlimited quota cannot be exhausted",
      });
  });
export type CopilotQuotaStatus = z.infer<typeof copilotQuotaStatusSchema>;

/** Display shape for providers that may omit a current quota reading. */
export type CopilotQuotaDisplay = Omit<
  CopilotQuotaStatus,
  "entitlement_requests" | "used_requests" | "remaining_percentage"
> & {
  entitlement_requests: number | null;
  used_requests: number | null;
  remaining_percentage: number | null;
};

export const COPILOT_USAGE_EXPLANATION =
  "Copilot premium interactions are billed through your GitHub account and are separate from Deep Agents token, call, and cost quotas. Copilot analysis is disabled when this account quota is reached.";

/** Explain safe blocker codes without exposing private runtime configuration. */
export function analysisBlockerMessage(code: string): string {
  const messages: Record<string, string> = {
    credential_missing: "Add your Copilot token in Token settings.",
    github_host_not_allowed:
      "Ask an administrator to allow your GitHub account hostname.",
    github_host_unverified:
      "An administrator must verify Copilot for your GitHub account hostname.",
    credential_expired: "Replace your expired Copilot token in Token settings.",
    disabled: "An administrator must enable Copilot analysis.",
    sdk_runtime:
      "Ask an administrator to configure Copilot on the analysis worker.",
    behavior_probe: "An administrator must verify Copilot before it can run.",
    cleanup: "The analysis worker needs cleanup before Copilot can run.",
    access_service: "Copilot authorization is temporarily unavailable.",
    quota_exhausted:
      "Your Copilot premium interaction quota is reached. Use Deep Agent or wait for the account reset.",
    quota_unavailable:
      "Copilot quota could not be verified. Refresh your account status before using Copilot analysis.",
    worker_unavailable: "The analysis worker is unavailable.",
  };
  return messages[code] ?? code.replaceAll("_", " ");
}

async function copilotCredentialRequest(
  options: RequestInit = {}
): Promise<CopilotCredentialStatus> {
  const response = await apiFetch("/code-analysis/copilot/credential", {
    ...options,
    cache: "no-store",
  });
  if (!response.ok) {
    // Never reflect server detail for credential endpoints so rejected tokens stay redacted.
    throw new AnalysisApiError(
      response.status === 401
        ? "Sign in again to manage your Copilot token."
        : response.status === 400 || response.status === 422
          ? "Enter a fine-grained token and a future expiry time."
          : "Could not update Copilot token settings. Try again.",
      { status: response.status }
    );
  }
  return copilotCredentialStatusSchema.parse(await response.json());
}

export function getCopilotCredential(
  signal?: AbortSignal
): Promise<CopilotCredentialStatus> {
  return copilotCredentialRequest({ signal });
}

export function saveCopilotCredential(input: {
  token: string;
  github_host?: string;
  expires_at?: string | null;
}): Promise<CopilotCredentialStatus> {
  return copilotCredentialRequest({
    method: "PUT",
    body: JSON.stringify(input),
  });
}

export function deleteCopilotCredential(): Promise<CopilotCredentialStatus> {
  return copilotCredentialRequest({ method: "DELETE" });
}

export async function getCopilotQuota(
  signal?: AbortSignal
): Promise<CopilotQuotaStatus> {
  return apiJson("/code-analysis/copilot/quota", copilotQuotaStatusSchema, {
    cache: "no-store",
    signal,
    fallbackError: "Could not load Copilot account quota",
  });
}

export const analysisSettingsSchema = z
  .object({
    limits: analysisLimitsSchema.prefault({}),
    native_limits: nativeAnalysisLimitsSchema.prefault({}),
    default_engine: engineIdSchema.default("copilot"),
    model_override: z
      .object({ provider: z.string().min(1), model: z.string().min(1) })
      .strict()
      .nullable()
      .default(null),
    matlab: matlabSettingsSchema.prefault({}),
    copilot: copilotSettingsSchema.prefault({}),
  })
  .strict();
export type AnalysisSettings = z.infer<typeof analysisSettingsSchema>;

export const engineCatalogSchema = z
  .object({
    default_engine: engineIdSchema,
    engines: z.array(
      z
        .object({
          id: engineIdSchema,
          ready: z.boolean(),
          blockers: z.array(z.string()).default([]),
          matlab: matlabReadinessSchema.optional(),
          quota: copilotQuotaStatusSchema.optional(),
        })
        .strict()
    ),
  })
  .strict();
export type EngineCatalog = z.infer<typeof engineCatalogSchema>;

const analysisResultSchema = z.record(z.string(), z.unknown()).default({});

export const analysisJobSchema = z.object({
  job_id: z.string().min(1),
  thread_id: z.string().min(1).optional(),
  status: z.string(),
  phase: z.string().default("queued"),
  progress: z.number().int().min(0).max(100).default(0),
  result: analysisResultSchema,
  payload: z
    .object({
      target_handles: z.array(z.string().min(1)).optional(),
      workspace_handle: z.string().nullable().optional(),
    })
    .optional(),
  report_id: z.string().nullable().optional().default(null),
  error_code: z.string().nullable().optional().default(null),
  error_message: z.string().nullable().optional().default(null),
  completeness: z.string().optional(),
  operation: z.string().optional(),
  created_at: z.string().optional(),
  started_at: z.string().nullable().optional(),
  finished_at: z.string().nullable().optional(),
  updated_at: z.string().nullable().optional(),
  configuration: z
    .object({
      engine: engineIdSchema,
      provider: z.string().nullable().optional(),
      model: z.string().nullable().optional(),
      native_limits: nativeAnalysisLimitsSchema,
      copilot: z
        .object({
          adapter: z.literal("sdk-v1"),
          model: exactCopilotModel,
          credential_generation: z.number().int().positive(),
          github_host: githubHostSchema.default(DEFAULT_GITHUB_HOST),
          max_tokens: z.number().int().positive(),
          max_tool_calls: z.number().int().positive(),
          job_timeout_seconds: z.number().int().positive(),
          output_max_bytes: z.number().int().positive(),
          report_markdown_max_bytes: z.number().int().positive(),
          policy_version: z.literal("copilot-text-v1"),
          usage_policy: z.literal("copilot_observed_v1"),
        })
        .strict()
        .nullable()
        .optional(),
      matlab: z
        .object({
          limits: matlabLimitsSchema,
          dependency_server_ids: z.array(z.string()),
          capability_version: z.literal("matlab-analysis-v1"),
        })
        .strict()
        .nullable()
        .optional(),
    })
    .optional(),
});

export type AnalysisJobView = z.infer<typeof analysisJobSchema>;

export type AnalysisTarget = {
  serverId: string;
  repository: string;
  revision: string;
};

const analysisTargetItemSchema = z.object({
  server_id: z.string().max(120),
  repository: z.string().max(200),
  revision: z.string().max(200),
});

const targetsCache = new WeakMap<Record<string, unknown>, AnalysisTarget[]>();

/** Extract only display-safe immutable identities from a worker-owned result. */
export function analysisTargets(
  result: Record<string, unknown>
): AnalysisTarget[] {
  const cached = targetsCache.get(result);
  if (cached) return cached;
  const candidates = Array.isArray(result.targets)
    ? result.targets
    : Array.isArray(result.target_manifest)
      ? result.target_manifest
      : [];
  const targets = candidates.slice(0, 20).flatMap((candidate) => {
    const parsed = analysisTargetItemSchema.safeParse(candidate);
    return parsed.success
      ? [
          {
            serverId: parsed.data.server_id,
            repository: parsed.data.repository,
            revision: parsed.data.revision,
          },
        ]
      : [];
  });
  targetsCache.set(result, targets);
  return targets;
}

const warningsCache = new WeakMap<Record<string, unknown>, string[]>();

/** Return explicit worker warnings without reflecting arbitrary result content. */
export function analysisWarnings(result: Record<string, unknown>): string[] {
  const cached = warningsCache.get(result);
  if (cached) return cached;
  const warnings = result.warnings;
  const parsed = Array.isArray(warnings)
    ? warnings
        .filter(
          (warning): warning is string =>
            typeof warning === "string" && warning.length <= 500
        )
        .slice(0, 20)
    : [];
  warningsCache.set(result, parsed);
  return parsed;
}

export type AnalysisMatlabSummary = {
  initializationStatus: string;
  artifactCount: number;
  modelCount: number;
  evidenceCount: number;
};

const nonNegativeSafeInt = z
  .number()
  .int()
  .nonnegative()
  .refine((value) => Number.isSafeInteger(value));

const matlabSectionSchema = z.object({
  initialization_status: z.string(),
  summary: z.record(z.string(), z.unknown()).optional(),
});

const matlabSummaryCache = new WeakMap<
  Record<string, unknown>,
  AnalysisMatlabSummary | null
>();

/** Project only bounded model-evidence state from the durable job summary. */
export function analysisMatlabSummary(
  result: Record<string, unknown>
): AnalysisMatlabSummary | null {
  if (matlabSummaryCache.has(result)) {
    return matlabSummaryCache.get(result) ?? null;
  }
  const parsedSection = matlabSectionSchema.safeParse(result.matlab);
  if (!parsedSection.success) {
    matlabSummaryCache.set(result, null);
    return null;
  }
  const counts = parsedSection.data.summary ?? {};
  const readCount = (name: string) => {
    const parsed = nonNegativeSafeInt.safeParse(counts[name]);
    return parsed.success ? parsed.data : 0;
  };
  const summary: AnalysisMatlabSummary = {
    initializationStatus: parsedSection.data.initialization_status,
    artifactCount: readCount("artifact_count"),
    modelCount: readCount("model_count"),
    evidenceCount: readCount("evidence_count"),
  };
  matlabSummaryCache.set(result, summary);
  return summary;
}

/** Back off transient status failures without abandoning a durable job. */
export function analysisPollDelay(failures: number): number {
  const exponent = Number.isFinite(failures)
    ? Math.max(0, Math.min(Math.trunc(failures), 4))
    : 0;
  return Math.min(ANALYSIS_POLL_BASE_MS * 2 ** exponent, ANALYSIS_POLL_MAX_MS);
}

/** Return an inert filename instead of reflecting unsafe server IDs to downloads. */
export function reportFilename(reportId: string): string {
  return /^[A-Za-z0-9_-]+$/.test(reportId)
    ? `analysis-${reportId}.md`
    : "analysis-report.md";
}

export async function getAnalysisSettings(
  signal?: AbortSignal
): Promise<AnalysisLimits> {
  return apiJson("/admin/code-analysis/settings", analysisLimitsSchema, {
    signal,
    fallbackError: "Failed to load code-analysis limits",
  });
}

export async function saveAnalysisSettings(
  input: AnalysisLimits,
  signal?: AbortSignal
): Promise<AnalysisLimits> {
  return apiJson("/admin/code-analysis/settings", analysisLimitsSchema, {
    method: "PUT",
    body: JSON.stringify(analysisLimitsSchema.parse(input)),
    signal,
    fallbackError: "Failed to save code-analysis limits",
  });
}

export async function getAnalysisEngineSettings(
  signal?: AbortSignal
): Promise<AnalysisSettings> {
  return apiJson(
    "/admin/code-analysis/engine-settings",
    analysisSettingsSchema,
    {
      signal,
      fallbackError: "Failed to load analysis engine settings",
    }
  );
}

export async function saveAnalysisEngineSettings(
  input: AnalysisSettings,
  signal?: AbortSignal
): Promise<AnalysisSettings> {
  return apiJson(
    "/admin/code-analysis/engine-settings",
    analysisSettingsSchema,
    {
      method: "PUT",
      body: JSON.stringify(analysisSettingsSchema.parse(input)),
      signal,
      fallbackError: "Failed to save analysis engine settings",
    }
  );
}

export async function getAnalysisEngines(
  signal?: AbortSignal
): Promise<EngineCatalog> {
  return apiJson("/code-analysis/engines", engineCatalogSchema, {
    signal,
    fallbackError: "Failed to load analysis engines",
  });
}

/** Recover background work, or return null when the thread is unavailable. */
export async function getRecentAnalysisJobs(
  threadId: string,
  signal?: AbortSignal
): Promise<AnalysisJobView[] | null> {
  const query = new URLSearchParams({ thread_id: threadId, limit: "5" });
  const response = await apiFetch(`/code-analysis/jobs?${query}`, {
    signal,
    cache: "no-store",
  });
  if (response.status === 404) return null;
  if (!response.ok) {
    throw await parseApiError(
      response,
      "Failed to load conversation analysis jobs"
    );
  }
  const data: unknown = await response.json().catch(() => null);
  const jobs = z.array(analysisJobSchema).max(5).parse(data);
  if (jobs.some((job) => job.thread_id !== threadId)) {
    throw new AnalysisApiError(
      "Analysis jobs belong to a different conversation",
      { retryable: false }
    );
  }
  // Replayed list entries must never mount a second card, poller or report saver.
  return [...new Map(jobs.map((job) => [job.job_id, job])).values()];
}

export async function getAnalysisJob(
  jobId: string,
  signal?: AbortSignal,
  options?: { waitSeconds?: number }
): Promise<AnalysisJobView> {
  const waitSeconds =
    options?.waitSeconds !== undefined && Number.isFinite(options.waitSeconds)
      ? Math.min(MAX_WAIT_SECONDS, Math.max(0, Math.trunc(options.waitSeconds)))
      : 0;
  const query = waitSeconds > 0 ? `?wait_seconds=${waitSeconds}` : "";
  return apiJson(
    `/code-analysis/jobs/${encodeURIComponent(jobId)}${query}`,
    analysisJobSchema,
    {
      signal,
      cache: "no-store",
      fallbackError: "Failed to load code-analysis job",
    }
  );
}

export async function retryPlasticLicenseJob(
  jobId: string
): Promise<AnalysisJobView> {
  return apiJson(
    `/code-analysis/jobs/${encodeURIComponent(jobId)}/retry-plastic-license`,
    analysisJobSchema,
    { method: "POST", fallbackError: "Couldn’t retry code analysis" }
  );
}

const dependencyLocationSchema = z.object({
  parent: z.number().int().nonnegative(),
  path: z.string().min(1),
});

const preparedDependencySchema = dependencyLocationSchema.extend({
  server_id: z.string().min(1),
  repository: z.string().min(1),
  revision: z.string().min(1),
});

const dependencyOmissionSchema = dependencyLocationSchema.extend({
  repository: z.string().optional(),
  reason: z.string().min(1),
});

const omissionPageSchema = z.object({
  dependency_omissions: z.array(dependencyOmissionSchema),
});

const preparedDependenciesSchema = omissionPageSchema.extend({
  auto_dependencies: z.array(preparedDependencySchema).max(100),
  dependency_omission_count: z.number().int().nonnegative(),
  dependency_omission_pages: z.number().int().positive(),
});

/** Dependency metadata is only present on preparations with discovery enabled. */
export function preparedDependencies(job: AnalysisJobView) {
  if (job.operation !== "prepare" || job.status !== "succeeded") return null;
  const parsed = preparedDependenciesSchema.safeParse(job.result);
  return parsed.success ? parsed.data : null;
}

/** The first page lives in the job receipt. Later pages expire with the workspace. */
export async function getDependencyOmissions(
  jobId: string,
  page: number,
  signal: AbortSignal
) {
  try {
    const data = await apiJson(
      `/code-analysis/jobs/${encodeURIComponent(jobId)}/dependency-omissions?page=${page}`,
      omissionPageSchema,
      {
        cache: "no-store",
        signal,
        fallbackError: "Couldn’t load skipped dependencies",
      }
    );
    return data.dependency_omissions;
  } catch (error) {
    if (
      error instanceof AnalysisApiError &&
      (error.status === 404 || error.code === "workspace_expired")
    )
      return null;
    throw error;
  }
}

export async function cancelAnalysisJob(
  jobId: string,
  signal?: AbortSignal
): Promise<AnalysisJobView> {
  return apiJson(
    `/code-analysis/jobs/${encodeURIComponent(jobId)}/cancel`,
    analysisJobSchema,
    {
      method: "POST",
      signal,
      fallbackError: "Failed to cancel code-analysis job",
    }
  );
}

function currentThreadId(): string {
  if (typeof window === "undefined") throw new Error("No active conversation");
  const threadId = new URLSearchParams(window.location.search)
    .get("threadId")
    ?.trim();
  if (!threadId)
    throw new Error(
      "Select a conversation before using code-analysis resources"
    );
  return threadId;
}

/** Release the current conversation's workspace without exposing a handle in UI props. */
export async function releaseCodeWorkspace(
  threadId = currentThreadId()
): Promise<void> {
  const res = await apiFetch("/code-analysis/workspaces/release", {
    method: "POST",
    body: JSON.stringify({ thread_id: threadId }),
  });
  if (!res.ok)
    throw await parseApiError(res, "Failed to release code workspace");
}

export async function downloadAnalysisReport(
  reportId: string,
  threadId = currentThreadId()
): Promise<Blob> {
  const res = await apiFetch(
    `/code-analysis/reports/${encodeURIComponent(
      reportId
    )}/download?thread_id=${encodeURIComponent(threadId)}`
  );
  if (!res.ok) {
    throw await parseApiError(res, "Failed to download analysis report");
  }
  return res.blob();
}

/** Save to the job's owning conversation, even if the user switches chats. */
export async function saveAnalysisReportToWorkspace(
  reportId: string,
  threadId: string,
  signal?: AbortSignal
): Promise<{ artifact_path: string; thread_id: string }> {
  return apiJson(
    `/code-analysis/reports/${encodeURIComponent(
      reportId
    )}/workspace?thread_id=${encodeURIComponent(threadId)}`,
    z.object({
      artifact_path: z.string().min(1),
      thread_id: z.literal(threadId),
    }),
    {
      method: "POST",
      signal,
      fallbackError: "Could not save the report to Files",
      retryStatuses: BUSY_THREAD_RETRY_STATUSES,
    }
  );
}
