import { apiFetch, extractErrorMessage } from "@/lib/auth";

export const requestLabels = {
  usage_reset: "Weekly usage reset",
  token_limit_increase: "Token limit increase",
  call_limit_increase: "Model call limit increase",
  cost_limit_increase: "Model cost limit increase",
  developer_access: "Developer access",
  scope_access: "Knowledge scope access",
  model_access: "Model access",
  tool_access: "Tool access",
  usage_discrepancy_report: "Incorrect usage report",
  missing_data_source_report: "Missing data source report",
  account_deletion: "Account deletion",
} as const;

export function requestDate(date: string) {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(date));
}

export type AccountRequestType = keyof typeof requestLabels;
export const requestGroups = {
  Quotas: [
    "usage_reset",
    "token_limit_increase",
    "call_limit_increase",
    "cost_limit_increase",
  ],
  Access: ["scope_access", "model_access", "tool_access", "developer_access"],
  Reports: ["usage_discrepancy_report", "missing_data_source_report"],
  Account: ["account_deletion"],
} as const satisfies Record<string, readonly AccountRequestType[]>;

const quotaLabels = {
  token_limit_increase: "token",
  call_limit_increase: "model call",
  cost_limit_increase: "model cost",
} as const;
export type QuotaRequestType = keyof typeof quotaLabels;
export type TargetRequestType = "scope_access" | "model_access" | "tool_access";
export type ScopeAccess = "read" | "write";
type ReportType = (typeof requestGroups.Reports)[number];
export const sourceSystems = {
  polarion: "Polarion",
  jira: "Jira",
  confluence: "Confluence",
  gerrit: "Gerrit",
  sharepoint: "SharePoint",
  library: "Library",
  other: "Other",
} as const;
type SourceSystem = keyof typeof sourceSystems;

export function isQuotaRequest(
  type: AccountRequestType
): type is QuotaRequestType {
  return Object.hasOwn(quotaLabels, type);
}

export function isTargetRequest(
  type: AccountRequestType
): type is TargetRequestType {
  return (
    type === "scope_access" || type === "model_access" || type === "tool_access"
  );
}

export function isReport(type: AccountRequestType): type is ReportType {
  return (
    type === "usage_discrepancy_report" || type === "missing_data_source_report"
  );
}

/** Whether the server reports every pending slot for this request type as used. */
export function pendingCapReached(option: AccountRequestOption) {
  return !option.available && option.pending_cap != null;
}

/** Whether a request option leads anywhere: a form, a pending request, or the cap notice. */
export function canOpenRequest(option: AccountRequestOption) {
  return (
    option.available || !!option.pending_request_id || pendingCapReached(option)
  );
}

export function quotaLabel(type: QuotaRequestType) {
  return quotaLabels[type];
}

const microsPerDollar = BigInt(1_000_000);

export function quotaAmountInput(type: QuotaRequestType, value: number) {
  if (type !== "cost_limit_increase") return String(value);
  const micros = BigInt(value);
  const dollars = micros / microsPerDollar;
  const decimals = String(micros % microsPerDollar)
    .padStart(6, "0")
    .replace(/0+$/, "");
  return `${dollars}.${decimals.padEnd(2, "0")}`;
}

export function parseQuotaAmount(type: QuotaRequestType, input: string) {
  const value = input.trim();
  if (value.length > 30) return NaN;
  if (type === "cost_limit_increase") {
    if (!/^(?:\d+(?:\.\d{0,6})?|\.\d{1,6})$/.test(value)) return NaN;
    const [dollars, fraction = ""] = value.split(".");
    const micros =
      BigInt(dollars || "0") * microsPerDollar +
      BigInt(fraction.padEnd(6, "0"));
    return micros <= Number.MAX_SAFE_INTEGER ? Number(micros) : NaN;
  }
  return /^\d+$/.test(value) ? Number(value) : NaN;
}

