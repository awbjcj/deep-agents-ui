"use client";

import { UrlOverridesSection } from "@/app/components/admin/ConnectivitySettingsSections";
import { RunModeSection } from "@/app/components/admin/RunModeSection";
import { PersonalCopilotAdminSection } from "@/app/components/admin/PersonalCopilotAdminSection";

/** Default connection routing and provider endpoints. */
export function RuntimeSection() {
  return (
    <div className="space-y-6">
      <RunModeSection />
      <PersonalCopilotAdminSection />
      <UrlOverridesSection />
    </div>
  );
}
