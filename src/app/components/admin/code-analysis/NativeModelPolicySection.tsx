"use client";

import { Cpu } from "lucide-react";

import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { TierModelEntry } from "@/lib/auth";
import type { AnalysisSettings as EngineSettings } from "@/lib/code-analysis";
import { cn } from "@/lib/utils";

import {
  ACCOUNT_MODEL,
  analysisModelValue,
  type SettingsFormDraft,
} from "./limitDefinitions";
import { LimitInput } from "./LimitInput";

export function NativeModelPolicySection({
  draft,
  savedOverride,
  allowedModels,
  overrideInvalid,
  fieldErrors,
  onChangeDraft,
}: {
  draft: SettingsFormDraft;
  savedOverride: EngineSettings["model_override"];
  allowedModels: Map<string, TierModelEntry> | null;
  overrideInvalid: boolean;
  fieldErrors: Record<string, string>;
  onChangeDraft: (
    updater: (current: SettingsFormDraft) => SettingsFormDraft
  ) => void;
}) {
  const savedOverrideValue = analysisModelValue(savedOverride);

  return (
    <section className="border-border bg-card overflow-hidden rounded-lg border shadow-sm">
      <header className="border-border/70 bg-muted/25 flex items-start gap-3 border-b px-4 py-3.5">
        <Cpu
          className="text-primary mt-0.5 h-4 w-4 shrink-0"
          aria-hidden="true"
        />
        <div>
          <h4 className="text-sm font-semibold">Native model policy</h4>
          <p className="text-muted-foreground mt-0.5 text-xs leading-relaxed">
            Bound native Deep Agent work and optionally enforce an approved
            model.
          </p>
        </div>
      </header>
      <div className="grid gap-4 p-4 @lg/analysis:grid-cols-2">
        <LimitInput
          field={{
            key: "native-tokens",
            label: "Token budget",
            description:
              "Model tokens per distinct repository, pooled across the analysis.",
            unit: "tokens",
          }}
          value={draft.native_max_tokens}
          error={fieldErrors["native-tokens"]}
          onChange={(value) =>
            onChangeDraft((current) => ({
              ...current,
              native_max_tokens: value,
            }))
          }
        />
        <LimitInput
          field={{
            key: "native-tools",
            label: "Tool-call budget",
            description:
              "Calls per distinct repository, pooled across the analysis.",
            unit: "calls",
          }}
          value={draft.native_max_tool_calls}
          error={fieldErrors["native-tools"]}
          onChange={(value) =>
            onChangeDraft((current) => ({
              ...current,
              native_max_tool_calls: value,
            }))
          }
        />
        <div className="space-y-1.5 @lg/analysis:col-span-2">
          <Label htmlFor="analysis-override-model">Deep Agent model</Label>
          <Select
            value={draft.override_model}
            onValueChange={(value) =>
              onChangeDraft((current) => ({
                ...current,
                override_model: value,
              }))
            }
          >
            <SelectTrigger
              id="analysis-override-model"
              aria-describedby="analysis-model-override-help"
              aria-invalid={overrideInvalid}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ACCOUNT_MODEL}>
                Use each account’s approved model
              </SelectItem>
              {savedOverride && !allowedModels?.has(savedOverrideValue) && (
                <SelectItem
                  value={savedOverrideValue}
                  disabled={allowedModels !== null}
                >
                  {savedOverride.provider}/{savedOverride.model}
                </SelectItem>
              )}
              {Array.from(allowedModels ?? [], ([value, model]) => (
                <SelectItem
                  key={value}
                  value={value}
                >
                  {model.provider}/{model.model}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p
            id="analysis-model-override-help"
            className={cn(
              "text-xs leading-relaxed",
              overrideInvalid ? "text-destructive" : "text-muted-foreground"
            )}
            role={overrideInvalid ? "alert" : undefined}
          >
            {allowedModels === null
              ? "Could not load approved models. Reload settings to try again."
              : overrideInvalid
                ? "The saved model is unavailable for one or more tiers. Choose an approved model to save."
                : "A global model must be approved for both Developer and Admin tiers."}
          </p>
        </div>
      </div>
    </section>
  );
}
