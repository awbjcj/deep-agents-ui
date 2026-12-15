"use client";

import { Layers3 } from "lucide-react";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";

import {
  MATLAB_LIMITS,
  type MatlabDraft,
  type SettingsFormDraft,
} from "./limitDefinitions";
import { LimitInput } from "./LimitInput";

export function MatlabSettingsSection({
  matlab,
  fieldErrors,
  onChangeDraft,
}: {
  matlab: MatlabDraft;
  fieldErrors: Record<string, string>;
  onChangeDraft: (
    updater: (current: SettingsFormDraft) => SettingsFormDraft
  ) => void;
}) {
  const updateMatlab = (updater: (current: MatlabDraft) => MatlabDraft) => {
    onChangeDraft((current) => ({
      ...current,
      matlab: updater(current.matlab),
    }));
  };

  return (
    <section className="border-border bg-card overflow-hidden rounded-lg border shadow-sm">
      <header className="border-border/70 bg-muted/25 flex items-start gap-3 border-b px-4 py-3.5">
        <Layers3
          className="text-primary mt-0.5 h-4 w-4 shrink-0"
          aria-hidden="true"
        />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h4 className="text-sm font-semibold">MATLAB and Simulink</h4>
              <p className="text-muted-foreground mt-0.5 text-xs leading-relaxed">
                Enable isolated native model inspection and bound dependency
                materialization.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Label
                htmlFor="analysis-matlab-enabled"
                className="text-xs"
              >
                Enabled
              </Label>
              <Switch
                id="analysis-matlab-enabled"
                checked={matlab.enabled}
                onCheckedChange={(enabled) =>
                  updateMatlab((current) => ({ ...current, enabled }))
                }
              />
            </div>
          </div>
        </div>
      </header>
      <div className="space-y-5 p-4">
        <div className="grid gap-4 @lg/analysis:grid-cols-2">
          <div className="space-y-1.5 @lg/analysis:col-span-2">
            <Label htmlFor="analysis-matlab-dependency-servers">
              Dependency server IDs
            </Label>
            <Input
              id="analysis-matlab-dependency-servers"
              value={matlab.dependency_server_ids}
              placeholder="gerrit-primary, gitlab-main, plastic-main"
              aria-describedby="analysis-matlab-dependency-servers-help"
              aria-invalid={Boolean(fieldErrors["matlab-dependency-servers"])}
              onChange={(event) =>
                updateMatlab((current) => ({
                  ...current,
                  dependency_server_ids: event.target.value,
                }))
              }
            />
            <p
              id="analysis-matlab-dependency-servers-help"
              role={
                fieldErrors["matlab-dependency-servers"] ? "alert" : undefined
              }
              className={cn(
                "text-xs leading-relaxed",
                fieldErrors["matlab-dependency-servers"]
                  ? "text-destructive"
                  : "text-muted-foreground"
              )}
            >
              {fieldErrors["matlab-dependency-servers"] ??
                "Comma-separated IDs of enabled Gerrit, GitLab, GitHub or Plastic SCM servers allowed for runtime dependencies."}
            </p>
          </div>
          <div className="border-border/70 bg-muted/20 rounded-md border px-3 py-2.5 @lg/analysis:col-span-2">
            <p className="text-foreground text-xs font-semibold">
              Concurrent MATLAB processes
            </p>
            <p className="text-muted-foreground mt-1 text-xs leading-relaxed">
              Fixed at one isolated process per worker to preserve session
              boundaries.
            </p>
          </div>
          {MATLAB_LIMITS.map((field) => (
            <LimitInput
              key={field.key}
              id={`analysis-matlab-${field.key}`}
              field={field}
              value={matlab.limits[field.key]}
              error={fieldErrors[`matlab-${field.key}`]}
              onChange={(value) =>
                updateMatlab((current) => ({
                  ...current,
                  limits: { ...current.limits, [field.key]: value },
                }))
              }
            />
          ))}
        </div>
      </div>
    </section>
  );
}
