"use client";

import { SETTINGS_WIDE_GRID } from "@/app/components/settings/SettingsLayout";
import { useSettingsDraft } from "@/app/components/settings/useSettingsDrafts";

import { useCallback, useEffect, useRef, useState } from "react";
import { Loader2, RotateCcw, Save, Server, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { isAbortError } from "@/lib/code-analysis";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  DisclosureSection,
  SectionHeader,
} from "@/app/components/admin/primitives";
import {
  deleteScmServer,
  listAdminScmServers,
  partitionScmServers,
  saveScmServer,
  scmEndpointPlaceholders,
  scmProviderLabels,
  scmProviderSchema,
  type AdminScmServerView,
  type ScmServerInput,
} from "@/lib/scm";

const EMPTY: ScmServerInput = {
  id: "",
  provider: "gerrit",
  display_name: "",
  endpoint: "",
  auth_profile: "",
  enabled: true,
  validation: {},
};

const SERVER_INPUT_KEYS = [
  "id",
  "provider",
  "display_name",
  "endpoint",
  "auth_profile",
  "enabled",
  "validation",
] as const;

const serverFields = [
  ["id", "Server ID"],
  ["display_name", "Display name"],
  ["endpoint", "Endpoint"],
  ["auth_profile", "Auth profile"],
] as const;

