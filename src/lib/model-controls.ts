import type {
  EffectiveModelSelection,
  ModelControlDefaults,
  ModelEntry,
} from "./auth";

function fixedThinking(model: ModelEntry): false | null {
  return model.control_defaults?.length &&
    model.control_defaults.every((option) => option.thinking === false)
    ? false
    : null;
}

/** Find the catalog entry for a draft's exact provider and model. */
export function draftModelEntry(
  models: readonly ModelEntry[],
  draft: Pick<ModelDraft, "provider" | "model"> | null
): ModelEntry | null {
  return (
    models.find(
      (entry) =>
        entry.provider === draft?.provider && entry.model === draft.model
    ) ?? null
  );
}

/**
 * The draft as every surface may send it, with its cap held to the route limit.
 * Null when the model is unavailable or a stale setting needs a change first.
 */
export function savableDraft(
  models: readonly ModelEntry[],
  draft: ModelDraft | null
): ModelDraft | null {
  const entry = draftModelEntry(models, draft);
  if (!draft || !entry || savedControlIssue(entry, draft)) return null;
  return {
    ...draft,
    max_tokens: effectiveOutputCap(draft.max_tokens, entry.max_output_tokens),
  };
}

/** An unsupported saved cap can be repaired without changing valid reasoning. */
export function savedControlIssue(
  model: ModelEntry,
  draft: ModelDraft
): "reasoning" | "output" | null {
  if (
    (draft.effort != null && !model.efforts.includes(draft.effort)) ||
    (draft.thinking === true && !model.supports_thinking) ||
    (draft.thinking === false && requiresThinking(model, draft.effort))
  )
    return "reasoning";
  if (draft.max_tokens === 0 && model.supports_unlimited_output === false)
    return "output";
  return null;
}

/** Use server recommendations, with a conservative fallback for older servers. */
export function recommendedModelControls(
  model: ModelEntry
): ModelControlDefaults {
  const effort = model.supports_effort
    ? model.recommended_effort !== undefined
      ? model.recommended_effort
      : model.efforts.includes("medium")
        ? "medium"
        : (model.efforts[0] ?? null)
    : null;
  return {
    effort,
    thinking: model.supports_thinking
      ? requiresThinking(model, effort) || !!model.recommended_thinking
      : fixedThinking(model),
    max_tokens: model.recommended_max_tokens ?? 4096,
  };
}

/** A finite cap for a route that cannot run without one. */
export function requiredOutputCap(model: ModelEntry): number {
  return effectiveOutputCap(
    recommendedModelControls(model).max_tokens || 4096,
    model.max_output_tokens
  );
}

/** Resolve thinking restrictions and the matching cap in one control update. */
export function linkedModelControls(
  model: ModelEntry | null | undefined,
  controls: ModelControlDefaults
): ModelControlDefaults {
  if (!model) return controls;
  const thinking = !model.supports_thinking
    ? fixedThinking(model)
    : requiresThinking(model, controls.effort)
      ? true
      : (controls.thinking ?? !!model.recommended_thinking);
  const defaults = model.control_defaults?.find(
    (option) =>
      option.effort === controls.effort && option.thinking === thinking
  );
  return {
    ...controls,
    thinking,
    max_tokens: defaults?.max_tokens ?? controls.max_tokens,
  };
}

export const COMMON_OUTPUT_TOKEN_CAPS = [
  512, 1024, 2048, 4096, 8192, 16384, 24576, 32768, 49152, 65536,
] as const;

/** Sorted slider stops, retaining exact caps returned by the server. */
export function outputTokenStops(
  value: number,
  retained: readonly number[] = [],
  limit?: number
): number[] {
  const choices = [...COMMON_OUTPUT_TOKEN_CAPS, ...retained, value];
  if (limit != null) choices.push(limit);
  return [
    ...new Set(choices.filter((cap) => limit == null || cap <= limit)),
  ].sort((a, b) => a - b);
}

/** The editable per-user model configuration shared by every model control. */
export interface ModelDraft {
  provider: string;
  model: string;
  effort: string | null;
  thinking: boolean | null;
  max_tokens: number;
  task_budget?: number | null;
}

