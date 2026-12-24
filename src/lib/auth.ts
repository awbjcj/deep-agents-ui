import {
  readBrowserStorage,
  removeBrowserStorage,
  writeBrowserStorage,
} from "@/lib/browserStorage";
import type {
  SourceImagePolicy,
  SourceImagePolicyMap,
  SourceImagePolicyResponse,
  SourceImageSource,
} from "@/lib/source-images";
import { agentAccessFlags } from "@/lib/agent-access";

export type Role = "user" | "developer" | "admin";

export interface AuthUser {
  user_id: string;
  username: string;
  role: Role;
  email?: string | null;
  access_token: string;
  /** Restricted-assistant access from the last profile refresh; absent until then. */
  can_use_task_agent?: boolean;
  can_use_code_analyzer?: boolean;
}

const AUTH_KEY = "deep-agent-auth";
export { AUTH_KEY };
export const AUTH_CLEARED_EVENT = "deep-agent-auth-cleared";

function base64UrlDecode(str: string): string {
  // Replace base64url chars with standard base64 equivalents
  let base64 = str.replace(/-/g, "+").replace(/_/g, "/");
  // Pad to a multiple of 4
  const pad = base64.length % 4;
  if (pad) {
    base64 += "=".repeat(4 - pad);
  }
  return atob(base64);
}

function isTokenExpired(token: string): boolean {
  try {
    const parts = token.split(".");
    if (parts.length < 2 || !parts[1]) return true;
    const payload = JSON.parse(base64UrlDecode(parts[1]));
    if (!payload.exp) return false;
    // Expired if current time is past the exp claim (with 60s buffer)
    return Date.now() >= (payload.exp - 60) * 1000;
  } catch {
    return true;
  }
}

export function getAuthUser(): AuthUser | null {
  if (typeof window === "undefined") return null;
  const stored = readBrowserStorage(AUTH_KEY);
  if (!stored) return null;
  try {
    const user: AuthUser = JSON.parse(stored);
    if (user.access_token && isTokenExpired(user.access_token)) {
      clearAuthUser();
      return null;
    }
    return user;
  } catch {
    return null;
  }
}

export function saveAuthUser(user: AuthUser): void {
  if (typeof window === "undefined") return;
  writeBrowserStorage(AUTH_KEY, JSON.stringify(user));
}

export function clearAuthUser(): void {
  if (typeof window === "undefined") return;
  removeBrowserStorage(AUTH_KEY);
  // Native storage events only fire in other tabs. Use a dedicated same-window
  // event so 401 responses update AuthProvider even when StorageEvent cannot be
  // constructed in a restricted browser context.
  try {
    window.dispatchEvent(new Event(AUTH_CLEARED_EVENT));
  } catch {
    // AuthProvider's explicit logout path still clears its own state.
  }
}

const API_BASE = "/api";

export async function apiFetch(
  path: string,
  options: RequestInit = {}
): Promise<Response> {
  const user = getAuthUser();
  const headers: Record<string, string> = {
    ...(options.headers as Record<string, string>),
  };
  // The browser must supply multipart boundaries for FormData. Setting the
  // JSON content type here makes otherwise-valid file uploads unparsable.
  if (typeof FormData === "undefined" || !(options.body instanceof FormData)) {
    headers["Content-Type"] ??= "application/json";
  }
  if (user?.access_token) {
    headers["Authorization"] = `Bearer ${user.access_token}`;
  }
  const res = await fetch(`${API_BASE}${path}`, { ...options, headers });
  if (
    res.status === 401 &&
    !path.startsWith("/auth/") &&
    user?.access_token &&
    getAuthUser()?.access_token === user.access_token
  ) {
    clearAuthUser();
  }
  return res;
}

export function extractErrorMessage(detail: unknown, fallback: string): string {
  if (typeof detail === "string") return detail;
  if (
    detail &&
    typeof detail === "object" &&
    typeof (detail as { message?: unknown }).message === "string"
  ) {
    return (detail as { message: string }).message;
  }
  if (Array.isArray(detail) && detail.length > 0) {
    // FastAPI Pydantic validation error format: [{loc, msg, type}]
    return detail.map((e: { msg?: string }) => e.msg || String(e)).join("; ");
  }
  return fallback;
}

export interface RegisterInitResponse {
  pending_registration_id: string;
  email: string;
  expires_in_minutes: number;
}

