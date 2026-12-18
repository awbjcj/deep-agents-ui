import { Gauge, HardDrive, TimerReset } from "lucide-react";

import type { TierModelEntry } from "@/lib/auth";
import {
  ANALYSIS_ENGINE_LABELS,
  type AnalysisEngine,
  type AnalysisLimits,
  type AnalysisSettings as EngineSettings,
  type MatlabSettings,
} from "@/lib/code-analysis";

export { ANALYSIS_ENGINE_LABELS };

export const ACCOUNT_MODEL = "account-model";
export const NO_COPILOT_DEFAULT = "none:";
export const BYTES_PER_MB = 1_000_000;

export type WorkerLimitKey =
  | "max_worker_jobs"
  | "max_queued_jobs"
  | "prepare_timeout_seconds"
  | "job_timeout_seconds"
  | "workspace_idle_ttl_seconds"
  | "workspace_max_lifetime_seconds"
  | "session_max_bytes"
  | "worker_max_bytes"
  | "heartbeat_seconds"
  | "heartbeat_loss_seconds"
  | "output_max_bytes"
  | "report_markdown_max_bytes";

export type MatlabEditableLimitKey = Exclude<
  keyof MatlabSettings["limits"],
  "concurrent_processes"
>;

export type LimitDefinition<K extends string = string> = {
  key: K;
  label: string;
  description: string;
  unit: string;
  min?: number;
};

export type LimitGroup = {
  title: string;
  description: string;
  icon: typeof Gauge;
  fields: readonly LimitDefinition<WorkerLimitKey>[];
};

export type CopilotDraft = {
  enabled: boolean;
  allowed_models: string[];
  allowed_github_hosts: string[];
  default_model: string | null;
  max_tokens: string;
  max_tool_calls: string;
};

export type MatlabDraft = {
  enabled: boolean;
  dependency_server_ids: string;
  limits: Record<MatlabEditableLimitKey, string>;
};

export type SettingsFormDraft = {
  default_engine: AnalysisEngine;
  override_model: string;
  native_max_tokens: string;
  native_max_tool_calls: string;
  copilot: CopilotDraft;
  matlab: MatlabDraft;
  limits: Record<WorkerLimitKey, string>;
};

export function analysisModelValue(model: TierModelEntry | null): string {
  return model ? JSON.stringify([model.provider, model.model]) : ACCOUNT_MODEL;
}

export function formatLimit(
  field: Pick<LimitDefinition, "unit">,
  value: number
): string {
  if (field.unit !== "MB") return String(value);
  return String(Math.max(1, Math.round(value / BYTES_PER_MB)));
}

export function parseNonNegativeInteger(value: string): number {
  const trimmed = value.trim();
  return /^\d+$/.test(trimmed) ? Number(trimmed) : NaN;
}

const WORKER_ENGINE_BLOCKERS = new Set([
  "worker_unavailable",
  "sdk_runtime",
  "behavior_probe",
  "cleanup",
  "access_service",
]);

/** True when a blocker reflects worker-level unavailability rather than the caller's personal account or saved policy toggle. */
export function isWorkerEngineBlocker(code: string): boolean {
  return WORKER_ENGINE_BLOCKERS.has(code);
}

export function parseLimit(
  field: Pick<LimitDefinition, "unit">,
  value: string,
  savedValue: number
): number {
  const trimmed = value.trim();
  if (field.unit !== "MB") return parseNonNegativeInteger(trimmed);
  // Preserve exact byte limits when saving other settings.
  if (trimmed === formatLimit(field, savedValue)) return savedValue;
  const parsed = parseNonNegativeInteger(trimmed);
  return Number.isNaN(parsed) ? NaN : parsed * BYTES_PER_MB;
}