export function formatQuotaAmount(type: QuotaRequestType, value: number) {
  if (type === "cost_limit_increase")
    return `US$${quotaAmountInput(type, value)}`;
  return `${value.toLocaleString()} ${type === "token_limit_increase" ? "weighted tokens" : "calls"}`;
}
export type AccountRequestStatus =
  "pending" | "fulfilled" | "declined" | "withdrawn" | "closed";

export type CreateAccountRequest =
  | { type: "usage_reset" | "developer_access"; reason: string }
  | { type: QuotaRequestType; reason: string; requested_limit: number }
  | {
      type: "scope_access";
      reason: string;
      scope_type: string;
      scope_id: string;
      requested_access: ScopeAccess;
    }
  | { type: "model_access"; reason: string; provider: string; model: string }
  | { type: "tool_access"; reason: string; tool_id: string }
  | { type: "usage_discrepancy_report"; reason: string; thread_id?: string }
  | {
      type: "missing_data_source_report";
      reason: string;
      source_system: SourceSystem;
      source_identifier: string;
    }
  | { type: "account_deletion"; current_password: string };

type AccountRequestResult =
  | { type: "usage_reset"; cycle_end: string | null }
  | { type: QuotaRequestType; approved_limit: number; expires_at: string }
  | { type: "scope_access"; approved_access: ScopeAccess }
  | {
      type: "model_access";
      provider: string;
      model: string;
      expires_at: string | null;
    }
  | { type: "tool_access"; tool_id: string; expires_at: string | null }
  | { type: ReportType; resolution_note?: string | null }
  | { type: "developer_access"; role: "developer" }
  | { type: "account_deletion" };

export interface RequestUsage {
  cycle_start?: string | null;
  cycle_end?: string | null;
  token_limit?: number | null;
  used?: number | null;
  calls_used?: number | null;
  calls_limit?: number | null;
  cost_used_micros?: number | null;
  cost_limit_micros?: number | null;
  reset_generation?: number;
}

type RequestDetails =
  | {
      type: "scope_access";
      scope_type: string;
      scope_id: string;
      scope_display_name: string | null;
      requested_access: ScopeAccess;
    }
  | {
      type: "model_access";
      provider: string;
      model: string;
      display_name?: string;
    }
  | { type: "tool_access"; tool_id: string; display_name?: string }
  | {
      type: "usage_discrepancy_report";
      thread_id?: string | null;
      usage_snapshot: RequestUsage;
    }
  | {
      type: "missing_data_source_report";
      source_system: SourceSystem;
      source_identifier: string;
    };

export interface AccountRequest {
  id: string;
  type: AccountRequestType;
  status: AccountRequestStatus;
  reason: string | null;
  requested_limit: number | null;
  created_at: string;
  updated_at: string;
  decided_at: string | null;
  decision_reason: string | null;
  result: AccountRequestResult | null;
  details?: RequestDetails | null;
}

export interface AccountRequestOption {
  type: AccountRequestType;
  available: boolean;
  disabled_reason: string | null;
  pending_request_id: string | null;
  current_limit: number | null;
  cycle_end: string | null;
  developer_capabilities?: string[];
  pending_count?: number | null;
  pending_cap?: number | null;
  has_requestable_targets?: boolean | null;
}

interface TargetBase {
  display_name: string | null;
  pending_request_id: string | null;
}
export type ScopeTarget = TargetBase & {
  scope_type: string;
  scope_id: string;
  current_access: "none" | ScopeAccess;
};
export type ModelTarget = TargetBase & { provider: string; model: string };
export type ToolTarget = TargetBase & {
  tool_id: string;
  available: boolean;
  unavailable_reason?: string | null;
};
type TargetCatalog =
  | { type: "scope_access"; targets: ScopeTarget[] }
  | { type: "model_access"; targets: ModelTarget[] }
  | { type: "tool_access"; targets: ToolTarget[] };

export interface AdminAccountRequest extends AccountRequest {
  account_id: string;
  username: string | null;
  role: string | null;
  decision_actor_id: string | null;
}