/** Admin-only named SCM server configuration, separate from personal PAT entry. */
export function ScmServersSection() {
  const [servers, setServers] = useState<AdminScmServerView[]>([]);
  const [draft, setDraft] = useState<ScmServerInput>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  // ID of the server being edited; the ID is its stable identity, so editing
  // must update that record rather than create a second one under a new ID.
  const [editingId, setEditingId] = useState<string | null>(null);
  const configurationRef = useRef<HTMLDetailsElement>(null);
  const displayNameRef = useRef<HTMLInputElement>(null);
  const originalDraft = editingId
    ? servers.find((server) => server.id === editingId)
    : null;
  const baseline = originalDraft ?? EMPTY;
  useSettingsDraft(
    saving ||
      SERVER_INPUT_KEYS.some(
        (key) => JSON.stringify(draft[key]) !== JSON.stringify(baseline[key])
      )
  );

  const mountedRef = useRef(true);
  const loadAbortRef = useRef<AbortController | null>(null);
  const loadRequestIdRef = useRef(0);

  const load = useCallback(async () => {
    loadAbortRef.current?.abort();
    const controller = new AbortController();
    loadAbortRef.current = controller;
    const requestId = ++loadRequestIdRef.current;

    setLoading(true);
    try {
      const next = await listAdminScmServers(controller.signal);
      if (
        controller.signal.aborted ||
        requestId !== loadRequestIdRef.current ||
        !mountedRef.current
      ) {
        return;
      }
      setServers(next);
    } catch (error) {
      if (
        isAbortError(error) ||
        controller.signal.aborted ||
        requestId !== loadRequestIdRef.current ||
        !mountedRef.current
      ) {
        return;
      }
      toast.error(
        error instanceof Error ? error.message : "Failed to load SCM servers"
      );
    } finally {
      if (requestId === loadRequestIdRef.current && mountedRef.current) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    void load();
    return () => {
      mountedRef.current = false;
      loadAbortRef.current?.abort();
    };
  }, [load]);

  const save = async () => {
    const original = editingId
      ? servers.find((server) => server.id === editingId)
      : undefined;
    const input = editingId ? { ...draft, id: editingId } : draft;
    if (!editingId && servers.some((server) => server.id === input.id.trim())) {
      toast.error(
        `A server with ID "${input.id.trim()}" already exists. Use Edit or Restore instead.`
      );
      return;
    }
    setSaving(true);
    let savedServer: AdminScmServerView;
    try {
      savedServer = await saveScmServer(input);
    } catch (error) {
      if (mountedRef.current) {
        toast.error(
          error instanceof Error
            ? error.message
            : "Check the server configuration"
        );
        setSaving(false);
      }
      return;
    }
    if (!mountedRef.current) return;
    setDraft(EMPTY);
    setEditingId(null);
    setServers((current) => {
      const exists = current.some((item) => item.id === savedServer.id);
      return exists
        ? current.map((item) =>
            item.id === savedServer.id ? savedServer : item
          )
        : [...current, savedServer];
    });
    const reconnect =
      original !== undefined &&
      (original.provider !== input.provider ||
        original.endpoint !== input.endpoint ||
        original.auth_profile !== input.auth_profile);
    toast.success(
      reconnect
        ? "SCM server saved. Users must save their token again for the changed connection."
        : "SCM server saved"
    );
    setSaving(false);
    await load();
  };

  const cancelEdit = () => {
    setEditingId(null);
    setDraft(EMPTY);
  };

  const toInput = (server: AdminScmServerView): ScmServerInput => ({
    id: server.id,
    provider: server.provider,
    display_name: server.display_name,
    endpoint: server.endpoint,
    auth_profile: server.auth_profile,
    enabled: server.enabled,
    validation: server.validation,
  });

  const disable = async (server: AdminScmServerView) => {
    setSaving(true);
    try {
      await deleteScmServer(server.id);
    } catch (error) {
      if (mountedRef.current) {
        toast.error(
          error instanceof Error
            ? error.message
            : "Failed to disable SCM server"
        );
        setSaving(false);
      }
      return;
    }
    if (!mountedRef.current) return;
    if (editingId === server.id) cancelEdit();
    setServers((current) =>
      current.map((item) =>
        item.id === server.id ? { ...item, enabled: false } : item
      )
    );
    toast.success(
      `${server.display_name} disabled. Users can no longer use it; restore it under Disabled servers.`
    );
    setSaving(false);
    await load();
  };

  const restore = async (server: AdminScmServerView) => {
    setSaving(true);
    let restoredServer: AdminScmServerView;
    try {
      restoredServer = await saveScmServer({
        ...toInput(server),
        enabled: true,
      });
    } catch (error) {
      if (mountedRef.current) {
        toast.error(
          error instanceof Error
            ? error.message
            : "Failed to restore SCM server"
        );
        setSaving(false);
      }
      return;
    }
    if (!mountedRef.current) return;
    setServers((current) =>
      current.map((item) =>
        item.id === restoredServer.id ? restoredServer : item
      )
    );
    toast.success(
      `${server.display_name} restored. Users must save their token again.`
    );
    setSaving(false);
    await load();
  };

  const { active, disabled } = partitionScmServers(servers);

  return (
    <div className="space-y-5">
      <SectionHeader
        title="SCM servers"
        subtitle="Named Gerrit, GitLab, GitHub, and Plastic sources available for read-only code analysis."
      />
      <DisclosureSection
        title="Server configuration"
        subtitle={`${active.length} enabled · ${disabled.length} disabled`}
        contentClassName="space-y-3"
        detailsRef={configurationRef}
      >
        <div className="flex items-center gap-2 text-sm font-semibold">
          <Server className="text-primary h-4 w-4" />{" "}
          {editingId ? `Edit server ${editingId}` : "Add server"}
        </div>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (!saving) void save();
          }}
        >
          <fieldset
            className="space-y-3"
            disabled={saving}
          >
            <div className="grid gap-3 sm:grid-cols-2">
              {serverFields.map(([field, label]) => (
                <div
                  key={field}
                  className="space-y-1"
                >
                  <Label
                    htmlFor={`scm-server-${field}`}
                    className="text-xs"
                  >
                    {label}
                  </Label>
                  <Input
                    id={`scm-server-${field}`}
                    ref={field === "display_name" ? displayNameRef : undefined}
                    required
                    value={draft[field]}
                    readOnly={field === "id" && editingId !== null}
                    aria-readonly={field === "id" && editingId !== null}
                    title={
                      field === "id" && editingId !== null
                        ? "The ID is the server's permanent identity and cannot be changed"
                        : undefined
                    }
                    onChange={(event) =>
                      setDraft((value) => ({
                        ...value,
                        [field]: event.target.value,
                      }))
                    }
                    placeholder={
                      field === "endpoint"
                        ? scmEndpointPlaceholders[draft.provider]
                        : field === "auth_profile"
                          ? "http_token"
                          : undefined
                    }
                  />
                </div>
              ))}
              <div className="space-y-1">
                <Label
                  htmlFor="scm-server-provider"
                  className="text-xs"
                >
                  Provider
                </Label>
                <select
                  id="scm-server-provider"
                  value={draft.provider}
                  onChange={(event) => {
                    const parsedProvider = scmProviderSchema.safeParse(
                      event.target.value
                    );
                    if (!parsedProvider.success) return;
                    setDraft((value) => ({
                      ...value,
                      provider: parsedProvider.data,
                    }));
                  }}
                  className="border-input bg-background focus-visible:border-primary focus-visible:ring-primary/20 min-h-touch w-full rounded-lg border px-3 text-base outline-none focus-visible:ring-[3px] sm:text-sm"
                >
                  {scmProviderSchema.options.map((provider) => (
                    <option
                      key={provider}
                      value={provider}
                    >
                      {scmProviderLabels[provider]}
                    </option>
                  ))}
                </select>
              </div>
              <div className="border-border flex items-center justify-between gap-3 rounded-md border px-3 py-2 sm:col-span-2">
                <div>
                  <Label htmlFor="scm-server-enabled">Enabled</Label>
                  <p className="text-muted-foreground text-xs">
                    Allow users to connect and start new work with this server.
                  </p>
                </div>
                <Switch
                  id="scm-server-enabled"
                  checked={draft.enabled}
                  onCheckedChange={(enabled) =>
                    setDraft((value) => ({ ...value, enabled }))
                  }
                />
              </div>
            </div>
            <div className="flex gap-2">
              <Button
                type="submit"
                disabled={saving}
              >
                {saving ? (
                  <Loader2
                    className="motion-safe:animate-spin"
                    aria-hidden="true"
                  />
                ) : (
                  <Save aria-hidden="true" />
                )}{" "}
                Save server
              </Button>
              {editingId !== null && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={cancelEdit}
                  disabled={saving}
                >
                  Cancel edit
                </Button>
              )}
            </div>
          </fieldset>
        </form>
      </DisclosureSection>
      {loading ? (
        <div
          role="status"
          className="text-muted-foreground flex items-center gap-2 py-4 text-sm"
        >
          <Loader2
            className="size-4 motion-safe:animate-spin"
            aria-hidden="true"
          />
          Loading source servers…
        </div>
      ) : (
        <div className={SETTINGS_WIDE_GRID}>
          {active.map((server) => (
            <div
              key={server.id}
              className="border-border flex items-center justify-between gap-3 rounded-md border p-3"
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">
                  {server.display_name}
                </p>
                <p className="text-muted-foreground truncate text-xs">
                  {server.id} · {scmProviderLabels[server.provider]}
                  {server.validation.ready === true && " · operator-verified"}
                  {editingId === server.id && " · editing"}
                </p>
              </div>
              <div className="flex gap-1">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={saving}
                  onClick={() => {
                    setEditingId(server.id);
                    setDraft(toInput(server));
                    if (configurationRef.current) {
                      configurationRef.current.open = true;
                    }
                    displayNameRef.current?.focus();
                  }}
                >
                  Edit
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={saving}
                  onClick={() => void disable(server)}
                  aria-label={`Disable ${server.display_name}`}
                  title="Disable (keeps report history)"
                >
                  <Trash2 className="text-destructive h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          ))}
          {!active.length && (
            <p className="text-muted-foreground text-sm">No enabled servers.</p>
          )}
          {disabled.length > 0 && (
            <div className="col-span-full grid grid-cols-1 items-start gap-3 pt-2 @5xl/panel:grid-cols-2">
              <p className="text-muted-foreground col-span-full text-xs font-semibold tracking-wide uppercase">
                Disabled servers
              </p>
              {disabled.map((server) => (
                <div
                  key={server.id}
                  className="border-border flex items-center justify-between gap-3 rounded-md border border-dashed p-3 opacity-80"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">
                      {server.display_name}
                    </p>
                    <p className="text-muted-foreground truncate text-xs">
                      {server.id} · {scmProviderLabels[server.provider]}
                    </p>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={saving}
                    onClick={() => void restore(server)}
                    aria-label={`Restore ${server.display_name}`}
                  >
                    <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
                    Restore
                  </Button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
      <p className="text-muted-foreground text-xs leading-relaxed">
        Disabling hides a server from users and stops new work, but keeps its ID
        so existing reports stay traceable. Each user validates their own token
        through the Code Analyzer. Local and container analysis remain
        unavailable until their separate worker prerequisites pass.
      </p>
    </div>
  );
}