export async function apiRegisterInit(payload: {
  username: string;
  email: string;
  password: string;
  invitation_code?: string | null;
}): Promise<RegisterInitResponse> {
  const res = await apiFetch("/auth/register/init", {
    method: "POST",
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(extractErrorMessage(data.detail, "Registration failed"));
  }
  return res.json();
}

export interface RegistrationPolicy {
  require_invitation_code: boolean;
}

export async function apiGetRegistrationPolicy(): Promise<RegistrationPolicy> {
  const res = await apiFetch("/auth/registration-policy");
  if (!res.ok) {
    throw new Error("Failed to fetch registration policy");
  }
  return res.json();
}

export async function apiRegisterVerify(payload: {
  pending_registration_id: string;
  verification_code: string;
}): Promise<AuthUser> {
  const res = await apiFetch("/auth/register/verify", {
    method: "POST",
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(extractErrorMessage(data.detail, "Verification failed"));
  }
  const data = await res.json();
  const user: AuthUser = {
    user_id: data.user_id,
    username: data.username,
    role: data.role,
    email: data.email,
    access_token: data.access_token,
  };
  saveAuthUser(user);
  return user;
}

export async function apiForgotPassword(
  email: string
): Promise<{ sent: boolean }> {
  const res = await apiFetch("/auth/forgot-password", {
    method: "POST",
    body: JSON.stringify({ email }),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(
      extractErrorMessage(data.detail, "Could not send reset email")
    );
  }
  return res.json();
}

export async function apiConfirmPasswordReset(
  token: string,
  newPassword: string
): Promise<void> {
  const res = await apiFetch("/auth/password-reset-confirmations", {
    method: "POST",
    body: JSON.stringify({ token, new_password: newPassword }),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(
      extractErrorMessage(data.detail, "Could not reset your password.")
    );
  }
}

export async function apiRequestPasswordResetEmail(
  userId: string
): Promise<void> {
  // apiFetch reads the current session, which can change in another tab.
  if (getAuthUser()?.user_id !== userId) {
    throw new Error("Your account changed. Reload before requesting a link.");
  }
  const res = await apiFetch("/user/password-reset-emails", {
    method: "POST",
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(
      extractErrorMessage(data.detail, "Could not email a reset link.")
    );
  }
}

export async function apiLogin(
  username: string,
  password: string
): Promise<AuthUser> {
  const res = await apiFetch("/auth/login", {
    method: "POST",
    body: JSON.stringify({ username, password }),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(extractErrorMessage(data.detail, "Login failed"));
  }
  const data = await res.json();
  const user: AuthUser = {
    user_id: data.user_id,
    username: data.username,
    role: data.role,
    email: data.email,
    access_token: data.access_token,
  };
  saveAuthUser(user);
  return user;
}

export interface UserTokens {
  credential_revisions?: Record<string, string>;
  credential_expirations?: Record<string, string>;
  graph_api_token_preview: string;
  jira_api_token_preview: string;
  polarion_asux_api_token_preview: string;
  polarion_prod1_api_token_preview: string;
  confluence_api_token_preview: string;
  graph_api_token_updated_at: string;
  jira_api_token_updated_at: string;
  polarion_asux_api_token_updated_at: string;
  polarion_prod1_api_token_updated_at: string;
  confluence_api_token_updated_at: string;
  graph_api_token_time_gap: string;
  jira_api_token_time_gap: string;
  polarion_asux_api_token_time_gap: string;
  polarion_prod1_api_token_time_gap: string;
  confluence_api_token_time_gap: string;
}

export async function apiGetTokens(): Promise<UserTokens> {
  const res = await apiFetch("/user/tokens");
  if (!res.ok) {
    throw new Error("Failed to fetch tokens");
  }
  return res.json();
}

export interface UserNotification {
  id: number;
  code: string;
  severity: "info" | "warning" | "error";
  title: string;
  message: string;
  action_label: string | null;
  action_target: string | null;
  action_params: Record<string, string> | null;
  created_at: string;
  snoozed_until: string | null;
}

export interface TokenUpdateResponse extends UserTokens {
  cleared_notifications: UserNotification[];
}

export async function apiUpdateTokens(tokens: {
  graph_api_token?: string;
  jira_api_token?: string;
  polarion_asux_api_token?: string;
  polarion_prod1_api_token?: string;
  confluence_api_token?: string;
}): Promise<TokenUpdateResponse> {
  const res = await apiFetch("/user/tokens", {
    method: "PUT",
    body: JSON.stringify(tokens),
  });
  if (!res.ok) {
    throw new Error(
      await extractApiErrorMessage(res, "Failed to update tokens")
    );
  }
  return res.json();
}

// FastAPI returns either `{detail: "msg"}` (HTTPException) or
// `{detail: [{loc, msg, type, ...}]}` (422 validation). Flatten both into a
// single user-readable string so toasts surface the real cause instead of a
// generic "Failed to ..." line.
async function extractApiErrorMessage(
  res: Response,
  fallback: string
): Promise<string> {
  try {
    const body = await res.clone().json();
    const detail = body?.detail;
    if (typeof detail === "string") return detail;
    if (Array.isArray(detail)) {
      const parts = detail
        .map((e: { loc?: unknown[]; msg?: string }) => {
          const field = Array.isArray(e.loc) ? e.loc.slice(1).join(".") : "";
          return field ? `${field}: ${e.msg ?? ""}` : (e.msg ?? "");
        })
        .filter(Boolean);
      if (parts.length) return parts.join("; ");
    }
  } catch {
    // Body wasn't JSON — fall through.
  }
  return fallback;
}

// --- User Notifications ---

export async function apiListNotifications(): Promise<UserNotification[]> {
  const res = await apiFetch("/user/notifications", { cache: "no-store" });
  if (!res.ok) {
    throw new Error("Failed to fetch notifications");
  }
  return res.json();
}

export async function apiAcknowledgeNotification(id: number): Promise<void> {
  const res = await apiFetch(
    `/user/notifications/${encodeURIComponent(id)}/acknowledge`,
    {
      method: "POST",
    }
  );
  if (!res.ok) {
    throw new Error("Failed to acknowledge notification");
  }
}

export async function apiSnoozeNotification(
  id: number,
  hours = 1
): Promise<void> {
  const res = await apiFetch(
    `/user/notifications/${encodeURIComponent(id)}/snooze`,
    {
      method: "POST",
      body: JSON.stringify({ hours }),
    }
  );
  if (!res.ok) {
    throw new Error("Failed to snooze notification");
  }
}

// --- Role utilities ---

export function isAdmin(user: AuthUser | null): boolean {
  return user?.role === "admin";
}

// --- Profile ---

export interface UserProfile {
  user_id: string;
  username: string;
  role: Role;
  email?: string | null;
  has_graph_api_token: boolean;
  has_jira_api_token: boolean;
  /** Developer/admin enrolled in the orchestration rollout. */
  can_use_task_agent: boolean;
  /** Developer/admin. */
  can_use_code_analyzer: boolean;
  password_recovery_available?: boolean;
  email_verified_at?: string | null;
  email_change_available?: boolean;
  pending_email_change?: PendingEmailChange | null;
}

export interface PendingEmailChange {
  email: string;
  expires_at: string;
}

export interface VerifiedEmailChange {
  email: string;
  email_verified_at: string;
}

/** Fetch the caller's profile; access flags default to false on older servers. */
export async function apiGetProfile(
  signal?: AbortSignal
): Promise<UserProfile> {
  const res = await apiFetch("/user/profile", { signal });
  if (!res.ok) {
    throw new Error("Failed to fetch profile");
  }
  const profile = (await res.json()) as UserProfile;
  return { ...profile, ...agentAccessFlags(profile) };
}

/** An email-change failure carrying the server's machine-readable code. */
export class EmailChangeError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string
  ) {
    super(message);
    this.name = "EmailChangeError";
  }
}

async function emailChangeRequest(path: string, options: RequestInit) {
  const response = await apiFetch("/user/email-change" + path, options);
  if (response.ok) return response;
  const { detail } = await response.json().catch(() => ({}));
  throw new EmailChangeError(
    extractErrorMessage(
      detail,
      response.status === 429
        ? "Too many attempts. Wait a moment and try again."
        : "Could not update your email. Try again."
    ),
    response.status,
    typeof detail?.code === "string" ? detail.code : undefined
  );
}

export async function apiStartEmailChange(payload: {
  new_email: string;
  current_password: string;
}): Promise<PendingEmailChange> {
  const response = await emailChangeRequest("/init", {
    method: "POST",
    body: JSON.stringify(payload),
  });
  return response.json();
}

export async function apiVerifyEmailChange(
  verification_code: string
): Promise<VerifiedEmailChange> {
  const response = await emailChangeRequest("/verify", {
    method: "POST",
    body: JSON.stringify({ verification_code }),
  });
  return response.json();
}

export async function apiCancelEmailChange() {
  await emailChangeRequest("", { method: "DELETE" });
}

// --- Admin: user management ---

export interface AdminUser {
  user_id: string;
  username: string;
  role: Role;
  active_grant_count?: number;
}

interface UserGrant {
  expires_at: string | null;
  granted_by: string | null;
  granted_at: string;
}

export interface AdminUserGrants {
  models: (UserGrant & TierModelEntry)[];
  tools: (UserGrant & { tool_id: string })[];
}

function adminUserPath(userId: string) {
  return "/admin/users/" + encodeURIComponent(userId);
}

async function adminGrantRequest(path: string, method: "GET" | "DELETE") {
  const response = await apiFetch(path, { method });
  if (response.ok) return response;
  const { detail } = await response.json().catch(() => ({}));
  throw new Error(
    extractErrorMessage(
      detail,
      method === "GET"
        ? "Could not load grants."
        : "Could not revoke the grant."
    )
  );
}

export async function apiListUserGrants(
  userId: string
): Promise<AdminUserGrants> {
  const response = await adminGrantRequest(
    adminUserPath(userId) + "/grants",
    "GET"
  );
  return response.json();
}

export async function apiRevokeUserModelGrant(
  userId: string,
  provider: string,
  model: string
) {
  const query = new URLSearchParams({ provider, model });
  await adminGrantRequest(
    adminUserPath(userId) + "/model-grants?" + query,
    "DELETE"
  );
}

export async function apiRevokeUserToolGrant(userId: string, toolId: string) {
  await adminGrantRequest(
    adminUserPath(userId) + "/tool-grants/" + encodeURIComponent(toolId),
    "DELETE"
  );
}

export async function apiListUsers(signal?: AbortSignal): Promise<AdminUser[]> {
  const res = await apiFetch("/admin/users", { signal });
  if (!res.ok) {
    throw new Error("Failed to fetch users");
  }
  const data: { users: AdminUser[] } = await res.json();
  return data.users;
}

export async function apiUpdateUserRole(
  userId: string,
  role: Role
): Promise<AdminUser> {
  const res = await apiFetch(
    `/admin/users/${encodeURIComponent(userId)}/role`,
    {
      method: "PUT",
      body: JSON.stringify({ role }),
    }
  );
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(
      (data as { detail?: string }).detail || "Failed to update role"
    );
  }
  return res.json();
}

// --- Admin: run mode ---

export type RunMode = "remote" | "gateway" | "proxy";

export interface RunModeInfo {
  run_mode: RunMode;
  run_mode_updated_at: string;
  run_mode_time_gap: string;
}

export const CONNECTIVITY_CHANGED_EVENT = "vsda-connectivity-changed";

function notifyConnectivityChanged(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(CONNECTIVITY_CHANGED_EVENT));
  }
}

export async function apiGetRunMode(): Promise<RunModeInfo> {
  const res = await apiFetch("/admin/run-mode");
  if (!res.ok) {
    throw new Error("Failed to fetch run mode");
  }
  return res.json();
}

export async function apiSetRunMode(mode: RunMode): Promise<RunModeInfo> {
  const res = await apiFetch("/admin/run-mode", {
    method: "PUT",
    body: JSON.stringify({ run_mode: mode }),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(
      (data as { detail?: string }).detail || "Failed to set run mode"
    );
  }
  const result: RunModeInfo = await res.json();
  notifyConnectivityChanged();
  return result;
}

// --- Tier model allowlist ---

export interface TierModelEntry {
  provider: string;
  model: string;
}

export interface ModelEntry extends TierModelEntry {
  source?: "tier" | "grant";
  expires_at?: string | null;
  supports_effort: boolean;
  efforts: string[];
  supports_thinking: boolean;
  supports_task_budget?: boolean;
  supports_unlimited_output?: boolean;
  max_output_tokens?: number;
  thinking_required: boolean;
  disabled_thinking_efforts?: string[];
  recommended_effort?: string | null;
  recommended_thinking?: boolean;
  recommended_max_tokens?: number;
  control_defaults?: ModelControlDefaults[];
}

export interface ModelControlDefaults {
  effort: string | null;
  thinking: boolean | null;
  max_tokens: number;
}

export interface TierAllowlist {
  tier: Role;
  models: TierModelEntry[];
}

export interface AllowedModelsResponse {
  models: ModelEntry[];
}

export async function apiGetTierModels(tier: Role): Promise<TierAllowlist> {
  const res = await apiFetch(`/admin/tier-models/${encodeURIComponent(tier)}`);
  if (!res.ok) {
    throw new Error("Failed to fetch tier models");
  }
  return res.json();
}

export async function apiGetAllowedModels(): Promise<AllowedModelsResponse> {
  const res = await apiFetch("/user/allowed-models");
  if (!res.ok) {
    throw new Error("Failed to fetch allowed models");
  }
  return res.json();
}

export async function apiSetTierModels(
  tier: Role,
  models: TierModelEntry[]
): Promise<TierAllowlist> {
  const res = await apiFetch(`/admin/tier-models/${encodeURIComponent(tier)}`, {
    method: "PUT",
    body: JSON.stringify({ models }),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(
      (data as { detail?: string }).detail || "Failed to set tier models"
    );
  }
  return res.json();
}

export async function apiSetAllTierModels(payload: {
  user: TierModelEntry[];
  developer: TierModelEntry[];
  admin: TierModelEntry[];
}): Promise<Record<Role, TierModelEntry[]>> {
  const res = await apiFetch("/admin/tier-models", {
    method: "PUT",
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(
      (data as { detail?: string }).detail || "Failed to save tier models"
    );
  }
  const raw = (await res.json()) as unknown;
  return normalizeTierMap(raw, payload);
}

function isTierEntryArray(value: unknown): value is TierModelEntry[] {
  return (
    Array.isArray(value) &&
    value.every(
      (v) =>
        v !== null &&
        typeof v === "object" &&
        typeof (v as TierModelEntry).provider === "string" &&
        typeof (v as TierModelEntry).model === "string"
    )
  );
}

/**
 * Tolerates either of two response shapes from PUT /admin/tier-models:
 *   {user: TierModelEntry[], developer: ..., admin: ...}      (flat)
 *   {user: {tier, models}, developer: ..., admin: ...}        (nested, mirrors GET)
 * Falls back to the request payload if the backend returns something unrecognized,
 * so a successful save never crashes the TiersSection on render.
 */
function normalizeTierMap(
  raw: unknown,
  fallback: {
    user: TierModelEntry[];
    developer: TierModelEntry[];
    admin: TierModelEntry[];
  }
): Record<Role, TierModelEntry[]> {
  const out: Record<Role, TierModelEntry[]> = {
    user: [],
    developer: [],
    admin: [],
  };
  const obj =
    raw && typeof raw === "object" ? (raw as Record<string, unknown>) : null;
  for (const role of ["user", "developer", "admin"] as Role[]) {
    const slot = obj?.[role];
    if (isTierEntryArray(slot)) {
      out[role] = slot;
    } else if (slot && typeof slot === "object" && "models" in slot) {
      const nested = (slot as { models?: unknown }).models;
      out[role] = isTierEntryArray(nested) ? nested : fallback[role];
    } else {
      out[role] = fallback[role];
    }
  }
  return out;
}

// --- Per-user model selection ---

export type ModelPreset = "economy" | "balanced" | "deep_work";

export interface EffectiveModelSelection {
  provider: string | null;
  model: string | null;
  effort: string | null;
  thinking: boolean | null;
  max_tokens: number;
  task_budget?: number | null;
}

export interface UserModelSelection extends EffectiveModelSelection {
  preset: ModelPreset;
  active_preset?: ModelPreset | null;
  custom_presets?: ModelPreset[];
  effective: EffectiveModelSelection;
}

type RawModelSelectionRequest = {
  provider: string;
  model: string;
  effort?: string | null;
  thinking?: boolean | null;
  max_tokens?: number | null;
  task_budget?: number | null;
};

type UserModelSelectionRequest =
  | { preset: ModelPreset; preset_action?: "reset" }
  | RawModelSelectionRequest
  | (RawModelSelectionRequest & {
      preset: ModelPreset;
      preset_action: "save";
      max_tokens: number;
    });

/**
 * Fired with the saved `UserModelSelection` as `detail` after any successful
 * model update, so the composer picker and the Models panel stay in step.
 */
export const MODEL_SELECTION_CHANGED_EVENT = "vsda-model-selection-changed";

export async function apiGetUserModel(): Promise<UserModelSelection> {
  const res = await apiFetch("/user/model");
  if (!res.ok) {
    throw new Error("Failed to fetch user model");
  }
  return res.json();
}

export async function apiSetUserModel(
  payload: UserModelSelectionRequest
): Promise<UserModelSelection>;
export async function apiSetUserModel(
  provider: string,
  model: string
): Promise<UserModelSelection>;
export async function apiSetUserModel(
  payloadOrProvider: string | UserModelSelectionRequest,
  model?: string
): Promise<UserModelSelection> {
  const payload =
    typeof payloadOrProvider === "string"
      ? {
          provider: payloadOrProvider,
          model: model ?? "",
          effort: null,
          thinking: null,
        }
      : payloadOrProvider;
  const res = await apiFetch("/user/model", {
    method: "PUT",
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(
      extractErrorMessage(data.detail, "Failed to set user model")
    );
  }
  const selection: UserModelSelection = await res.json();
  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent<UserModelSelection>(MODEL_SELECTION_CHANGED_EVENT, {
        detail: selection,
      })
    );
  }
  return selection;
}

// --- Admin destructive ops ---

export async function apiDeleteUser(userId: string): Promise<void> {
  const res = await apiFetch(`/admin/users/${encodeURIComponent(userId)}`, {
    method: "DELETE",
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(
      (data as { detail?: string }).detail || "Failed to delete user"
    );
  }
}

export interface TempPassword {
  user_id: string;
  username: string;
  temporary_password: string;
}

export async function apiResetPassword(userId: string): Promise<TempPassword> {
  const res = await apiFetch(
    `/admin/users/${encodeURIComponent(userId)}/reset-password`,
    {
      method: "POST",
    }
  );
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(
      (data as { detail?: string }).detail || "Failed to reset password"
    );
  }
  return res.json();
}

export async function apiResetAllPasswords(): Promise<TempPassword[]> {
  const res = await apiFetch("/admin/users/reset-all-passwords", {
    method: "POST",
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(
      (data as { detail?: string }).detail || "Failed to reset passwords"
    );
  }
  const data: { resets: TempPassword[] } = await res.json();
  return data.resets;
}

// --- Admin: token usage reset ---

export interface AdminUserUsage {
  used: number;
  limit: number;
  pct: number;
  is_unlimited: boolean;
  display_reset: string;
  calls_used: number;
  calls_limit: number;
  calls_pct: number;
  calls_is_unlimited: boolean;
  cost_used_micros: number;
  cost_limit_micros: number;
  cost_used_usd: number;
  cost_limit_usd: number;
  cost_pct: number;
  cost_is_unlimited: boolean;
  enforced: "tokens" | "calls";
}

export async function apiGetUserUsage(
  username: string,
  signal?: AbortSignal
): Promise<AdminUserUsage> {
  const res = await apiFetch(
    `/admin/token-usage/users/${encodeURIComponent(username)}`,
    {
      signal,
    }
  );
  if (!res.ok) {
    throw new Error("Failed to fetch user usage");
  }
  return res.json();
}

export async function apiResetUserUsage(username: string): Promise<void> {
  const res = await apiFetch(
    `/admin/token-usage/users/${encodeURIComponent(username)}/reset`,
    {
      method: "POST",
    }
  );
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(
      (data as { detail?: string }).detail || "Failed to reset user usage"
    );
  }
}

export async function apiResetAllUsage(): Promise<{ reset: number }> {
  const res = await apiFetch("/admin/token-usage/reset-all", {
    method: "POST",
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(
      (data as { detail?: string }).detail || "Failed to reset all usage"
    );
  }
  return res.json();
}

export interface WeeklyLimitSettings {
  token_enabled: boolean;
  call_enabled: boolean;
  cost_enabled: boolean;
}

export async function apiGetWeeklyLimitSettings(
  signal?: AbortSignal
): Promise<WeeklyLimitSettings> {
  const res = await apiFetch("/admin/weekly-limit-settings", { signal });
  if (!res.ok) {
    throw new Error("Failed to load weekly limit settings");
  }
  return res.json();
}

export async function apiSetWeeklyLimitSettings(
  settings: WeeklyLimitSettings
): Promise<WeeklyLimitSettings> {
  const res = await apiFetch("/admin/weekly-limit-settings", {
    method: "PUT",
    body: JSON.stringify(settings),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(
      (data as { detail?: string }).detail ||
        "Failed to update weekly limit settings"
    );
  }
  return res.json();
}

export interface TierQuotaLimits {
  tier: Role;
  token_limit: number;
  call_limit: number;
  cost_limit_micros: number;
}

type CountLimitResponse = {
  tier: Role;
  weekly_limit: number;
};

type CostLimitResponse = {
  tier: Role;
  weekly_limit_micros: number;
};

async function quotaResponse<T>(
  response: Response,
  fallback: string
): Promise<T> {
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(
      extractErrorMessage((data as { detail?: unknown }).detail, fallback)
    );
  }
  return response.json() as Promise<T>;
}

/** Load all three weekly quota defaults for one role tier. */
export async function apiGetTierQuotaLimits(
  tier: Role,
  signal?: AbortSignal
): Promise<TierQuotaLimits> {
  const [tokenResponse, callResponse, costResponse] = await Promise.all([
    apiFetch(`/admin/tier-token-limits/${encodeURIComponent(tier)}`, {
      signal,
    }),
    apiFetch(`/admin/tier-call-limits/${encodeURIComponent(tier)}`, { signal }),
    apiFetch(`/admin/tier-cost-limits/${encodeURIComponent(tier)}`, { signal }),
  ]);
  const [tokens, calls, cost] = await Promise.all([
    quotaResponse<CountLimitResponse>(
      tokenResponse,
      `Failed to load ${tier} token limit`
    ),
    quotaResponse<CountLimitResponse>(
      callResponse,
      `Failed to load ${tier} call limit`
    ),
    quotaResponse<CostLimitResponse>(
      costResponse,
      `Failed to load ${tier} cost limit`
    ),
  ]);
  return {
    tier,
    token_limit: tokens.weekly_limit,
    call_limit: calls.weekly_limit,
    cost_limit_micros: cost.weekly_limit_micros,
  };
}

/** Quota dimensions written by one tier save, in the order their PUTs fire. */
const QUOTA_FIELDS = {
  token: "token_limit",
  call: "call_limit",
  cost: "cost_limit_micros",
} as const;

/** "token", "token and call", "token, call and cost". */
function joinDimensions(labels: readonly string[]): string {
  if (labels.length <= 1) return labels[0] ?? "";
  return `${labels.slice(0, -1).join(", ")} and ${labels[labels.length - 1]}`;
}

/** "the token limit" / "the token and call limits". */
function describeDimensions(labels: readonly string[]): string {
  return `the ${joinDimensions(labels)} limit${labels.length > 1 ? "s" : ""}`;
}

/**
 * Persist the weekly quota dimensions edited in one role tier.
 *
 * Each dimension has an independent endpoint. If only some writes succeed,
 * the error names the persisted dimensions so the caller can reconcile.
 */
export async function apiSetTierQuotaLimits(
  tier: Role,
  limits: Omit<TierQuotaLimits, "tier">,
  baseline: TierQuotaLimits
): Promise<TierQuotaLimits> {
  const putCount = async (
    path: string,
    weekly_limit: number,
    label: string
  ) => {
    const response = await apiFetch(path, {
      method: "PUT",
      body: JSON.stringify({ weekly_limit }),
    });
    const data = await quotaResponse<CountLimitResponse>(
      response,
      `Failed to save ${tier} ${label} limit`
    );
    return data.weekly_limit;
  };
  const putCost = async () => {
    const response = await apiFetch(
      `/admin/tier-cost-limits/${encodeURIComponent(tier)}`,
      {
        method: "PUT",
        body: JSON.stringify({ weekly_limit_micros: limits.cost_limit_micros }),
      }
    );
    const data = await quotaResponse<CostLimitResponse>(
      response,
      `Failed to save ${tier} cost limit`
    );
    return data.weekly_limit_micros;
  };

  const writers = {
    token: () =>
      putCount(`/admin/tier-token-limits/${tier}`, limits.token_limit, "token"),
    call: () =>
      putCount(`/admin/tier-call-limits/${tier}`, limits.call_limit, "call"),
    cost: putCost,
  };
  const dimensions = (
    Object.keys(QUOTA_FIELDS) as (keyof typeof QUOTA_FIELDS)[]
  ).filter((dimension) => {
    const field = QUOTA_FIELDS[dimension];
    return limits[field] !== baseline[field];
  });
  const results = await Promise.allSettled(
    dimensions.map((dimension) => writers[dimension]())
  );
  const failed = dimensions.filter(
    (_, index) => results[index].status === "rejected"
  );
  if (failed.length > 0) {
    const detail = results
      .flatMap((result) =>
        result.status === "rejected"
          ? [
              result.reason instanceof Error
                ? result.reason.message
                : String(result.reason),
            ]
          : []
      )
      .join("; ");
    const saved = dimensions.filter(
      (_, index) => results[index].status === "fulfilled"
    );
    throw new Error(
      saved.length > 0
        ? `${detail}. ${describeDimensions(
            saved
          )} for ${tier} did save, so this tier is now partly updated`
        : detail
    );
  }

  const updated = { ...baseline };
  results.forEach((result, index) => {
    if (result.status === "fulfilled")
      updated[QUOTA_FIELDS[dimensions[index]]] = result.value;
  });
  return updated;
}

// --- Profile update ---

export interface UpdateProfileData {
  username?: string;
  email?: string;
  current_password?: string;
  new_password?: string;
}

export interface UpdateProfileResult {
  user_id: string;
  username: string;
  role: Role;
  email?: string | null;
  access_token: string;
}

export async function apiUpdateProfile(
  data: UpdateProfileData
): Promise<UpdateProfileResult> {
  const res = await apiFetch("/user/profile", {
    method: "PUT",
    body: JSON.stringify(data),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(
      extractErrorMessage(
        (body as { detail?: unknown }).detail,
        "Failed to update profile"
      )
    );
  }
  return res.json();
}

// --- Admin: memory scopes ---

export type ScopeType = "project" | "vehicle" | "feature";
export type ScopeAccess = "read" | "write";
export type ScopeDefaultAccess = "none" | "read" | "tier";

export const SCOPE_TYPES: ScopeType[] = ["project", "vehicle", "feature"];

export interface MemoryScope {
  scope_type: ScopeType;
  scope_id: string;
  display_name: string | null;
  aliases: string[];
  default_access: ScopeDefaultAccess;
  member_count?: number;
}

export interface ScopeMember {
  username: string;
  access: ScopeAccess;
}

export async function apiListScopes(): Promise<MemoryScope[]> {
  const res = await apiFetch("/admin/scopes");
  if (!res.ok) throw new Error("Failed to load scopes");
  return res.json();
}

export async function apiCreateScope(payload: {
  scope_type: ScopeType;
  scope_id: string;
  display_name?: string | null;
  aliases?: string[];
  default_access?: ScopeDefaultAccess;
}): Promise<MemoryScope> {
  const res = await apiFetch("/admin/scopes", {
    method: "POST",
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(
      extractErrorMessage(
        (body as { detail?: unknown }).detail,
        "Failed to create scope"
      )
    );
  }
  return res.json();
}

export async function apiUpdateScope(
  scope_type: ScopeType,
  scope_id: string,
  payload: {
    display_name?: string | null;
    aliases?: string[];
    default_access?: ScopeDefaultAccess;
  }
): Promise<MemoryScope> {
  const res = await apiFetch(
    `/admin/scopes/${encodeURIComponent(scope_type)}/${encodeURIComponent(
      scope_id
    )}`,
    {
      method: "PATCH",
      body: JSON.stringify(payload),
    }
  );
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(
      extractErrorMessage(
        (body as { detail?: unknown }).detail,
        "Failed to update scope"
      )
    );
  }
  return res.json();
}

export async function apiDeleteScope(
  scope_type: ScopeType,
  scope_id: string
): Promise<void> {
  const res = await apiFetch(
    `/admin/scopes/${encodeURIComponent(scope_type)}/${encodeURIComponent(
      scope_id
    )}`,
    {
      method: "DELETE",
    }
  );
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(
      extractErrorMessage(
        (body as { detail?: unknown }).detail,
        "Failed to delete scope"
      )
    );
  }
}

export async function apiListScopeMembers(
  scope_type: ScopeType,
  scope_id: string,
  signal?: AbortSignal
): Promise<ScopeMember[]> {
  const res = await apiFetch(
    `/admin/scopes/${encodeURIComponent(scope_type)}/${encodeURIComponent(
      scope_id
    )}/members`,
    { signal }
  );
  if (!res.ok) throw new Error("Failed to load scope members");
  return res.json();
}

export async function apiAddScopeMember(
  scope_type: ScopeType,
  scope_id: string,
  payload: { username: string; access: ScopeAccess },
  signal?: AbortSignal
): Promise<ScopeMember> {
  const res = await apiFetch(
    `/admin/scopes/${encodeURIComponent(scope_type)}/${encodeURIComponent(
      scope_id
    )}/members`,
    { method: "POST", body: JSON.stringify(payload), signal }
  );
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(
      extractErrorMessage(
        (body as { detail?: unknown }).detail,
        "Failed to add member"
      )
    );
  }
  return res.json();
}

export async function apiUpdateScopeMember(
  scope_type: ScopeType,
  scope_id: string,
  username: string,
  access: ScopeAccess
): Promise<ScopeMember> {
  const res = await apiFetch(
    `/admin/scopes/${encodeURIComponent(scope_type)}/${encodeURIComponent(
      scope_id
    )}/members/${encodeURIComponent(username)}`,
    { method: "PATCH", body: JSON.stringify({ access }) }
  );
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(
      extractErrorMessage(
        (body as { detail?: unknown }).detail,
        "Failed to update member"
      )
    );
  }
  return res.json();
}

export async function apiRemoveScopeMember(
  scope_type: ScopeType,
  scope_id: string,
  username: string
): Promise<void> {
  const res = await apiFetch(
    `/admin/scopes/${encodeURIComponent(scope_type)}/${encodeURIComponent(
      scope_id
    )}/members/${encodeURIComponent(username)}`,
    { method: "DELETE" }
  );
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(
      extractErrorMessage(
        (body as { detail?: unknown }).detail,
        "Failed to remove member"
      )
    );
  }
}

export async function apiSetScopeMembers(
  scope_type: ScopeType,
  scope_id: string,
  members: ScopeMember[],
  signal?: AbortSignal
): Promise<void> {
  const res = await apiFetch(
    `/admin/scopes/${encodeURIComponent(scope_type)}/${encodeURIComponent(
      scope_id
    )}/members`,
    { method: "PUT", body: JSON.stringify({ members }), signal }
  );
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(
      extractErrorMessage(
        (body as { detail?: unknown }).detail,
        "Failed to set members"
      )
    );
  }
}