export interface AccountRequestReview extends RequestUsage {
  developer_capabilities?: string[];
  starts_cycle_on_approval?: boolean;
  unavailable_reason?: string | null;
  closes_if_applied?: boolean;
  scope_access?: {
    current_access: "none" | ScopeAccess;
    explicit_access: ScopeAccess | null;
    default_access: string;
  } | null;
}

export interface AdminAccountRequestDetail extends AdminAccountRequest {
  review_version: string;
  review: AccountRequestReview | null;
}

export type AccountRequestDecision =
  | {
      action: "approve";
      review_version: string;
      approved_limit?: number;
      approved_access?: ScopeAccess;
      expires_at?: string | null;
    }
  | { action: "resolve"; review_version: string; resolution_note: string }
  | { action: "decline"; reason: string }
  | {
      action: "fulfill";
      review_version: string;
      shared_ownership_confirmed: true;
    };

interface AccountRequestPage<T> {
  items: T[];
  next_cursor: string | null;
}

const userRequests = "/user/account-requests";
const adminRequests = "/admin/account-requests";

export class AccountRequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
    readonly requestId?: string,
    readonly currentRequest?: AccountRequest
  ) {
    super(message);
    this.name = "AccountRequestError";
  }
}

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await apiFetch(path, options);
  if (response.ok) return response.json() as Promise<T>;
  const body: { detail?: unknown } = await response.json().catch(() => ({}));
  const detail = body.detail as
    | { code?: string; request_id?: string; request?: AccountRequest }
    | undefined;
  throw new AccountRequestError(
    extractErrorMessage(body.detail, "The request could not be processed."),
    response.status,
    detail?.code,
    detail?.request_id,
    detail?.request
  );
}

function mutation(
  method: "POST" | "PATCH",
  input: object,
  key: string
): RequestInit {
  return {
    method,
    headers: { "Idempotency-Key": key },
    body: JSON.stringify(input),
  };
}

export async function getAccountRequestOptions(): Promise<
  AccountRequestOption[]
> {
  const result = await request<{ items: AccountRequestOption[] }>(
    "/user/account-request-options"
  );
  return result.items;
}

export function getAccountRequestTargets(type: TargetRequestType) {
  return request<TargetCatalog>(
    `/user/account-request-targets?${new URLSearchParams({ type })}`
  );
}

export function getAdminAccountRequestSummary() {
  return request<{
    pending_count: number;
    by_type: Partial<Record<AccountRequestType, number>>;
  }>(`${adminRequests}/summary`);
}

export function adminAccountRequestSummaryKey(userId: string) {
  return ["admin-account-requests-summary", userId] as const;
}

export function createAccountRequest(input: CreateAccountRequest, key: string) {
  return request<AccountRequest>(userRequests, mutation("POST", input, key));
}

export function listAccountRequests(cursor?: string) {
  const query = cursor ? `?cursor=${encodeURIComponent(cursor)}` : "";
  return request<AccountRequestPage<AccountRequest>>(`${userRequests}${query}`);
}

export function getAccountRequest(id: string) {
  return request<AccountRequest>(`${userRequests}/${encodeURIComponent(id)}`);
}

export function withdrawAccountRequest(id: string, key: string) {
  return request<AccountRequest>(
    `${userRequests}/${encodeURIComponent(id)}`,
    mutation("PATCH", { action: "withdraw" }, key)
  );
}

export function listAdminAccountRequests(
  status: "pending" | "history",
  type?: AccountRequestType,
  cursor?: string
) {
  const params = new URLSearchParams({ status });
  if (type) params.set("type", type);
  if (cursor) params.set("cursor", cursor);
  return request<AccountRequestPage<AdminAccountRequest>>(
    `${adminRequests}?${params}`
  );
}

export function getAdminAccountRequest(id: string) {
  return request<AdminAccountRequestDetail>(
    `${adminRequests}/${encodeURIComponent(id)}`
  );
}

export function decideAccountRequest(
  id: string,
  decision: AccountRequestDecision,
  key: string
) {
  return request<AdminAccountRequest>(
    `${adminRequests}/${encodeURIComponent(id)}`,
    mutation("PATCH", decision, key)
  );
}
