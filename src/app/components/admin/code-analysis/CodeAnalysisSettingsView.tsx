"use client";

import { AlertCircle, Bot, Loader2, RefreshCw, Save } from "lucide-react";

import { SectionHeader } from "@/app/components/admin/primitives";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { TierModelEntry } from "@/lib/auth";
import {
  ANALYSIS_ENGINE_LABELS,
  engineIdSchema,
  type AnalysisSettings as EngineSettings,
  type EngineCatalog,
} from "@/lib/code-analysis";

import {
  CopilotPolicySection,
  type CopilotValidationResult,
} from "./CopilotPolicySection";
import { EngineReadiness } from "./EngineReadiness";
import {
  isWorkerEngineBlocker,
  type SettingsFormDraft,
} from "./limitDefinitions";
import { MatlabSettingsSection } from "./MatlabSettingsSection";
import { NativeModelPolicySection } from "./NativeModelPolicySection";
import { WorkerLimitsSection } from "./WorkerLimitsSection";

export type CodeAnalysisFormState = {
  saved: EngineSettings;
  draft: SettingsFormDraft;
};

/** Presentational view for CodeAnalysisSettings, shared with SSR contract tests. */
export function CodeAnalysisSettingsView({
  loading,
  loadError,
  formState,
  catalog,
  allowedModels,
  saving,
  dirty,
  overrideInvalid,
  approvedCopilotModels,
  copilotValidation,
  fieldErrors,
  onRetry,
  onSave,
  onChangeDraft,
}: {
  loading: boolean;
  loadError: string | null;
  formState: CodeAnalysisFormState | null;
  catalog: EngineCatalog | null;
  allowedModels: Map<string, TierModelEntry> | null;
  saving: boolean;
  dirty: boolean;
  overrideInvalid: boolean;
  approvedCopilotModels: string[];
  copilotValidation: CopilotValidationResult | null;
  fieldErrors: Record<string, string>;
  onRetry: () => void;
  onSave: () => void;
  onChangeDraft: (
    updater: (current: SettingsFormDraft) => SettingsFormDraft
  ) => void;
}) {
  return (
    <div className="@container/analysis min-w-0 space-y-5">
      <SectionHeader
        title="Analysis settings"
        subtitle="Set defaults and resource limits for new code analysis runs."
      />

      {loading ? (
        <div
          className="border-border bg-card text-muted-foreground flex items-center justify-center gap-2 rounded-lg border py-10 text-sm"
          role="status"
        >
          <Loader2
            className="h-4 w-4 animate-spin"
            aria-hidden="true"
          />
          Loading analysis settings…
        </div>
      ) : loadError || !formState || !copilotValidation ? (
        <div
          className="border-destructive/35 bg-destructive/5 rounded-lg border p-4"
          role="alert"
        >
          <div className="flex items-start gap-3">
            <AlertCircle
              className="text-destructive mt-0.5 h-4 w-4 shrink-0"
              aria-hidden="true"
            />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold">Settings unavailable</p>
              <p className="text-muted-foreground mt-1 text-xs leading-relaxed">
                {loadError ?? "The settings response was incomplete."}
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onRetry}
            >
              <RefreshCw aria-hidden="true" /> Retry
            </Button>
          </div>
        </div>
      ) : (
        <fieldset
          className="min-w-0 space-y-4"
          disabled={saving}
        >
          <section className="border-border bg-card overflow-hidden rounded-lg border shadow-sm">
            <header className="border-border/70 bg-muted/25 flex items-start gap-3 border-b px-4 py-3.5">
              <Bot
                className="text-primary mt-0.5 h-4 w-4 shrink-0"
                aria-hidden="true"
              />
              <div>
                <h4 className="text-sm font-semibold">Analysis engine</h4>
                <p className="text-muted-foreground mt-0.5 text-xs leading-relaxed">
                  Set the default path for new analyses and confirm live
                  readiness.
                </p>
              </div>
            </header>
            <div className="grid gap-4 p-4 @3xl/analysis:grid-cols-[minmax(0,0.7fr)_minmax(0,1.3fr)]">
              <div className="space-y-1.5">
                <Label htmlFor="analysis-default-engine">Default engine</Label>
                <Select
                  value={formState.draft.default_engine}
                  onValueChange={(value) => {
                    const parsedEngine = engineIdSchema.safeParse(value);
                    if (!parsedEngine.success) return;
                    onChangeDraft((current) => ({
                      ...current,
                      default_engine: parsedEngine.data,
                    }));
                  }}
                >
                  <SelectTrigger id="analysis-default-engine">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(["copilot", "deep_agent"] as const).map((engine) => {
                      const readiness = catalog?.engines.find(
                        (item) => item.id === engine
                      );
                      const workerUnavailable = Boolean(
                        readiness &&
                        !readiness.ready &&
                        (readiness.blockers.length === 0 ||
                          readiness.blockers.some(isWorkerEngineBlocker))
                      );
                      const copilotDisabledInDraft =
                        engine === "copilot" &&
                        !formState.draft.copilot.enabled;
                      const optionDisabled =
                        workerUnavailable || copilotDisabledInDraft;
                      return (
                        <SelectItem
                          key={engine}
                          value={engine}
                          disabled={optionDisabled}
                        >
                          {ANALYSIS_ENGINE_LABELS[engine]}
                          {workerUnavailable
                            ? " (unavailable)"
                            : copilotDisabledInDraft
                              ? " (disabled)"
                              : ""}
                        </SelectItem>
                      );
                    })}
                  </SelectContent>
                </Select>
                <p className="text-muted-foreground text-xs leading-relaxed">
                  Users can choose another ready engine for an individual
                  session.
                </p>
              </div>
              <EngineReadiness catalog={catalog} />
            </div>
          </section>

          <NativeModelPolicySection
            draft={formState.draft}
            savedOverride={formState.saved.model_override}
            allowedModels={allowedModels}
            overrideInvalid={overrideInvalid}
            fieldErrors={fieldErrors}
            onChangeDraft={onChangeDraft}
          />

          <CopilotPolicySection
            policy={formState.draft.copilot}
            savedCopilot={formState.saved.copilot}
            approvedCopilotModels={approvedCopilotModels}
            copilotValidation={copilotValidation}
            onChangeDraft={onChangeDraft}
          />

          <MatlabSettingsSection
            matlab={formState.draft.matlab}
            fieldErrors={fieldErrors}
            onChangeDraft={onChangeDraft}
          />

          <WorkerLimitsSection
            limits={formState.draft.limits}
            fieldErrors={fieldErrors}
            onChangeDraft={onChangeDraft}
          />

          <div className="border-border bg-card flex flex-wrap items-center justify-between gap-3 rounded-lg border px-4 py-3 shadow-sm @lg/panel:bottom-3 @lg/panel:z-10 @lg/panel:[@media(min-height:700px)]:sticky">
            {Object.keys(fieldErrors).length > 0 ? (
              <p
                className="text-destructive m-0 text-xs font-medium"
                role="alert"
              >
                Fix the highlighted settings before saving.
              </p>
            ) : (
              <p
                className="text-muted-foreground m-0 text-xs"
                aria-live="polite"
              >
                {dirty ? "Unsaved changes" : "All settings are up to date"}
              </p>
            )}
            <Button
              type="button"
              onClick={onSave}
              className="min-h-touch h-auto max-w-full whitespace-normal @max-md/panel:w-full"
              disabled={
                saving ||
                !dirty ||
                overrideInvalid ||
                !copilotValidation.success
              }
            >
              {saving ? (
                <Loader2
                  className="animate-spin"
                  aria-hidden="true"
                />
              ) : (
                <Save aria-hidden="true" />
              )}
              {saving ? "Saving…" : "Save analysis settings"}
            </Button>
          </div>
        </fieldset>
      )}
    </div>
  );
}