// ---------------------------------------------------------------------------
// Image fetching settings
// ---------------------------------------------------------------------------

export interface ImageFetchingStatus {
  enabled: boolean | null;
  effective: boolean;
  sources: SourceImagePolicyMap;
}

export interface TierImageFetchingStatus {
  tier: string;
  enabled: boolean;
}

export async function apiGetImageFetching(): Promise<ImageFetchingStatus> {
  const res = await apiFetch("/user/image-fetching");
  if (!res.ok) {
    throw new Error("Failed to fetch image fetching status");
  }
  return res.json();
}

export async function apiSetImageFetching(
  enabled: boolean
): Promise<ImageFetchingStatus> {
  const res = await apiFetch("/user/image-fetching", {
    method: "PUT",
    body: JSON.stringify({ enabled }),
  });
  if (!res.ok) {
    throw new Error("Failed to update image fetching preference");
  }
  return res.json();
}

export async function fetchTierSourceImagePolicy(
  tier: string,
  source: SourceImageSource,
  signal?: AbortSignal
): Promise<SourceImagePolicyResponse> {
  const res = await apiFetch(
    `/admin/tier-source-images/${encodeURIComponent(tier)}/${source}`,
    { signal }
  );
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(
      extractErrorMessage(
        (data as { detail?: unknown }).detail,
        `Failed to load ${source} image policy`
      )
    );
  }
  return res.json();
}

