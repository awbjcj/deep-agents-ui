import type { ProcessedMessage } from "@/app/hooks/internal/conversationProjection";
import type { ToolCall } from "@/app/types/types";
import type { AnalysisJobView } from "@/lib/code-analysis";
import { scmToolMarkdown } from "@/lib/scm-tool-result";

export type CodeAnalysisToolCall = Pick<ToolCall, "name" | "args" | "result">;

export const EMPTY_JOB_GROUPS: ReadonlyMap<string, AnalysisJobView[]> =
  new Map();

const toolCallJobIdCache = new WeakMap<object, string | null>();

function parseCodeAnalysisJobId(
  name: string,
  result: unknown,
  args: Record<string, unknown>
): string | null {
  if (
    !name.includes("code_analysis") &&
    name !== "analyze_code_workspace" &&
    name !== "prepare_code_workspace"
  )
    return null;
  if (
    name === "get_code_analysis_job" &&
    scmToolMarkdown(name, result) &&
    typeof args.job_id === "string" &&
    args.job_id.trim()
  )
    return args.job_id;
  const value =
    typeof result === "string"
      ? (() => {
          try {
            return JSON.parse(result);
          } catch {
            return null;
          }
        })()
      : result;
  const jobId =
    value && typeof value === "object"
      ? (value as { job_id?: unknown }).job_id
      : null;
  return typeof jobId === "string" && jobId.trim() ? jobId : null;
}

export function codeAnalysisJobId(
  toolCall: CodeAnalysisToolCall
): string | null;
export function codeAnalysisJobId(
  name: string,
  result: unknown,
  args: Record<string, unknown>
): string | null;
export function codeAnalysisJobId(
  toolCallOrName: CodeAnalysisToolCall | string,
  result?: unknown,
  args?: Record<string, unknown>
): string | null {
  if (typeof toolCallOrName !== "string") {
    if (toolCallJobIdCache.has(toolCallOrName)) {
      return toolCallJobIdCache.get(toolCallOrName) ?? null;
    }
    const id = parseCodeAnalysisJobId(
      toolCallOrName.name,
      toolCallOrName.result,
      toolCallOrName.args
    );
    toolCallJobIdCache.set(toolCallOrName, id);
    return id;
  }
  return parseCodeAnalysisJobId(toolCallOrName, result, args ?? {});
}

export function groupAnalysisJobs(
  processedMessages: readonly Pick<
    ProcessedMessage,
    "stableKey" | "toolCalls"
  >[],
  jobs: AnalysisJobView[],
  anchors: ReadonlyMap<string, string>
): ReadonlyMap<string, AnalysisJobView[]> {
  if (!jobs.length) return EMPTY_JOB_GROUPS;
  const groups = new Map<string, AnalysisJobView[]>();
  const origins = new Map<string, string>();
  const keys = new Set<string>();
  for (const { stableKey, toolCalls } of processedMessages) {
    keys.add(stableKey);
    for (const call of toolCalls) {
      const id = codeAnalysisJobId(call);
      if (id && !origins.has(id)) origins.set(id, stableKey);
    }
  }
  for (const job of jobs) {
    const origin = origins.get(job.job_id) ?? anchors.get(job.job_id) ?? "";
    const key = keys.has(origin) ? origin : "";
    const group = groups.get(key);
    if (group) group.push(job);
    else groups.set(key, [job]);
  }
  return groups;
}