const WORKER_LIMIT_FIELDS: { [K in WorkerLimitKey]: LimitDefinition<K> } = {
  max_worker_jobs: {
    key: "max_worker_jobs",
    label: "Concurrent jobs",
    description: "How many jobs can run at the same time on this worker.",
    unit: "jobs",
  },
  max_queued_jobs: {
    key: "max_queued_jobs",
    label: "Queue capacity",
    description: "How many jobs can wait for the worker to pick them up.",
    unit: "jobs",
    min: 0,
  },
  prepare_timeout_seconds: {
    key: "prepare_timeout_seconds",
    label: "Preparation timeout",
    description:
      "Time to fetch source and dependencies before analysis begins.",
    unit: "seconds",
  },
  job_timeout_seconds: {
    key: "job_timeout_seconds",
    label: "Job timeout",
    description: "How long one analysis can run before it stops.",
    unit: "seconds",
  },
  workspace_idle_ttl_seconds: {
    key: "workspace_idle_ttl_seconds",
    label: "Idle retention",
    description: "Remove the workspace after this much time without activity.",
    unit: "seconds",
  },
  workspace_max_lifetime_seconds: {
    key: "workspace_max_lifetime_seconds",
    label: "Maximum lifetime",
    description:
      "Remove the workspace after this much time, even if it’s still active.",
    unit: "seconds",
  },
  session_max_bytes: {
    key: "session_max_bytes",
    label: "Session storage",
    description: "How much data one session can store on disk.",
    unit: "MB",
  },
  worker_max_bytes: {
    key: "worker_max_bytes",
    label: "Worker storage",
    description:
      "How much data this worker can store on disk across all sessions.",
    unit: "MB",
  },
  heartbeat_seconds: {
    key: "heartbeat_seconds",
    label: "Heartbeat interval",
    description: "How often the worker should check in.",
    unit: "seconds",
  },
  heartbeat_loss_seconds: {
    key: "heartbeat_loss_seconds",
    label: "Heartbeat loss window",
    description:
      "How long to wait for a check-in before marking the worker as lost.",
    unit: "seconds",
  },
  output_max_bytes: {
    key: "output_max_bytes",
    label: "Raw output limit",
    description: "Maximum captured worker output per job.",
    unit: "MB",
  },
  report_markdown_max_bytes: {
    key: "report_markdown_max_bytes",
    label: "Report limit",
    description: "Maximum stored Markdown report size.",
    unit: "MB",
  },
};

export const LIMIT_GROUPS: readonly LimitGroup[] = [
  {
    title: "Throughput",
    description:
      "Bound concurrent work and the backlog admitted by the worker.",
    icon: Gauge,
    fields: [
      WORKER_LIMIT_FIELDS.max_worker_jobs,
      WORKER_LIMIT_FIELDS.max_queued_jobs,
      WORKER_LIMIT_FIELDS.prepare_timeout_seconds,
      WORKER_LIMIT_FIELDS.job_timeout_seconds,
    ],
  },
  {
    title: "Workspace lifecycle",
    description:
      "Choose how long to keep workspaces and how much disk space they can use.",
    icon: HardDrive,
    fields: [
      WORKER_LIMIT_FIELDS.workspace_idle_ttl_seconds,
      WORKER_LIMIT_FIELDS.workspace_max_lifetime_seconds,
      WORKER_LIMIT_FIELDS.session_max_bytes,
      WORKER_LIMIT_FIELDS.worker_max_bytes,
    ],
  },
  {
    title: "Health and artifacts",
    description:
      "Choose when to mark the worker as offline and how much output to save.",
    icon: TimerReset,
    fields: [
      WORKER_LIMIT_FIELDS.heartbeat_seconds,
      WORKER_LIMIT_FIELDS.heartbeat_loss_seconds,
      WORKER_LIMIT_FIELDS.output_max_bytes,
      WORKER_LIMIT_FIELDS.report_markdown_max_bytes,
    ],
  },
];

export const EDITABLE_WORKER_LIMITS: readonly LimitDefinition<WorkerLimitKey>[] =
  LIMIT_GROUPS.flatMap((group) => group.fields);

const MATLAB_LIMIT_FIELDS: {
  [K in MatlabEditableLimitKey]: LimitDefinition<K>;
} = {
  startup_timeout_seconds: {
    key: "startup_timeout_seconds",
    label: "Startup timeout",
    description: "Maximum wait for the isolated MATLAB process to start.",
    unit: "seconds",
  },
  operation_timeout_seconds: {
    key: "operation_timeout_seconds",
    label: "Operation timeout",
    description: "Maximum wait for one MATLAB or Simulink operation.",
    unit: "seconds",
  },
  max_dependency_depth: {
    key: "max_dependency_depth",
    label: "Dependency depth",
    description: "How many levels of repository dependencies to follow.",
    unit: "levels",
    min: 0,
  },
  max_dependency_repositories: {
    key: "max_dependency_repositories",
    label: "Dependency repositories",
    description: "How many dependency repositories one analysis can download.",
    unit: "repos",
    min: 0,
  },
  max_artifacts: {
    key: "max_artifacts",
    label: "Artifact count",
    description: "How many files the final output bundle can contain.",
    unit: "files",
  },
  max_artifact_bytes: {
    key: "max_artifact_bytes",
    label: "Artifact size",
    description: "How large one output file can be.",
    unit: "MB",
  },
  max_download_bytes: {
    key: "max_download_bytes",
    label: "Download budget",
    description: "How much data all dependency downloads can use together.",
    unit: "MB",
  },
  max_archive_bytes: {
    key: "max_archive_bytes",
    label: "Archive budget",
    description: "Maximum compressed dependency archive size.",
    unit: "MB",
  },
  max_dependency_restarts: {
    key: "max_dependency_restarts",
    label: "Dependency restarts",
    description:
      "How many times MATLAB can restart after it finds dependencies.",
    unit: "restarts",
    min: 0,
  },
};

