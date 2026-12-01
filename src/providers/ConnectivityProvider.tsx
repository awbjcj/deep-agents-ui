"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { apiGetUserConnectivity, type RunMode } from "@/lib/auth";
import { useAuth } from "@/providers/AuthProvider";
import { useNotifications } from "@/providers/NotificationsProvider";

interface ConnectivityContextValue {
  /** Current effective run mode, or null until the first fetch resolves. */
  runMode: RunMode | null;
  /** Convenience flag for gating proxy-only behaviour. */
  isProxyMode: boolean;
  /**
   * Whether chat attachments may be uploaded right now. Always true outside
   * Proxy mode; under Proxy it follows the admin switch resolved by the
   * backend. Fails open (true) while loading or on a fetch error — the upload
   * endpoint enforces the same policy, so a permissive UI can only produce a
   * 403, never an unauthorized upload.
   */
  attachmentsEnabled: boolean;
  uploadMaxMb?: number;
  isLoading: boolean;
  /** Refetch connectivity from the server. */
  refresh: () => Promise<void>;
  /**
   * Optimistically update the run mode without a round trip — used by the
   * connectivity sidebar so other consumers (the chat composer) react to a
   * mode change immediately.
   */
  setRunModeLocal: (mode: RunMode) => void;
  personalCopilotAvailable: boolean;
  personalCopilotConnected: boolean;
  personalCopilotActive: boolean;
  personalCopilotGithubLogin: string | null;
  personalCopilotStatus: string;
}

const ConnectivityContext = createContext<ConnectivityContextValue | null>(
  null
);

export function ConnectivityProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [runMode, setRunMode] = useState<RunMode | null>(null);
  // The admin switch, kept separate from the effective flag so an optimistic
  // run-mode change re-derives attachment availability without a round trip.
  const [proxyAttachmentsEnabled, setProxyAttachmentsEnabled] = useState(true);
  const [uploadMaxMb, setUploadMaxMb] = useState<number>();
  const [isLoading, setIsLoading] = useState(false);
  const [personalCopilot, setPersonalCopilot] = useState({
    available: false,
    connected: false,
    active: false,
    githubLogin: null as string | null,
    status: "disconnected",
  });
  // Only the latest request may commit, so a slow response for a previous
  // session cannot overwrite the current account's connectivity.
  const requestRef = useRef(0);

  const refresh = useCallback(async () => {
    const request = ++requestRef.current;
    if (!user?.access_token) {
      setRunMode(null);
      setUploadMaxMb(undefined);
      setPersonalCopilot({
        available: false,
        connected: false,
        active: false,
        githubLogin: null,
        status: "disconnected",
      });
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    try {
      const res = await apiGetUserConnectivity();
      if (request !== requestRef.current) return;
      setRunMode(res.run_mode);
      setProxyAttachmentsEnabled(res.proxy_attachments_enabled ?? true);
      setUploadMaxMb(res.upload_max_mb);
      setPersonalCopilot({
        available: res.personal_copilot_available ?? false,
        connected: res.personal_copilot_connected ?? false,
        active: res.personal_copilot_active ?? false,
        githubLogin: res.personal_copilot_github_login ?? null,
        status: res.personal_copilot_status ?? "disconnected",
      });
    } catch {
      // Best effort: keep the previous value. Attachment gating fails open
      // (enabled) so a transient fetch error never strands the upload UI.
    } finally {
      if (request === requestRef.current) setIsLoading(false);
    }
  }, [user?.access_token]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // Personal Copilot failures (auth, quota, admin revoke) arrive as
  // notifications; refetch so the header badge and Usage callout follow them.
  const { notifications } = useNotifications();
  const personalCopilotAlerts = useMemo(
    () =>
      notifications
        .filter((n) => n.code.startsWith("personal_copilot_"))
        .map((n) => n.id)
        .join(","),
    [notifications]
  );
  useEffect(() => {
    if (personalCopilotAlerts) void refresh();
  }, [personalCopilotAlerts, refresh]);

  const setRunModeLocal = useCallback((mode: RunMode) => {
    setRunMode(mode);
  }, []);

  const value = useMemo<ConnectivityContextValue>(
    () => ({
      runMode,
      isProxyMode: runMode === "proxy",
      attachmentsEnabled: runMode === "proxy" ? proxyAttachmentsEnabled : true,
      uploadMaxMb,
      isLoading,
      refresh,
      setRunModeLocal,
      personalCopilotAvailable: personalCopilot.available,
      personalCopilotConnected: personalCopilot.connected,
      personalCopilotActive: personalCopilot.active,
      personalCopilotGithubLogin: personalCopilot.githubLogin,
      personalCopilotStatus: personalCopilot.status,
    }),
    [
      runMode,
      proxyAttachmentsEnabled,
      uploadMaxMb,
      isLoading,
      refresh,
      setRunModeLocal,
      personalCopilot,
    ]
  );

  return (
    <ConnectivityContext.Provider value={value}>
      {children}
    </ConnectivityContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useConnectivity(): ConnectivityContextValue {
  const ctx = useContext(ConnectivityContext);
  if (!ctx) {
    throw new Error(
      "useConnectivity must be used within a ConnectivityProvider"
    );
  }
  return ctx;
}
