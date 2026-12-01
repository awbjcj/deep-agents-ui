import { z } from "zod";

import { apiFetch, extractErrorMessage } from "@/lib/auth";
import type { CopilotQuotaDisplay } from "@/lib/code-analysis";

const nullableString = z.string().nullable();

export const personalCopilotStatusSchema = z.enum([
  "disconnected",
  "active",
  "auth_error",
  "quota_exhausted",
]);
export type PersonalCopilotStatus = z.infer<typeof personalCopilotStatusSchema>;

/** Status wording shared by the header badge, Usage and Connections panels. */
export const PERSONAL_COPILOT_STATUS_LABEL: Record<
  PersonalCopilotStatus,
  string
> = {
  active: "Active",
  auth_error: "Authorization required",
  quota_exhausted: "Quota exhausted",
  disconnected: "Disconnected",
};

export const personalCopilotAccountSchema = z
  .object({
    available: z.boolean(),
    connected: z.boolean(),
    use_personal_credit: z.boolean(),
    github_login: nullableString,
    enterprise_domain: nullableString,
    copilot_plan: nullableString,
    status: personalCopilotStatusSchema,
    last_error: nullableString,
    connected_at: nullableString,
    last_used_at: nullableString,
  })
  .strip();
export type PersonalCopilotAccount = z.infer<
  typeof personalCopilotAccountSchema
>;

export const deviceAuthStartSchema = z
  .object({
    flow_id: z.string().min(1),
    user_code: z.string().min(1).max(64),
    verification_uri: z.string().url(),
    enterprise_domain: z.string().min(1).max(255),
    expires_in: z.number().int().positive(),
    interval: z.number().int().positive(),
  })
  .strip();
export type DeviceAuthStart = z.infer<typeof deviceAuthStartSchema>;

const completedAccountSchema = personalCopilotAccountSchema.omit({
  status: true,
});
export type DeviceAuthCompletedAccount = z.infer<typeof completedAccountSchema>;
export const deviceAuthPollSchema = z.discriminatedUnion("status", [
  z
    .object({
      status: z.enum(["pending", "slow_down"]),
      interval: z.number().int().positive(),
    })
    .strip(),
  z
    .object({
      status: z.literal("completed"),
      account: completedAccountSchema,
    })
    .strip(),
  z
    .object({
      status: z.enum(["expired", "denied", "error"]),
      code: z.string().min(1),
      message: z.string().min(1),
    })
    .strip(),
]);
export type DeviceAuthPoll = z.infer<typeof deviceAuthPollSchema>;

export const personalCopilotQuotaSchema = z
  .object({
    // Fractional model multipliers and permitted overage yield decimal or
    // negative remaining counts.
    entitlement: z.number().min(-1).nullable(),
    remaining: z.number().nullable(),
    percent_remaining: z.number().min(0).max(100).nullable(),
    unlimited: z.boolean(),
    reset_date: nullableString,
    overage_permitted: z.boolean().nullable(),
    plan: nullableString,
  })
  .strip();
export type PersonalCopilotQuota = z.infer<typeof personalCopilotQuotaSchema>;

export const linkedPersonalCopilotUserSchema = z
  .object({
    user_id: z.string().min(1),
    username: z.string().min(1),
    role: z.enum(["user", "developer", "admin"]),
    github_login: nullableString,
    enterprise_domain: nullableString,
    copilot_plan: nullableString,
    status: personalCopilotStatusSchema,
    use_personal_credit: z.boolean(),
    connected_at: nullableString,
    last_used_at: nullableString,
  })
  .strip();

export const personalCopilotAdminSchema = z
  .object({
    enabled: z.boolean(),
    admin_key_configured: z.boolean(),
    configured: z.boolean(),
    enterprise_domain: nullableString,
    oauth_app: nullableString,
    encryption_ready: z.boolean(),
    users: z.array(linkedPersonalCopilotUserSchema),
    next_offset: z.number().int().nonnegative().nullable().default(null),
  })
  .strip();
export type PersonalCopilotAdmin = z.infer<typeof personalCopilotAdminSchema>;

export class CopilotProxyApiError extends Error {
  constructor(
    message: string,
    readonly code: string,
    readonly status: number
  ) {
    super(message);
    this.name = "CopilotProxyApiError";
  }
}

async function parsedResponse<T>(
  response: Response,
  schema: z.ZodType<T>,
  fallback: string
): Promise<T> {
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    const detail =
      body && typeof body === "object"
        ? (body as { detail?: unknown }).detail
        : null;
    const structured =
      detail && typeof detail === "object"
        ? (detail as { code?: unknown; message?: unknown })
        : null;
    throw new CopilotProxyApiError(
      extractErrorMessage(detail, fallback),
      typeof structured?.code === "string"
        ? structured.code
        : "copilot_proxy_request_failed",
      response.status
    );
  }
  return schema.parse(body);
}