export const MATLAB_LIMITS: readonly LimitDefinition<MatlabEditableLimitKey>[] =
  [
    MATLAB_LIMIT_FIELDS.startup_timeout_seconds,
    MATLAB_LIMIT_FIELDS.operation_timeout_seconds,
    MATLAB_LIMIT_FIELDS.max_dependency_depth,
    MATLAB_LIMIT_FIELDS.max_dependency_repositories,
    MATLAB_LIMIT_FIELDS.max_artifacts,
    MATLAB_LIMIT_FIELDS.max_artifact_bytes,
    MATLAB_LIMIT_FIELDS.max_download_bytes,
    MATLAB_LIMIT_FIELDS.max_archive_bytes,
    MATLAB_LIMIT_FIELDS.max_dependency_restarts,
  ];

export function toSettingsDraft(saved: EngineSettings): SettingsFormDraft {
  return {
    default_engine: saved.default_engine,
    override_model: analysisModelValue(saved.model_override),
    native_max_tokens: String(saved.native_limits.max_tokens),
    native_max_tool_calls: String(saved.native_limits.max_tool_calls),
    copilot: {
      enabled: saved.copilot.enabled,
      allowed_models: [...saved.copilot.allowed_models],
      allowed_github_hosts: [...saved.copilot.allowed_github_hosts],
      default_model: saved.copilot.default_model,
      max_tokens: String(saved.copilot.max_tokens),
      max_tool_calls: String(saved.copilot.max_tool_calls),
    },
    matlab: {
      enabled: saved.matlab.enabled,
      dependency_server_ids: saved.matlab.dependency_server_ids.join(", "),
      limits: {
        startup_timeout_seconds: formatLimit(
          MATLAB_LIMIT_FIELDS.startup_timeout_seconds,
          saved.matlab.limits.startup_timeout_seconds
        ),
        operation_timeout_seconds: formatLimit(
          MATLAB_LIMIT_FIELDS.operation_timeout_seconds,
          saved.matlab.limits.operation_timeout_seconds
        ),
        max_dependency_depth: formatLimit(
          MATLAB_LIMIT_FIELDS.max_dependency_depth,
          saved.matlab.limits.max_dependency_depth
        ),
        max_dependency_repositories: formatLimit(
          MATLAB_LIMIT_FIELDS.max_dependency_repositories,
          saved.matlab.limits.max_dependency_repositories
        ),
        max_artifacts: formatLimit(
          MATLAB_LIMIT_FIELDS.max_artifacts,
          saved.matlab.limits.max_artifacts
        ),
        max_artifact_bytes: formatLimit(
          MATLAB_LIMIT_FIELDS.max_artifact_bytes,
          saved.matlab.limits.max_artifact_bytes
        ),
        max_download_bytes: formatLimit(
          MATLAB_LIMIT_FIELDS.max_download_bytes,
          saved.matlab.limits.max_download_bytes
        ),
        max_archive_bytes: formatLimit(
          MATLAB_LIMIT_FIELDS.max_archive_bytes,
          saved.matlab.limits.max_archive_bytes
        ),
        max_dependency_restarts: formatLimit(
          MATLAB_LIMIT_FIELDS.max_dependency_restarts,
          saved.matlab.limits.max_dependency_restarts
        ),
      },
    },
    limits: {
      max_worker_jobs: formatLimit(
        WORKER_LIMIT_FIELDS.max_worker_jobs,
        saved.limits.max_worker_jobs
      ),
      max_queued_jobs: formatLimit(
        WORKER_LIMIT_FIELDS.max_queued_jobs,
        saved.limits.max_queued_jobs
      ),
      prepare_timeout_seconds: formatLimit(
        WORKER_LIMIT_FIELDS.prepare_timeout_seconds,
        saved.limits.prepare_timeout_seconds
      ),
      job_timeout_seconds: formatLimit(
        WORKER_LIMIT_FIELDS.job_timeout_seconds,
        saved.limits.job_timeout_seconds
      ),
      workspace_idle_ttl_seconds: formatLimit(
        WORKER_LIMIT_FIELDS.workspace_idle_ttl_seconds,
        saved.limits.workspace_idle_ttl_seconds
      ),
      workspace_max_lifetime_seconds: formatLimit(
        WORKER_LIMIT_FIELDS.workspace_max_lifetime_seconds,
        saved.limits.workspace_max_lifetime_seconds
      ),
      session_max_bytes: formatLimit(
        WORKER_LIMIT_FIELDS.session_max_bytes,
        saved.limits.session_max_bytes
      ),
      worker_max_bytes: formatLimit(
        WORKER_LIMIT_FIELDS.worker_max_bytes,
        saved.limits.worker_max_bytes
      ),
      heartbeat_seconds: formatLimit(
        WORKER_LIMIT_FIELDS.heartbeat_seconds,
        saved.limits.heartbeat_seconds
      ),
      heartbeat_loss_seconds: formatLimit(
        WORKER_LIMIT_FIELDS.heartbeat_loss_seconds,
        saved.limits.heartbeat_loss_seconds
      ),
      output_max_bytes: formatLimit(
        WORKER_LIMIT_FIELDS.output_max_bytes,
        saved.limits.output_max_bytes
      ),
      report_markdown_max_bytes: formatLimit(
        WORKER_LIMIT_FIELDS.report_markdown_max_bytes,
        saved.limits.report_markdown_max_bytes
      ),
    },
  };
}

