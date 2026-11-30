"use client";

import { SettingsContent } from "./settings/SettingsLayout";

import { useState, type ComponentType } from "react";
import {
  Activity,
  Code2,
  Database,
  GitBranch,
  Layers,
  Mail,
  Search,
  Sliders,
  Wrench,
  Users,
} from "lucide-react";

import { ScrollArea } from "@/components/ui/scroll-area";
import { SettingsPanel } from "./settings/SettingsPanel";
import { SettingsDrafts } from "./settings/SettingsDrafts";
import { useSettingsLeaveGuard } from "./settings/useSettingsDrafts";
import { useAuth } from "@/providers/AuthProvider";

import { PeopleSection } from "@/app/components/admin/PeopleSection";
import { ScopesSection } from "@/app/components/admin/ScopesSection";
import { RuntimeSection } from "@/app/components/admin/RuntimeSection";
import { TiersSection } from "@/app/components/admin/TiersSection";
import { SearchSection } from "@/app/components/admin/SearchSection";
import { NewsletterSection } from "@/app/components/admin/NewsletterSection";
import { SourcesSection } from "@/app/components/admin/SourcesSection";
import { ToolPermissionsSection } from "@/app/components/admin/ToolPermissionsSection";
import { RlDatasetSection } from "@/app/components/admin/RlDatasetSection";
import { CodeAnalysisSettings } from "@/app/components/admin/CodeAnalysisSettings";

type AdminTab =
  | "users"
  | "scopes"
  | "library"
  | "newsletters"
  | "runmode"
  | "code-analysis"
  | "tiers"
  | "tools"
  | "scm"
  | "rl-dataset";

const TABS: readonly {
  id: AdminTab;
  label: string;
  description: string;
  icon?: ComponentType<{ className?: string }>;
}[] = [
  {
    id: "users",
    label: "People",
    icon: Users,
    description: "Manage accounts, assign roles, and decide who can sign up.",
  },
  {
    id: "tiers",
    label: "Models",
    icon: Sliders,
    description: "Choose which models each role can use and set usage limits.",
  },
  {
    id: "tools",
    label: "Tools",
    icon: Wrench,
    description: "Choose which tools each role can use.",
  },
  {
    id: "runmode",
    label: "Runtime",
    icon: Activity,
    description: "Set how the app connects to model providers.",
  },
  {
    id: "code-analysis",
    label: "Code analysis",
    icon: Code2,
    description:
      "Choose analysis engines and set limits for jobs and model use.",
  },
  {
    id: "scopes",
    label: "Memories",
    icon: Layers,
    description: "Choose who can access each shared memory group.",
  },
  {
    id: "library",
    label: "Search",
    icon: Search,
    description:
      "Manage library documents and how the app indexes them for search.",
  },
  {
    id: "scm",
    label: "Sources",
    icon: GitBranch,
    description:
      "Set up code servers and choose which attachments users can access.",
  },
  {
    id: "newsletters",
    label: "Newsletters",
    icon: Mail,
    description: "Write and send email updates to users.",
  },
  {
    id: "rl-dataset",
    label: "RL Dataset",
    icon: Database,
    description:
      "Review anonymized chat runs and ratings, then export them as JSONL.",
  },
];

const SECTIONS: Record<AdminTab, ComponentType> = {
  users: PeopleSection,
  scopes: ScopesSection,
  library: SearchSection,
  newsletters: NewsletterSection,
  runmode: RuntimeSection,
  "code-analysis": CodeAnalysisSettings,
  tiers: TiersSection,
  tools: ToolPermissionsSection,
  scm: SourcesSection,
  "rl-dataset": RlDatasetSection,
};

interface AdminPanelProps {
  onClose: () => void;
  onDirtyChange?: (dirty: boolean) => void;
  expanded?: boolean;
  onToggleExpanded?: () => void;
}

/** Admin forms share responsive navigation and account-scoped draft protection. */
export function AdminPanel(props: AdminPanelProps) {
  const { user } = useAuth();
  return (
    <SettingsDrafts
      key={user?.user_id ?? "signed-out"}
      onDirtyChange={props.onDirtyChange}
    >
      <AdminPanelContent {...props} />
    </SettingsDrafts>
  );
}

function AdminPanelContent({
  onClose,
  expanded = false,
  onToggleExpanded,
}: AdminPanelProps) {
  const [active, setActive] = useState<AdminTab>("users");
  const ActiveSection = SECTIONS[active];
  const confirmLeave = useSettingsLeaveGuard();

  return (
    <SettingsPanel
      title="Admin console"
      tabs={TABS}
      active={active}
      onSelect={(next) => {
        if (next !== active && confirmLeave()) setActive(next);
      }}
      idPrefix="admin"
      navigationLabel="Admin sections"
      onClose={onClose}
      expanded={expanded}
      onToggleExpanded={onToggleExpanded}
    >
      {/* Only the active section is mounted, so an unopened section never
          issues its requests. */}
      <ScrollArea
        key={active}
        className="h-0 flex-1 [&_[data-slot=scroll-area-viewport]>div]:block!"
      >
        <SettingsContent>
          <ActiveSection />
        </SettingsContent>
      </ScrollArea>
    </SettingsPanel>
  );
}
