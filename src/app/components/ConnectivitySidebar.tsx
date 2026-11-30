"use client";

import { SettingsContent, SettingsFooter } from "./settings/SettingsLayout";

import { useSettingsDraft } from "@/app/components/settings/useSettingsDrafts";

import { useState, useEffect, useRef, useCallback } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ConnectivityModeSelector } from "@/components/connectivity/ConnectivityModeSelector";
import {
  ConnectivityLoadError,
  ConnectivityLoadingState,
} from "@/components/connectivity/ConnectivityLoadState";
import { ScrollArea } from "@/components/ui/scroll-area";
import { CheckCircle, Clock, Loader2, RotateCcw, Save } from "lucide-react";
import {
  apiGetUserConnectivity,
  apiSetUserConnectivity,
  RunMode,
  UserConnectivityResponse,
} from "@/lib/auth";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { useConnectivity } from "@/providers/ConnectivityProvider";
import { PersonalCopilotPanel } from "@/app/components/PersonalCopilotPanel";

export function ConnectivitySidebar() {
  const { setRunModeLocal, refresh } = useConnectivity();
  const [data, setData] = useState<UserConnectivityResponse | null>(null);
  const [pendingMode, setPendingMode] = useState<RunMode>("gateway");
  const [proxyUrl, setProxyUrl] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [isSaving, setIsSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const savedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const autosaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastAutosavedModeRef = useRef<RunMode | null>(null);

  const reconcilePersonalCopilot = useCallback(async () => {
    if (autosaveTimerRef.current) {
      clearTimeout(autosaveTimerRef.current);
      autosaveTimerRef.current = null;
    }
    const updated = await apiGetUserConnectivity();
    lastAutosavedModeRef.current = updated.run_mode;
    setData(updated);
    setPendingMode(updated.run_mode);
    setProxyUrl(updated.proxy_url);
    setRunModeLocal(updated.run_mode);
    await refresh();
  }, [refresh, setRunModeLocal]);

  useEffect(() => {
    let mounted = true;
    setIsLoading(true);
    apiGetUserConnectivity()
      .then((res) => {
        if (!mounted) return;
        setData(res);
        setPendingMode(res.run_mode);
        setProxyUrl(res.proxy_url);
        setRunModeLocal(res.run_mode);
        lastAutosavedModeRef.current = res.run_mode;
      })
      .catch(() => {
        if (mounted) setData(null);
      })
      .finally(() => {
        if (mounted) setIsLoading(false);
      });

    return () => {
      mounted = false;
    };
  }, [setRunModeLocal, loadAttempt]);

  useEffect(() => {
    return () => {
      if (savedTimerRef.current !== null) {
        clearTimeout(savedTimerRef.current);
        savedTimerRef.current = null;
      }
      if (autosaveTimerRef.current !== null) {
        clearTimeout(autosaveTimerRef.current);
        autosaveTimerRef.current = null;
      }
    };
  }, []);

  const dirty =
    data !== null &&
    (pendingMode !== data.run_mode || proxyUrl !== data.proxy_url);
  useSettingsDraft(dirty || isSaving);
  const applyUpdate = useCallback(
    async (
      payload: { run_mode?: RunMode | null; proxy_url?: string | null },
      silent: boolean
    ) => {
      const submittedMode = pendingMode;
      const submittedProxyUrl = proxyUrl;
      setIsSaving(true);
      try {
        const updated = await apiSetUserConnectivity(payload);
        setData(updated);
        // A response only reconciles fields it saved, and must not replace
        // edits made while the request was in flight.
        if (payload.run_mode !== undefined) {
          setPendingMode((current) =>
            current === submittedMode ? updated.run_mode : current
          );
        }
        if (payload.proxy_url !== undefined) {
          setProxyUrl((current) =>
            current === submittedProxyUrl ? updated.proxy_url : current
          );
        }
        setRunModeLocal(updated.run_mode);
        setSaved(true);
        if (!silent) {
          toast.success("Connection settings saved");
        }
        if (savedTimerRef.current !== null) {
          clearTimeout(savedTimerRef.current);
        }
        savedTimerRef.current = setTimeout(() => {
          setSaved(false);
          savedTimerRef.current = null;
        }, 2000);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Failed to save");
      } finally {
        setIsSaving(false);
      }
    },
    [pendingMode, proxyUrl, setRunModeLocal]
  );

  // Run mode is a single-tap control, so persist it automatically a beat after
  // selection. The proxy URL is free-form text (a complex setting) and is left
  // to the manual Save button. The guard ref stops a failed mode from looping.
  useEffect(() => {
    if (isLoading || isSaving || !data) return;
    if (data.personal_copilot_active) return;
    if (pendingMode === data.run_mode) return;
    if (pendingMode === lastAutosavedModeRef.current) return;
    if (autosaveTimerRef.current) clearTimeout(autosaveTimerRef.current);
    autosaveTimerRef.current = setTimeout(() => {
      autosaveTimerRef.current = null;
      lastAutosavedModeRef.current = pendingMode;
      void applyUpdate({ run_mode: pendingMode }, true);
    }, 500);
    return () => {
      if (autosaveTimerRef.current) {
        clearTimeout(autosaveTimerRef.current);
        autosaveTimerRef.current = null;
      }
    };
  }, [applyUpdate, data, isLoading, isSaving, pendingMode]);

  const selectMode = (mode: RunMode) => {
    lastAutosavedModeRef.current = null;
    setSaved(false);
    setPendingMode(mode);
  };

  const handleSave = () => {
    if (!data) return;
    if (autosaveTimerRef.current) {
      clearTimeout(autosaveTimerRef.current);
      autosaveTimerRef.current = null;
    }
    const payload: { run_mode?: RunMode | null; proxy_url?: string | null } =
      {};
    if (pendingMode !== data.run_mode) {
      lastAutosavedModeRef.current = pendingMode;
      payload.run_mode = pendingMode;
    }
    if (proxyUrl !== data.proxy_url) {
      payload.proxy_url = proxyUrl || null;
    }
    if (payload.run_mode === undefined && payload.proxy_url === undefined) {
      return;
    }
    void applyUpdate(payload, false);
  };

  const handleReset = async () => {
    const submittedMode = pendingMode;
    const submittedProxyUrl = proxyUrl;
    if (autosaveTimerRef.current) {
      clearTimeout(autosaveTimerRef.current);
      autosaveTimerRef.current = null;
    }
    setIsSaving(true);
    try {
      const updated = await apiSetUserConnectivity({
        run_mode: null,
        proxy_url: null,
      });
      setData(updated);
      setPendingMode((current) =>
        current === submittedMode ? updated.run_mode : current
      );
      setProxyUrl((current) =>
        current === submittedProxyUrl ? updated.proxy_url : current
      );
      setRunModeLocal(updated.run_mode);
      // Clear the autosave guard so re-selecting the just-reset mode still
      // triggers an autosave (the guard only exists to stop failed-save loops).
      lastAutosavedModeRef.current = updated.run_mode;
      toast.success("System defaults restored");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to reset");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="absolute inset-0 flex flex-col">
      {/* Title bar is supplied by the parent WorkspacePanel — this sidebar
          only owns its content. Keeping the close button out avoids a
          double X next to the parent's. */}
      <ScrollArea className="h-0 flex-1">
        <SettingsContent className="@max-[22.5rem]/panel:space-y-3">
          {isLoading ? (
            <ConnectivityLoadingState />
          ) : !data ? (
            <ConnectivityLoadError
              message="Couldn’t load your connection settings."
              onRetry={() => setLoadAttempt((attempt) => attempt + 1)}
            />
          ) : (
            <>
              {(data.personal_copilot_available ||
                data.personal_copilot_connected) && (
                <PersonalCopilotPanel
                  showAdminDisabled={!data.personal_copilot_available}
                  onConnectionChange={reconcilePersonalCopilot}
                />
              )}

              <h3 className="text-sm font-semibold tracking-tight">Run mode</h3>

              <div className="settings-surface space-y-3 p-4">
                <ConnectivityModeSelector
                  value={pendingMode}
                  onValueChange={selectMode}
                  disabled={data.personal_copilot_active === true}
                />
                {data.personal_copilot_active ? (
                  <p className="border-primary/20 bg-primary/5 text-foreground rounded-md border p-2.5 text-xs leading-relaxed">
                    Personal Copilot is active, so agent calls use the system
                    Copilot proxy. Turn off personal credit above to edit
                    connection mode.
                  </p>
                ) : (
                  <p className="text-muted-foreground text-xs">
                    Your connection mode saves automatically.
                  </p>
                )}

                {data && (
                  <div className="text-muted-foreground flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs">
                    <Clock className="h-3 w-3" />
                    <span className="font-semibold tracking-wider uppercase">
                      System default
                    </span>
                    <span className="bg-muted rounded px-1.5 py-0.5 font-mono text-xs font-semibold tabular-nums">
                      {data.default_run_mode}
                    </span>
                    {data.run_mode_source === "user" && (
                      <span className="text-(--color-primary)">
                        &middot; Using your setting
                      </span>
                    )}
                  </div>
                )}
              </div>

              {pendingMode === "proxy" && (
                <div className="border-border/40 space-y-2 border-t pt-4">
                  <header className="space-y-1">
                    <Label
                      htmlFor="user-proxy-url"
                      className="text-foreground text-xs font-semibold"
                    >
                      Proxy base URL
                    </Label>
                  </header>
                  <Input
                    id="user-proxy-url"
                    type="url"
                    autoComplete="off"
                    spellCheck={false}
                    value={proxyUrl}
                    disabled={data.personal_copilot_active === true}
                    onChange={(e) => setProxyUrl(e.target.value)}
                    placeholder="Leave blank to use the system proxy"
                    aria-describedby="user-proxy-url-hint"
                    className={cn(
                      "h-10 rounded-md font-mono text-lg sm:text-xs",
                      proxyUrl ? "border-(--color-primary)/40" : ""
                    )}
                  />
                  <p
                    id="user-proxy-url-hint"
                    className="text-muted-foreground text-xs"
                  >
                    {data.personal_copilot_active
                      ? "Managed by your active personal Copilot connection."
                      : "Select Save connection to save the address."}
                  </p>
                </div>
              )}
            </>
          )}
        </SettingsContent>
      </ScrollArea>
      {!isLoading && data && (
        <SettingsFooter>
          <div className="grid grid-cols-2 gap-2">
            <Button
              type="button"
              onClick={handleSave}
              disabled={
                isSaving || !dirty || data.personal_copilot_active === true
              }
              className="min-h-touch h-auto min-w-0 whitespace-normal"
            >
              {isSaving ? (
                <>
                  <Loader2
                    className="h-4 w-4 animate-spin motion-reduce:animate-none"
                    aria-hidden="true"
                  />
                  Saving…
                </>
              ) : saved && !dirty ? (
                <>
                  <CheckCircle
                    className="h-4 w-4"
                    aria-hidden="true"
                  />
                  Saved
                </>
              ) : (
                <>
                  <Save className="h-4 w-4" />
                  Save connection
                </>
              )}
            </Button>

            <Button
              type="button"
              variant="ghost"
              onClick={handleReset}
              disabled={isSaving || data.personal_copilot_active === true}
              className="text-muted-foreground hover:text-foreground min-h-touch h-auto min-w-0 whitespace-normal"
            >
              <RotateCcw className="h-3 w-3" />
              Restore defaults
            </Button>
          </div>
        </SettingsFooter>
      )}
    </div>
  );
}
