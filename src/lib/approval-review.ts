import type {
  ActionRequest,
  HumanDecisionType,
  ReviewConfig,
} from "@/app/types/types";

export interface ApprovalInterrupt {
  id?: string;
  value?: unknown;
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function stableJson(value: unknown): string {
  return JSON.stringify(value, (_key, item) =>
    record(item)
      ? Object.fromEntries(
          Object.entries(item).sort(([a], [b]) => a.localeCompare(b))
        )
      : item
  );
}

/** Collapse only matching SDK aliases. Never rewrite keys inside tool arguments. */
function normalizeReview(value: unknown) {
  if (!record(value)) return { value, conflict: false };
  let conflict = false;
  function merge(
    source: Record<string, unknown>,
    field: string,
    alias: string
  ) {
    if (!(alias in source)) return;
    if (
      source[field] !== undefined &&
      source[field] !== source[alias] &&
      stableJson(source[field]) !== stableJson(source[alias])
    ) {
      conflict = true;
      return;
    }
    source[field] = source[alias];
    delete source[alias];
  }
  const normalized = { ...value };
  for (const key of [
    "action_requests",
    "actionRequests",
    "review_configs",
    "reviewConfigs",
  ]) {
    const items = normalized[key];
    if (!Array.isArray(items)) continue;
    normalized[key] = items.map((item) => {
      if (!record(item)) return item;
      const copy = { ...item };
      if (key === "action_requests" || key === "actionRequests") {
        merge(copy, "name", "action_name");
      } else {
        merge(copy, "action_name", "actionName");
        merge(copy, "allowed_decisions", "allowedDecisions");
      }
      return copy;
    });
  }
  merge(normalized, "action_requests", "actionRequests");
  merge(normalized, "review_configs", "reviewConfigs");
  return { value: normalized, conflict };
}

/** Stable identity for a review as it moves between streamed and saved snapshots. */
export function approvalReviewKey(interrupt: ApprovalInterrupt): string {
  return stableJson([interrupt.id, normalizeReview(interrupt.value).value]);
}

function isAction(value: unknown): value is ActionRequest {
  return (
    record(value) &&
    typeof value.name === "string" &&
    !!value.name.trim() &&
    record(value.args) &&
    (value.description == null || typeof value.description === "string")
  );
}

function isDecision(value: unknown): value is HumanDecisionType {
  return value === "approve" || value === "reject" || value === "edit";
}

interface ToolReview {
  id: string;
  actions: ActionRequest[];
  configs: (ReviewConfig | undefined)[];
}

/** Use the same ordered permissions for rendering and automatic decisions. */
export function toolReview(
  item: ApprovalInterrupt
): ToolReview | "invalid" | "unavailable" {
  const { id } = item;
  const { value, conflict } = normalizeReview(item.value);
  if (
    typeof id !== "string" ||
    !id ||
    conflict ||
    !record(value) ||
    !record(item.value) ||
    !Array.isArray(item.value.action_requests) ||
    !item.value.action_requests.length ||
    !item.value.action_requests.every(isAction)
  ) {
    return "invalid";
  }
  const actions = item.value.action_requests;
  const rules = value.review_configs;
  // Older checkpoints omit the list. An explicit list must cover every action.
  if (rules === undefined)
    return { id, actions, configs: actions.map(() => undefined) };
  if (!Array.isArray(rules)) return "invalid";
  const parsed: ReviewConfig[] = [];
  for (const rule of rules) {
    if (
      !record(rule) ||
      typeof rule.action_name !== "string" ||
      !rule.action_name.trim()
    )
      return "invalid";
    const allowed = rule.allowed_decisions;
    if (allowed === undefined) {
      parsed.push({ actionName: rule.action_name });
    } else {
      if (!Array.isArray(allowed)) return "unavailable";
      const allowedDecisions = allowed.filter(isDecision);
      if (!allowedDecisions.length) return "unavailable";
      parsed.push({ actionName: rule.action_name, allowedDecisions });
    }
  }
  if (
    parsed.length === actions.length &&
    parsed.every((rule, index) => rule.actionName === actions[index].name)
  ) {
    return { id, actions, configs: parsed };
  }
  // Without positional correspondence, intersect all rules for a tool.
  const byName = new Map<string, ReviewConfig>();
  for (const rule of parsed) {
    const previous = byName.get(rule.actionName)?.allowedDecisions;
    if (previous) {
      const allowed = rule.allowedDecisions ?? previous;
      const shared = allowed.filter((decision) => previous.includes(decision));
      if (!shared.length) return "unavailable";
      byName.set(rule.actionName, { ...rule, allowedDecisions: shared });
    } else {
      byName.set(rule.actionName, rule);
    }
  }
  const configs = actions.map(({ name }) => byName.get(name));
  return configs.every(Boolean) ? { id, actions, configs } : "invalid";
}
