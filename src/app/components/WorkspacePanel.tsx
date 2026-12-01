"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Bot,
  BookOpen,
  Gauge,
  Image,
  KeyRound,
  MessagesSquare,
  PlugZap,
  Wrench,
} from "lucide-react";
import { ModelSidebar } from "@/app/components/ModelSidebar";
import { TokenManagementSidebar } from "@/app/components/TokenManagementSidebar";
import { ConnectivitySidebar } from "@/app/components/ConnectivitySidebar";
import { ToolPermissionsSidebar } from "@/app/components/ToolPermissionsSidebar";
import { SkillsSidebar } from "@/app/components/SkillsSidebar";
import { SourceAttachmentsSidebar } from "@/app/components/SourceAttachmentsSidebar";
import { UsageSidebar } from "@/app/components/UsageSidebar";
import { ChatChannelSettings } from "@/app/components/chat-channels/ChatChannelSettings";
import { useAuth } from "@/providers/AuthProvider";
import { readBrowserStorage, writeBrowserStorage } from "@/lib/browserStorage";
import { SettingsPanel } from "./settings/SettingsPanel";
import { SettingsDrafts } from "./settings/SettingsDrafts";
import { useSettingsLeaveGuard } from "./settings/useSettingsDrafts";
import { useNotifications } from "@/app/hooks/useNotifications";

export type WorkspaceTab =
  | "models"
  | "usage"
  | "tools"
  | "skills"
  | "tokens"
  | "bots"
  | "connectivity"
  | "attachments";

interface WorkspacePanelProps {
  threadId?: string | null;
  /** Tab to show on mount; falls back to "models" if undefined. */
  initialTab?: WorkspaceTab;
  /** Token-section deep link (e.g. "graph" / "jira") passed through to TokenManagementSidebar. */
  initialTokenFocus?: string | null;
  onTokenFocusConsumed?: () => void;
  onClose: () => void;
  onCreateWithAgent: () => void;
  onDirtyChange: (dirty: boolean) => void;
  expanded?: boolean;
  onToggleExpanded?: () => void;
  onEditingChange?: (editing: boolean) => void;
}

interface TabDef {
  id: WorkspaceTab;
  label: string;
  icon: typeof Bot;
  description: string;
}

const TABS: TabDef[] = [
  {
    id: "models",
    label: "Models",
    icon: Bot,
    description:
      "Choose a model, how much it thinks, and how many steps it can take.",
  },
  {
    id: "usage",
    label: "Usage",
    icon: Gauge,
    description: "Check your weekly budget and review model usage over time.",
  },
  {
    id: "tools",
    label: "Tools",
    icon: Wrench,
    description: "Choose which of your available tools the agent can use.",
  },
  {
    id: "skills",
    label: "Skills",
    icon: BookOpen,
    description: "Write and save instructions the agent can use again.",
  },
  {
    id: "tokens",
    label: "Tokens",
    icon: KeyRound,
    description:
      "Add or update the tokens that let the agent use other services.",
  },
  {
    id: "bots",
    label: "Bots",
    icon: MessagesSquare,
    description: "Link Teams, Slack, or Telegram to chat with the agent there.",
  },
  {
    id: "connectivity",
    label: "Connections",
    icon: PlugZap,
    description: "Choose how the app connects to its models.",
  },
  {
    id: "attachments",
    label: "Attachments",
    icon: Image,
    description:
      "Choose whether the agent can fetch images. See what each service allows.",
  },
];

const STORAGE_KEY = "vsda_workspace_tab";
// The Bots tab replaced the Teams tab; keep a remembered "teams" selection.
const LEGACY_TABS: Record<string, WorkspaceTab> = { teams: "bots" };

/** Account-scoped workspace forms share navigation and unsaved-change protection. */
export function WorkspacePanel(props: WorkspacePanelProps) {
  const { user } = useAuth();
  return (
    <SettingsDrafts
      key={user?.user_id ?? "signed-out"}
      onDirtyChange={props.onDirtyChange}
    >
      <WorkspacePanelContent {...props} />
    </SettingsDrafts>
  );
}

function WorkspacePanelContent({
  threadId,
  initialTab,
  initialTokenFocus,
  onTokenFocusConsumed,
  onClose,
  onCreateWithAgent,
  expanded = false,
  onToggleExpanded,
  onEditingChange,
}: WorkspacePanelProps) {
  const { user } = useAuth();
  const { connectivityFocusNonce } = useNotifications();
  const lastConnectivityFocus = useRef(connectivityFocusNonce);
  const [teamsTokenFocus, setTeamsTokenFocus] = useState<string | null>(null);
  const confirmLeave = useSettingsLeaveGuard();
  // Remember the last-opened tab across sessions so a user doing iterative
  // token edits → model tweaks doesn't have to re-find the tab each time.
  const [active, setActive] = useState<WorkspaceTab>(() => {
    if (initialTab) return initialTab;
    if (typeof window === "undefined") return "models";
    const raw = readBrowserStorage(STORAGE_KEY);
    const stored = (raw && LEGACY_TABS[raw]) ?? (raw as WorkspaceTab | null);
    if (stored && TABS.some((t) => t.id === stored)) return stored;
    return "models";
  });
  const changeTab = useCallback(
    (next: WorkspaceTab) => {
      if (active === next) return;
      if (!confirmLeave()) return;
      setActive(next);
    },
    [active, confirmLeave]
  );

  // If the parent escalates `initialTab` after mount (e.g. notification deep
  // link asks for "tokens"), honour that without trashing user prefs.
  useEffect(() => {
    if (!initialTab) return;
    changeTab(initialTab);
    // A deep link is a navigation event, not a controlled tab value.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialTab]);

  useEffect(() => {
    if (lastConnectivityFocus.current === connectivityFocusNonce) return;
    lastConnectivityFocus.current = connectivityFocusNonce;
    changeTab("connectivity");
  }, [changeTab, connectivityFocusNonce]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    writeBrowserStorage(STORAGE_KEY, active);
  }, [active]);

  const manageTeamsToken = () => {
    if (!confirmLeave()) return;
    setTeamsTokenFocus("graph");
    setActive("tokens");
  };

  return (
    <SettingsPanel
      title="Workspace"
      tabs={TABS}
      active={active}
      onSelect={changeTab}
      idPrefix="workspace"
      navigationLabel="Workspace sections"
      onClose={onClose}
      expanded={expanded}
      onToggleExpanded={onToggleExpanded}
    >
      {/* Mount only the selected destination so inactive forms never fetch. */}
      {active === "models" && <ModelSidebar threadId={threadId} />}
      {active === "usage" && <UsageSidebar threadId={threadId} />}
      {active === "tools" && <ToolPermissionsSidebar />}
      {active === "skills" && (
        <SkillsSidebar
          onCreateWithAgent={onCreateWithAgent}
          onEditingChange={onEditingChange}
        />
      )}
      {active === "tokens" && (
        <TokenManagementSidebar
          initialFocus={teamsTokenFocus ?? initialTokenFocus}
          onFocusConsumed={() => {
            setTeamsTokenFocus(null);
            onTokenFocusConsumed?.();
          }}
        />
      )}
      {active === "bots" && user && (
        <ChatChannelSettings
          key={user.user_id}
          accountId={user.user_id}
          onManageToken={manageTeamsToken}
        />
      )}
      {active === "connectivity" && <ConnectivitySidebar />}
      {active === "attachments" && <SourceAttachmentsSidebar />}
    </SettingsPanel>
  );
}
