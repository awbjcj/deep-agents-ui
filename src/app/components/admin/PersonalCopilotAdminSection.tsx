"use client";

import { useCallback, useEffect, useState } from "react";
import {
  GitBranch,
  KeyRound,
  Loader2,
  RefreshCw,
  ShieldCheck,
  UserX,
} from "lucide-react";
import { toast } from "sonner";

import { ConnectivityTokenField } from "@/app/components/admin/ConnectivityTokenField";
import { SectionHeader } from "@/app/components/admin/primitives";
import { useSettingsDraft } from "@/app/components/settings/useSettingsDrafts";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { apiGetAdminConnectivity, apiSetAdminConnectivity } from "@/lib/auth";
import {
  getPersonalCopilotAdmin,
  revokePersonalCopilotUser,
  setPersonalCopilotAdminEnabled,
  type PersonalCopilotAdmin,
} from "@/lib/copilot-proxy";

/** Admin governance for personal GitHub Enterprise Copilot accounts. */
export function PersonalCopilotAdminSection() {
  const [data, setData] = useState<PersonalCopilotAdmin | null>(null);
  const [adminKeyInfo, setAdminKeyInfo] = useState<{
    configured: boolean;
    overridden: boolean;
    updated_at: string | null;
  }>();
  const [adminKeyDraft, setAdminKeyDraft] = useState<string>();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [revoking, setRevoking] = useState<string | null>(null);
  useSettingsDraft(adminKeyDraft !== undefined || saving);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [admin, connectivity] = await Promise.all([
        getPersonalCopilotAdmin(),
        apiGetAdminConnectivity(),
      ]);
      setData(admin);
      setAdminKeyInfo(
        connectivity.tokens.copilot_api_admin_key ?? {
          configured: admin.admin_key_configured,
          overridden: false,
          updated_at: null,
        }
      );
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Could not load personal Copilot administration."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const saveAdminKey = async () => {
    if (adminKeyDraft === undefined) return;
    setSaving(true);
    try {
      await apiSetAdminConnectivity({
        copilot_api_admin_key: adminKeyDraft,
      });
      setAdminKeyDraft(undefined);
      await load();
      toast.success(
        adminKeyDraft
          ? "Copilot gateway admin credential saved"
          : "Copilot gateway admin credential reset"
      );
    } catch (cause) {
      toast.error(
        cause instanceof Error ? cause.message : "Could not save key"
      );
    } finally {
      setSaving(false);
    }
  };

  const toggle = async (enabled: boolean) => {
    setSaving(true);
    try {
      setData(await setPersonalCopilotAdminEnabled(enabled));
      toast.success(
        enabled ? "Personal Copilot enabled" : "Personal Copilot paused"
      );
    } catch (cause) {
      toast.error(
        cause instanceof Error ? cause.message : "Could not update the feature"
      );
    } finally {
      setSaving(false);
    }
  };

  const revoke = async (userId: string, username: string) => {
    if (
      !window.confirm(
        `Revoke ${username}'s personal Copilot connection? Their agent calls will return to organization connectivity.`
      )
    )
      return;
    setRevoking(userId);
    try {
      await revokePersonalCopilotUser(userId);
      setData((current) =>
        current
          ? {
              ...current,
              users: current.users.filter((user) => user.user_id !== userId),
              // The server roster shifts down by one; keep paging aligned.
              next_offset:
                current.next_offset === null
                  ? null
                  : Math.max(0, current.next_offset - 1),
            }
          : current
      );
      toast.success(`${username}'s personal Copilot connection revoked`);
    } catch (cause) {
      toast.error(
        cause instanceof Error ? cause.message : "Could not revoke user"
      );
    } finally {
      setRevoking(null);
    }
  };

  const loadMore = async () => {
    if (!data?.next_offset) return;
    setSaving(true);
    try {
      const next = await getPersonalCopilotAdmin(data.next_offset);
      setData({ ...next, users: [...data.users, ...next.users] });
    } catch (cause) {
      toast.error(
        cause instanceof Error ? cause.message : "Could not load more users"
      );
    } finally {
      setSaving(false);
    }
  };

  const ready = Boolean(
    data?.admin_key_configured &&
    data.configured &&
    data.enterprise_domain &&
    data.encryption_ready
  );

  return (
    <section
      className="space-y-3"
      aria-label="Personal GitHub Copilot administration"
    >
      <SectionHeader
        title="Personal GitHub Copilot"
        subtitle="Let users link their enterprise account and use their own Copilot quota for agent calls."
      />
      {loading ? (
        <div
          className="settings-surface text-muted-foreground flex items-center gap-2 p-4 text-sm"
          role="status"
        >
          <Loader2
            className="h-4 w-4 animate-spin motion-reduce:animate-none"
            aria-hidden="true"
          />{" "}
          Loading personal Copilot…
        </div>
      ) : error || !data ? (
        <div className="settings-surface space-y-3 p-4">
          <p
            role="alert"
            className="text-destructive text-sm"
          >
            {error || "Could not load personal Copilot."}
          </p>
          <Button
            type="button"
            variant="outline"
            onClick={() => void load()}
          >
            <RefreshCw
              className="h-4 w-4"
              aria-hidden="true"
            />{" "}
            Retry
          </Button>
        </div>
      ) : (
        <div className="settings-surface overflow-hidden">
          <div className="flex items-center gap-3 p-4">
            <span className="bg-primary/10 text-primary flex h-9 w-9 shrink-0 items-center justify-center rounded-md">
              <GitBranch
                className="h-4 w-4"
                aria-hidden="true"
              />
            </span>
            <div className="min-w-0 flex-1">
              <Label
                htmlFor="personal-copilot-enabled"
                className="text-sm font-semibold"
              >
                Allow personal Copilot credit
              </Label>
              <p
                id="personal-copilot-enabled-description"
                className="text-muted-foreground mt-1 text-xs leading-relaxed"
              >
                {ready
                  ? `Gateway ready on ${data.enterprise_domain}.`
                  : "Save the gateway admin credential and resolve gateway health before enabling."}
              </p>
            </div>
            <Switch
              id="personal-copilot-enabled"
              checked={data.enabled}
              disabled={saving || (!ready && !data.enabled)}
              onCheckedChange={toggle}
              aria-describedby="personal-copilot-enabled-description"
            />
          </div>

          <div className="border-border/60 border-t p-4">
            <ConnectivityTokenField
              settingKey="copilot_api_admin_key"
              label="Copilot gateway admin credential"
              info={adminKeyInfo}
              draft={adminKeyDraft}
              disabled={saving}
              onChange={setAdminKeyDraft}
              action={
                <Button
                  type="button"
                  onClick={() => void saveAdminKey()}
                  disabled={saving || adminKeyDraft === undefined}
                  className="min-h-10"
                >
                  {saving ? (
                    <Loader2
                      className="h-4 w-4 animate-spin motion-reduce:animate-none"
                      aria-hidden="true"
                    />
                  ) : (
                    <KeyRound
                      className="h-4 w-4"
                      aria-hidden="true"
                    />
                  )}
                  Save credential
                </Button>
              }
            />
          </div>

          <div className="border-border/60 bg-muted/20 flex flex-wrap gap-x-4 gap-y-2 border-t px-4 py-3 text-xs">
            <span className="flex items-center gap-1.5">
              <ShieldCheck
                className={
                  data.encryption_ready
                    ? "text-success h-3.5 w-3.5"
                    : "text-muted-foreground h-3.5 w-3.5"
                }
                aria-hidden="true"
              />
              AES-256-GCM {data.encryption_ready ? "ready" : "unavailable"}
            </span>
            <span className="text-muted-foreground">
              OAuth app: {data.oauth_app ?? "Unavailable"}
            </span>
            <span className="text-muted-foreground">
              Tenant: {data.enterprise_domain ?? "Unavailable"}
            </span>
          </div>

          <div className="border-border/60 border-t p-4">
            <div className="mb-3 flex items-center justify-between gap-3">
              <div>
                <h4 className="text-sm font-semibold">Linked users</h4>
                <p className="text-muted-foreground text-xs">
                  Non-secret account and usage status.
                </p>
              </div>
              <span className="bg-muted rounded-full px-2 py-1 text-xs font-semibold tabular-nums">
                {data.users.length}
              </span>
            </div>
            {data.users.length === 0 ? (
              <p className="border-border text-muted-foreground rounded-md border border-dashed p-4 text-center text-xs">
                No users have linked a GitHub Enterprise account.
              </p>
            ) : (
              <div className="border-border overflow-x-auto rounded-md border">
                <table className="w-full min-w-[44rem] text-left text-xs">
                  <thead className="bg-muted/60 text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2 font-semibold">User</th>
                      <th className="px-3 py-2 font-semibold">GitHub</th>
                      <th className="px-3 py-2 font-semibold">Plan</th>
                      <th className="px-3 py-2 font-semibold">Status</th>
                      <th className="px-3 py-2 font-semibold">Last used</th>
                      <th className="px-3 py-2 text-right font-semibold">
                        Action
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-border divide-y">
                    {data.users.map((user) => (
                      <tr key={user.user_id}>
                        <td className="px-3 py-2">
                          <span className="font-medium">{user.username}</span>
                          <span className="text-muted-foreground ml-1">
                            {user.role}
                          </span>
                        </td>
                        <td className="px-3 py-2 font-mono">
                          {user.github_login ? `@${user.github_login}` : "—"}
                        </td>
                        <td className="px-3 py-2">
                          {user.copilot_plan ?? "—"}
                        </td>
                        <td className="px-3 py-2">
                          <span className="border-border rounded-md border px-1.5 py-0.5 font-medium">
                            {user.status !== "active"
                              ? user.status.replaceAll("_", " ")
                              : user.use_personal_credit
                                ? "Using personal"
                                : "Connected"}
                          </span>
                        </td>
                        <td className="text-muted-foreground px-3 py-2">
                          {formatDate(user.last_used_at)}
                        </td>
                        <td className="px-3 py-1.5 text-right">
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            disabled={revoking === user.user_id}
                            onClick={() =>
                              void revoke(user.user_id, user.username)
                            }
                            className="text-destructive hover:text-destructive"
                          >
                            <UserX
                              className="h-3.5 w-3.5"
                              aria-hidden="true"
                            />{" "}
                            Revoke
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {data.next_offset !== null && (
              <Button
                type="button"
                variant="outline"
                disabled={saving}
                onClick={() => void loadMore()}
                className="mt-3 w-full"
              >
                Load more linked users
              </Button>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

function formatDate(value: string | null): string {
  if (!value) return "Never";
  const date = new Date(value);
  return Number.isNaN(date.valueOf()) ? "Unknown" : date.toLocaleString();
}