export function parseSettingsDraft(
  draft: SettingsFormDraft,
  saved: EngineSettings,
  selectedOverride: TierModelEntry | undefined
): EngineSettings {
  const limits: AnalysisLimits = { ...saved.limits };
  for (const field of EDITABLE_WORKER_LIMITS) {
    limits[field.key] = parseLimit(
      field,
      draft.limits[field.key],
      saved.limits[field.key]
    );
  }

  const matlabLimits: MatlabSettings["limits"] = { ...saved.matlab.limits };
  for (const field of MATLAB_LIMITS) {
    matlabLimits[field.key] = parseLimit(
      field,
      draft.matlab.limits[field.key],
      saved.matlab.limits[field.key]
    );
  }

  return {
    ...saved,
    default_engine: draft.default_engine,
    limits,
    copilot: {
      enabled: draft.copilot.enabled,
      allowed_models: [...draft.copilot.allowed_models],
      allowed_github_hosts: [...draft.copilot.allowed_github_hosts],
      default_model: draft.copilot.default_model,
      max_tokens: parseNonNegativeInteger(draft.copilot.max_tokens),
      max_tool_calls: parseNonNegativeInteger(draft.copilot.max_tool_calls),
    },
    native_limits: {
      max_tokens: parseNonNegativeInteger(draft.native_max_tokens),
      max_tool_calls: parseNonNegativeInteger(draft.native_max_tool_calls),
    },
    model_override: selectedOverride ?? null,
    matlab: {
      enabled: draft.matlab.enabled,
      dependency_server_ids: draft.matlab.dependency_server_ids
        .split(",")
        .map((serverId) => serverId.trim())
        .filter(Boolean),
      limits: matlabLimits,
    },
  };
}

export function isSettingsDraftDirty(
  draft: SettingsFormDraft,
  saved: EngineSettings
): boolean {
  return (
    EDITABLE_WORKER_LIMITS.some(
      (field) =>
        draft.limits[field.key] !== formatLimit(field, saved.limits[field.key])
    ) ||
    draft.native_max_tokens !== String(saved.native_limits.max_tokens) ||
    draft.native_max_tool_calls !==
      String(saved.native_limits.max_tool_calls) ||
    draft.override_model !== analysisModelValue(saved.model_override) ||
    draft.default_engine !== saved.default_engine ||
    draft.copilot.enabled !== saved.copilot.enabled ||
    JSON.stringify(draft.copilot.allowed_github_hosts) !==
      JSON.stringify(saved.copilot.allowed_github_hosts) ||
    JSON.stringify(draft.copilot.allowed_models) !==
      JSON.stringify(saved.copilot.allowed_models) ||
    draft.copilot.default_model !== saved.copilot.default_model ||
    draft.copilot.max_tokens !== String(saved.copilot.max_tokens) ||
    draft.copilot.max_tool_calls !== String(saved.copilot.max_tool_calls) ||
    draft.matlab.enabled !== saved.matlab.enabled ||
    draft.matlab.dependency_server_ids !==
      saved.matlab.dependency_server_ids.join(", ") ||
    MATLAB_LIMITS.some(
      (field) =>
        draft.matlab.limits[field.key] !==
        formatLimit(field, saved.matlab.limits[field.key])
    )
  );
}

export function extractSettingsFieldErrors(
  issues: readonly {
    path: readonly PropertyKey[];
    code: string;
    message: string;
  }[]
): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const issue of issues) {
    const [section, group, name] = issue.path.map(String);
    const key =
      section === "limits"
        ? group
        : section === "native_limits"
          ? group === "max_tokens"
            ? "native-tokens"
            : "native-tools"
          : section === "matlab" && group === "limits"
            ? `matlab-${name}`
            : section === "matlab" && group === "dependency_server_ids"
              ? "matlab-dependency-servers"
              : issue.path.join("-");
    errors[key] ??=
      issue.code === "invalid_type"
        ? key.endsWith("_bytes")
          ? "Enter a whole number of MB."
          : "Enter a whole number."
        : issue.message;
  }
  return errors;
}