export async function updateTierSourceImagePolicy(
  tier: string,
  source: SourceImageSource,
  policy: SourceImagePolicy
): Promise<SourceImagePolicyResponse> {
  const res = await apiFetch(
    `/admin/tier-source-images/${encodeURIComponent(tier)}/${source}`,
    {
      method: "PUT",
      body: JSON.stringify({
        enabled: policy.enabled,
        documents_enabled: policy.documents_enabled,
        default_scope: policy.default_scope,
        allow_all: policy.allow_all,
      }),
    }
  );
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(
      extractErrorMessage(
        (data as { detail?: unknown }).detail,
        `Failed to update ${source} image policy`
      )
    );
  }
  return res.json();
}

export async function apiGetTierImageFetching(
  tier: Role
): Promise<TierImageFetchingStatus> {
  const res = await apiFetch(
    `/admin/tier-image-fetching/${encodeURIComponent(tier)}`
  );
  if (!res.ok) {
    throw new Error("Failed to fetch tier image fetching status");
  }
  return res.json();
}

export async function apiSetTierImageFetching(
  tier: Role,
  enabled: boolean
): Promise<TierImageFetchingStatus> {
  const res = await apiFetch(
    `/admin/tier-image-fetching/${encodeURIComponent(tier)}`,
    {
      method: "PUT",
      body: JSON.stringify({ enabled }),
    }
  );
  if (!res.ok) {
    throw new Error("Failed to update tier image fetching");
  }
  return res.json();
}