export function draftFromEffective(
  effective: EffectiveModelSelection
): ModelDraft {
  return {
    provider: effective.provider ?? "",
    model: effective.model ?? "",
    effort: effective.effort,
    thinking: effective.thinking,
    max_tokens: effective.max_tokens,
    task_budget: effective.task_budget ?? null,
  };
}

export function draftsEqual(
  a: ModelDraft | null,
  b: ModelDraft | null
): boolean {
  if (!a || !b) return a === b;
  return (
    a.provider === b.provider &&
    a.model === b.model &&
    (a.effort ?? null) === (b.effort ?? null) &&
    (a.thinking ?? null) === (b.thinking ?? null) &&
    a.max_tokens === b.max_tokens &&
    (a.task_budget ?? null) === (b.task_budget ?? null)
  );
}

/** Explain a route ceiling in every output control. */
export function outputLimitHint(limit: number): string {
  return `This route allows up to ${limit.toLocaleString("en-US")} tokens.`;
}

/** Clamp a saved output cap to a route ceiling while preserving Unlimited (0). */
export function effectiveOutputCap(
  maxTokens: number,
  limit?: number | null
): number {
  if (maxTokens === 0) return 0;
  return limit != null ? Math.min(maxTokens, limit) : maxTokens;
}

/**
 * Apply one control change. Model, effort, or thinking changes re-link the
 * thinking restriction and its matching output cap; a cap-only change keeps
 * the user's value but still forces required thinking on. Any change replaces
 * Unlimited on a route that needs a cap, so the edit can be saved.
 */
export function nextModelDraft(
  models: readonly ModelEntry[],
  current: ModelDraft,
  patch: Partial<ModelDraft>
): ModelDraft {
  const next = { ...current, ...patch };
  const entry = draftModelEntry(models, next);
  const reasoningChanged =
    next.provider !== current.provider ||
    next.model !== current.model ||
    next.effort !== current.effort ||
    next.thinking !== current.thinking;
  if (reasoningChanged) {
    Object.assign(next, linkedModelControls(entry, next));
    if (
      current.max_tokens === 0 &&
      patch.max_tokens === undefined &&
      entry?.supports_unlimited_output !== false
    ) {
      next.max_tokens = 0;
    }
  } else if (requiresThinking(entry, next.effort)) {
    next.thinking = true;
  }
  next.max_tokens =
    entry?.supports_unlimited_output === false && next.max_tokens === 0
      ? requiredOutputCap(entry)
      : effectiveOutputCap(next.max_tokens, entry?.max_output_tokens);
  return next;
}

/** Switch models, starting from the new model's recommended controls. */
export function switchModelDraft(
  models: readonly ModelEntry[],
  current: ModelDraft,
  entry: ModelEntry
): ModelDraft {
  return nextModelDraft(models, current, {
    provider: entry.provider,
    model: entry.model,
    task_budget: null,
    ...recommendedModelControls(entry),
  });
}

/** The neighbouring slider stop, or the same value at either end. */
export function stepOutputTokenCap(
  value: number,
  direction: 1 | -1,
  limit?: number
): number {
  const stops = outputTokenStops(value, [], limit);
  const index = stops.indexOf(Math.min(value, limit ?? value)) + direction;
  return stops[Math.min(Math.max(index, 0), stops.length - 1)];
}

/** Compact cap label for tight toolbars: 512, 4K, 12.1K. */
export function formatTokenCap(value: number): string {
  if (value === 0) return "Unlimited";
  if (value < 1024) return String(value);
  const k = value / 1024;
  return `${Number.isInteger(k) ? k : Number(k.toFixed(1))}K`;
}

/** Whether the chosen effort requires adaptive thinking for this model. */
export function requiresThinking(
  model: ModelEntry | null | undefined,
  effort: string | null
): boolean {
  if (!model?.supports_thinking) return false;
  return (
    model.thinking_required ||
    (model.disabled_thinking_efforts !== undefined &&
      !model.disabled_thinking_efforts.includes(effort ?? "high"))
  );
}
