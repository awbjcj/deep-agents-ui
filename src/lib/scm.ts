import { z } from "zod";

import { apiFetch, extractErrorMessage } from "@/lib/auth";

const publicServerValidationSchema = z
  .object({ ready: z.boolean().optional() })
  .default({});
const operatorServerValidationSchema = z
  .record(z.string(), z.unknown())
  .default({});

export const scmProviderSchema = z.enum([
  "gerrit",
  "gitlab",
  "github",
  "plastic",
]);
export type ScmProvider = z.infer<typeof scmProviderSchema>;

export const scmProviderLabels: Record<ScmProvider, string> = {
  gerrit: "Gerrit",
  gitlab: "GitLab",
  github: "GitHub",
  plastic: "Plastic SCM",
};

export function scmRequiresUsername(provider?: ScmProvider): boolean {
  return (
    provider === "gerrit" || provider === "gitlab" || provider === "github"
  );
}

export const scmServerSchema = z.object({
  id: z.string().min(1),
  provider: scmProviderSchema,
  display_name: z.string().min(1),
  enabled: z.boolean(),
  generation: z.number().int().positive(),
  validation: publicServerValidationSchema,
  credential_state: z.string().optional(),
  credential_revision: z.string().nullish(),
  credential_updated_at: z.string().nullish(),
  credential_expires_at: z.string().nullish(),
  credential_generation: z.number().int().positive().nullish(),
});

/** Example endpoint per provider; Plastic uses native cm server addresses. */
export const scmEndpointPlaceholders: Record<ScmProvider, string> = {
  gerrit: "https://gerrit.example",
  gitlab: "https://gitlab.example",
  github: "https://github.example",
  plastic: "ssl://plastic.example:8088 or org@cloud",
};

/**
 * Operator-only server details excluded from the personal token endpoint.
 * Plastic endpoints are native cm addresses (`host:8087`, `ssl://host:8088`,
 * `org@cloud`), not URLs, so the backend owns per-provider endpoint rules.
 */
export const adminScmServerSchema = scmServerSchema.extend({
  endpoint: z.string().min(1),
  auth_profile: z.string().min(1),
  validation: operatorServerValidationSchema,
});

export const scmServerInputSchema = adminScmServerSchema
  .pick({
    id: true,
    provider: true,
    display_name: true,
    endpoint: true,
    auth_profile: true,
    enabled: true,
    validation: true,
  })
  .strict()
  .refine(
    (input) =>
      input.provider === "plastic" || z.url().safeParse(input.endpoint).success,
    { path: ["endpoint"], message: "Enter an absolute HTTPS URL" }
  );

export const credentialViewSchema = z.object({
  server_id: z.string().min(1),
  configured: z.boolean(),
  masked_preview: z.string().default(""),
  validation_state: z.string(),
  credential_revision: z.string().nullish(),
  credential_updated_at: z.string().nullish(),
  credential_expires_at: z.string().nullish(),
  credential_generation: z.number().int().positive().optional(),
  server_generation: z.number().int().positive().optional(),
});

export type ScmServerView = z.infer<typeof scmServerSchema>;
export type AdminScmServerView = z.infer<typeof adminScmServerSchema>;
export type ScmServerInput = z.infer<typeof scmServerInputSchema>;
export type CredentialView = z.infer<typeof credentialViewSchema>;

async function responseJson(res: Response, fallback: string): Promise<unknown> {
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const detail =
      data && typeof data === "object"
        ? (data as { detail?: unknown }).detail
        : null;
    throw new Error(extractErrorMessage(detail, fallback));
  }
  return data;
}

/** Return a stable, server-specific focus key for a credential field. */
export function scmFieldKey(serverId: string): string {
  return `scm:${serverId}`;
}

/** Build a credential update only when the user entered a new secret. */
export function credentialUpdate(
  token: string,
  username: string,
  provider?: ScmServerView["provider"]
) {
  const normalizedToken = token.trim();
  if (!normalizedToken) throw new Error("Enter a personal access token");
  const normalizedUsername = username.trim();
  if (provider && scmRequiresUsername(provider) && !normalizedUsername) {
    throw new Error(`Enter your ${scmProviderLabels[provider]} login name`);
  }
  return {
    token: normalizedToken,
    ...(normalizedUsername ? { username: normalizedUsername } : {}),
  };
}

/** Explain a personal credential state in user terms. */
export function credentialStateText(state: string | undefined): {
  label: string;
  hint?: string;
} {
  switch (state) {
    case "validated":
      return { label: "validated" };
    case "unvalidated":
      return {
        label: "saved · not yet validated",
        hint: "Ask the Code Analyzer to validate access with a repository and branch you can read.",
      };
    case "reconnect_required":
      return {
        label: "server changed · save token again",
        hint: "An administrator changed this server's connection, so your saved token no longer applies.",
      };
    case undefined:
    case "missing":
      return { label: "not connected" };
    default:
      return { label: state };
  }
}

/** Split admin servers so disabled (tombstoned) ones are shown separately. */
export function partitionScmServers<T extends { enabled: boolean }>(
  servers: T[]
): { active: T[]; disabled: T[] } {
  return {
    active: servers.filter((server) => server.enabled),
    disabled: servers.filter((server) => !server.enabled),
  };
}

export async function listScmServers(
  signal?: AbortSignal
): Promise<ScmServerView[]> {
  const data = await responseJson(
    await apiFetch("/user/scm/servers", { signal }),
    "Failed to load SCM servers"
  );
  return z.array(scmServerSchema).parse(data);
}

export async function saveScmCredential(
  serverId: string,
  input: { token: string; username?: string },
  provider?: ScmServerView["provider"]
): Promise<CredentialView> {
  const update = credentialUpdate(input.token, input.username ?? "", provider);
  const data = await responseJson(
    await apiFetch(`/user/scm/credentials/${encodeURIComponent(serverId)}`, {
      method: "PUT",
      body: JSON.stringify(update),
    }),
    "Failed to save SCM credential"
  );
  return credentialViewSchema.parse(data);
}

export async function deleteScmCredential(serverId: string): Promise<void> {
  const res = await apiFetch(
    `/user/scm/credentials/${encodeURIComponent(serverId)}`,
    {
      method: "DELETE",
    }
  );
  if (!res.ok) {
    await responseJson(res, "Failed to remove SCM credential");
  }
}

export async function listAdminScmServers(
  signal?: AbortSignal
): Promise<AdminScmServerView[]> {
  const data = await responseJson(
    await apiFetch("/admin/scm/servers", { signal }),
    "Failed to load SCM server configuration"
  );
  return z.array(adminScmServerSchema).parse(data);
}

export async function saveScmServer(
  input: ScmServerInput
): Promise<AdminScmServerView> {
  const data = await responseJson(
    await apiFetch("/admin/scm/servers", {
      method: "POST",
      body: JSON.stringify(scmServerInputSchema.parse(input)),
    }),
    "Failed to save SCM server"
  );
  return adminScmServerSchema.parse(data);
}

export async function deleteScmServer(serverId: string): Promise<void> {
  const res = await apiFetch(
    `/admin/scm/servers/${encodeURIComponent(serverId)}`,
    {
      method: "DELETE",
    }
  );
  if (!res.ok) await responseJson(res, "Failed to disable SCM server");
}