export async function getPersonalCopilotAccount(): Promise<PersonalCopilotAccount> {
  return parsedResponse(
    await apiFetch("/user/copilot-proxy", { cache: "no-store" }),
    personalCopilotAccountSchema,
    "Could not load your personal Copilot connection."
  );
}

export async function startPersonalCopilotAuth(): Promise<DeviceAuthStart> {
  return parsedResponse(
    await apiFetch("/user/copilot-proxy/auth/start", { method: "POST" }),
    deviceAuthStartSchema,
    "Could not start GitHub Enterprise authorization."
  );
}

export async function pollPersonalCopilotAuth(
  flowId: string,
  signal?: AbortSignal
): Promise<DeviceAuthPoll> {
  return parsedResponse(
    await apiFetch(
      `/user/copilot-proxy/auth/${encodeURIComponent(flowId)}/poll`,
      { method: "POST", signal }
    ),
    deviceAuthPollSchema,
    "Could not check GitHub Enterprise authorization."
  );
}

export async function cancelPersonalCopilotAuth(flowId: string): Promise<void> {
  const schema = z.object({ cancelled: z.literal(true) }).strip();
  await parsedResponse(
    await apiFetch(`/user/copilot-proxy/auth/${encodeURIComponent(flowId)}`, {
      method: "DELETE",
    }),
    schema,
    "Could not cancel GitHub Enterprise authorization."
  );
}

export async function setPersonalCopilotPreference(
  usePersonalCredit: boolean
): Promise<PersonalCopilotAccount> {
  return parsedResponse(
    await apiFetch("/user/copilot-proxy/preference", {
      method: "PUT",
      body: JSON.stringify({ use_personal_credit: usePersonalCredit }),
    }),
    personalCopilotAccountSchema,
    "Could not update your personal Copilot preference."
  );
}

export async function getPersonalCopilotQuota(): Promise<PersonalCopilotQuota> {
  return parsedResponse(
    await apiFetch("/user/copilot-proxy/quota", { cache: "no-store" }),
    personalCopilotQuotaSchema,
    "Could not load your personal Copilot quota."
  );
}

export function personalQuotaForMeter(
  quota: PersonalCopilotQuota
): CopilotQuotaDisplay {
  const used = quota.unlimited
    ? 0
    : quota.entitlement === null || quota.remaining === null
      ? null
      : Math.max(0, quota.entitlement - quota.remaining);
  return {
    quota_type: "premium_interactions",
    entitlement_requests: quota.entitlement,
    used_requests: used,
    remaining_percentage: quota.percent_remaining,
    reset_date: quota.reset_date,
    unlimited: quota.unlimited,
    exhausted:
      !quota.unlimited &&
      quota.overage_permitted !== true &&
      quota.remaining !== null &&
      quota.remaining <= 0,
    checked_at: new Date().toISOString(),
  };
}

export async function disconnectPersonalCopilot(): Promise<PersonalCopilotAccount> {
  return parsedResponse(
    await apiFetch("/user/copilot-proxy", { method: "DELETE" }),
    personalCopilotAccountSchema,
    "Could not disconnect your personal Copilot account."
  );
}

export async function getPersonalCopilotAdmin(
  offset = 0,
  limit = 100
): Promise<PersonalCopilotAdmin> {
  const query = new URLSearchParams({
    offset: String(offset),
    limit: String(limit),
  });
  return parsedResponse(
    await apiFetch(`/admin/copilot-proxy?${query}`, { cache: "no-store" }),
    personalCopilotAdminSchema,
    "Could not load personal Copilot administration."
  );
}

export async function setPersonalCopilotAdminEnabled(
  enabled: boolean
): Promise<PersonalCopilotAdmin> {
  return parsedResponse(
    await apiFetch("/admin/copilot-proxy/settings", {
      method: "PUT",
      body: JSON.stringify({ enabled }),
    }),
    personalCopilotAdminSchema,
    "Could not update personal Copilot administration."
  );
}

export async function revokePersonalCopilotUser(
  userId: string
): Promise<boolean> {
  const response = await parsedResponse(
    await apiFetch(`/admin/copilot-proxy/users/${encodeURIComponent(userId)}`, {
      method: "DELETE",
    }),
    z.object({ revoked: z.boolean() }).strip(),
    "Could not revoke this personal Copilot connection."
  );
  return response.revoked;
}