// ---------------------------------------------------------------------------
// Registration gating & invitation codes (admin)
// ---------------------------------------------------------------------------

export interface RegistrationSettings {
  require_invitation_code: boolean;
}

export type InvitationCodeStatus = "active" | "used" | "expired";

export interface InvitationCode {
  id: string;
  code_prefix: string;
  note: string | null;
  created_by: string;
  created_at: string;
  expires_at: string | null;
  used_at: string | null;
  used_by: string | null;
  status: InvitationCodeStatus;
}

export interface CreatedInvitationCode extends InvitationCode {
  code: string;
}

export async function apiGetRegistrationSettings(): Promise<RegistrationSettings> {
  const res = await apiFetch("/admin/registration-settings");
  if (!res.ok) {
    throw new Error("Failed to fetch registration settings");
  }
  return res.json();
}

export async function apiSetRegistrationSettings(
  requireInvitationCode: boolean
): Promise<RegistrationSettings> {
  const res = await apiFetch("/admin/registration-settings", {
    method: "PUT",
    body: JSON.stringify({ require_invitation_code: requireInvitationCode }),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(
      (data as { detail?: string }).detail ||
        "Failed to update registration settings"
    );
  }
  return res.json();
}

export async function apiListInvitationCodes(): Promise<InvitationCode[]> {
  const res = await apiFetch("/admin/invitation-codes");
  if (!res.ok) {
    throw new Error("Failed to fetch invitation codes");
  }
  const data: { codes: InvitationCode[] } = await res.json();
  return data.codes;
}

export async function apiCreateInvitationCode(payload: {
  note?: string | null;
  expires_in_days?: number | null;
}): Promise<CreatedInvitationCode> {
  const res = await apiFetch("/admin/invitation-codes", {
    method: "POST",
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(
      extractErrorMessage(
        (data as { detail?: unknown }).detail,
        "Failed to create invitation code"
      )
    );
  }
  return res.json();
}

export async function apiRevokeInvitationCode(codeId: string): Promise<void> {
  const res = await apiFetch(
    `/admin/invitation-codes/${encodeURIComponent(codeId)}`,
    {
      method: "DELETE",
    }
  );
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(
      (data as { detail?: string }).detail || "Failed to revoke invitation code"
    );
  }
}

// --- Connectivity settings ---

export interface UrlSettingInfo {
  value: string;
  source: "database" | "env";
  updated_at: string | null;
  updated_by: string | null;
}

export type EmbeddingProvider = "native" | "copilot";

export interface ConnectivityTokenInfo {
  configured: boolean;
  overridden: boolean;
  updated_at: string | null;
}

export interface AdminConnectivityResponse {
  run_mode: RunMode;
  run_mode_source: "database" | "env";
  embedding_provider: EmbeddingProvider;
  embedding_provider_source: "database" | "env";
  urls: Record<string, UrlSettingInfo>;
  tokens: Record<string, ConnectivityTokenInfo>;
  /** Whether chat attachments/images may be uploaded while in Proxy mode. */
  proxy_attachments_enabled: boolean;
  proxy_attachments_enabled_source: "database" | "env";
}

export interface AdminConnectivityUpdatePayload {
  run_mode?: RunMode | "";
  embedding_provider?: EmbeddingProvider | "";
  openai_base_url?: string;
  openai_base_url_gateway?: string;
  openai_base_url_proxy?: string;
  claude_base_url?: string;
  claude_base_url_gateway?: string;
  claude_base_url_proxy?: string;
  google_base_url?: string;
  google_base_url_gateway?: string;
  google_base_url_proxy?: string;
  xai_base_url?: string;
  xai_base_url_gateway?: string;
  xai_base_url_proxy?: string;
  openai_api_key_remote?: string;
  openai_api_key_gateway?: string;
  claude_api_key_remote?: string;
  claude_api_key_gateway?: string;
  google_api_key_remote?: string;
  google_api_key_gateway?: string;
  xai_api_key_remote?: string;
  xai_api_key_gateway?: string;
  cf_aig_token?: string;
  copilot_api_admin_key?: string;
  proxy_attachments_enabled?: boolean;
}

export async function apiGetAdminConnectivity(): Promise<AdminConnectivityResponse> {
  const res = await apiFetch("/admin/connectivity");
  if (!res.ok) {
    throw new Error("Failed to fetch connectivity settings");
  }
  return res.json();
}

export async function apiSetAdminConnectivity(
  payload: AdminConnectivityUpdatePayload
): Promise<AdminConnectivityResponse> {
  const res = await apiFetch("/admin/connectivity", {
    method: "PUT",
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    const detail = (
      data as { detail?: string | { loc?: (string | number)[]; msg: string }[] }
    ).detail;
    throw new Error(
      (typeof detail === "string"
        ? detail
        : Array.isArray(detail)
          ? detail
              .map((error) => `${error.loc?.at(-1) ?? "Setting"}: ${error.msg}`)
              .join("; ")
          : "") || "Failed to update connectivity settings"
    );
  }
  const result: AdminConnectivityResponse = await res.json();
  notifyConnectivityChanged();
  return result;
}

export interface UserConnectivityResponse {
  run_mode: RunMode;
  run_mode_source: "user" | "admin" | "env";
  default_run_mode: RunMode;
  proxy_url: string;
  proxy_url_source: "user" | "admin" | "env";
  available_modes: RunMode[];
  /**
   * Whether this user may upload chat attachments under their effective run
   * mode. Always true outside Proxy mode; under Proxy it follows the admin
   * switch. Optional so an older backend degrades to "enabled".
   */
  attachments_enabled?: boolean;
  /** The raw admin switch, independent of the user's current run mode. */
  proxy_attachments_enabled?: boolean;
  /** Per-file upload limit in whole decimal MB. */
  upload_max_mb?: number;
  /** Personal Copilot connection metadata. Optional for older backends. */
  personal_copilot_available?: boolean;
  personal_copilot_connected?: boolean;
  personal_copilot_active?: boolean;
  personal_copilot_github_login?: string | null;
  personal_copilot_enterprise_domain?: string | null;
  personal_copilot_status?:
    "disconnected" | "active" | "auth_error" | "quota_exhausted";
}

export interface UserConnectivityUpdatePayload {
  run_mode?: RunMode | null;
  proxy_url?: string | null;
}

export async function apiGetUserConnectivity(): Promise<UserConnectivityResponse> {
  const res = await apiFetch("/user/connectivity");
  if (!res.ok) {
    throw new Error("Failed to fetch user connectivity");
  }
  return res.json();
}

export async function apiSetUserConnectivity(
  payload: UserConnectivityUpdatePayload
): Promise<UserConnectivityResponse> {
  const res = await apiFetch("/user/connectivity", {
    method: "PUT",
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(
      (data as { detail?: string }).detail ||
        "Failed to update user connectivity"
    );
  }
  const result: UserConnectivityResponse = await res.json();
  notifyConnectivityChanged();
  return result;
}
