"use client";

import { useState } from "react";
import { ChevronDown, GitFork } from "lucide-react";
import type { ZodType } from "zod";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import {
  COPILOT_USAGE_EXPLANATION,
  copilotSettingsSchema,
  githubHostSchema,
  type AnalysisSettings as EngineSettings,
} from "@/lib/code-analysis";
import { cn } from "@/lib/utils";

import {
  NO_COPILOT_DEFAULT,
  type CopilotDraft,
  type SettingsFormDraft,
} from "./limitDefinitions";
import { LimitInput } from "./LimitInput";

function CopilotPolicyList({
  id,
  label,
  entryConfig,
  options,
  selected,
  onChange,
}: {
  id: string;
  label: string;
  entryConfig?: { label: string; schema: ZodType<string> };
  options: string[];
  selected: string[];
  onChange: (selection: string[]) => void;
}) {
  const [entry, setEntry] = useState("");
  const [error, setError] = useState("");
  const [addedChoices, setAddedChoices] = useState<string[]>([]);
  const choices = [...new Set([...options, ...addedChoices, ...selected])];

  function addEntry() {
    if (!entryConfig) return;
    const result = entryConfig.schema.safeParse(entry.trim());
    if (!result.success) {
      setError(result.error.issues[0]?.message ?? "Enter a valid value.");
      return;
    }
    if (!choices.includes(result.data)) {
      setAddedChoices((current) => [...current, result.data]);
    }
    if (!selected.includes(result.data)) onChange([...selected, result.data]);
    setEntry("");
    setError("");
  }

  return (
    <div className="min-w-0 space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Popover>
        <PopoverTrigger asChild>
          <Button
            id={id}
            type="button"
            aria-label={label}
            variant="outline"
            className="w-full justify-between font-normal"
          >
            <span className="truncate">
              {selected.length === 1
                ? selected[0]
                : selected.length + " selected"}
            </span>
            <ChevronDown className="opacity-50" />
          </Button>
        </PopoverTrigger>
        <PopoverContent
          aria-label={label}
          align="start"
          className="w-72 max-w-[calc(100dvw-2rem)] space-y-2 p-3"
        >
          {choices.length > 0 ? (
            <div className="max-h-48 space-y-1 overflow-y-auto">
              {choices.map((choice) => (
                <label
                  key={choice}
                  className="flex cursor-pointer items-start gap-2 rounded px-1 py-1.5 text-sm"
                >
                  <input
                    className="mt-0.5 shrink-0 rounded"
                    type="checkbox"
                    checked={selected.includes(choice)}
                    onChange={(event) =>
                      onChange(
                        event.target.checked
                          ? [...selected, choice]
                          : selected.filter((value) => value !== choice)
                      )
                    }
                  />
                  <span className="min-w-0 wrap-anywhere">{choice}</span>
                </label>
              ))}
            </div>
          ) : !entryConfig ? (
            <p className="text-muted-foreground text-sm">
              No approved models available.
            </p>
          ) : null}
          {entryConfig && (
            <div className="flex gap-2">
              <Input
                aria-label={entryConfig.label}
                aria-invalid={Boolean(error)}
                placeholder={entryConfig.label}
                value={entry}
                onChange={(event) => {
                  setEntry(event.target.value);
                  setError("");
                }}
                onKeyDown={(event) => {
                  if (event.key !== "Enter" || !entry.trim()) return;
                  event.preventDefault();
                  addEntry();
                }}
              />
              <Button
                type="button"
                variant="outline"
                disabled={!entry.trim()}
                onClick={addEntry}
              >
                Add
              </Button>
            </div>
          )}
          {error && (
            <p
              className="text-destructive text-xs"
              role="alert"
            >
              {error}
            </p>
          )}
        </PopoverContent>
      </Popover>
    </div>
  );
}

export type CopilotValidationResult = ReturnType<
  typeof copilotSettingsSchema.safeParse
>;

export function CopilotPolicySection({
  policy,
  savedCopilot,
  approvedCopilotModels,
  copilotValidation,
  onChangeDraft,
}: {
  policy: CopilotDraft;
  savedCopilot: EngineSettings["copilot"];
  approvedCopilotModels: string[];
  copilotValidation: CopilotValidationResult;
  onChangeDraft: (
    updater: (current: SettingsFormDraft) => SettingsFormDraft
  ) => void;
}) {
  const updateCopilot = (updater: (current: CopilotDraft) => CopilotDraft) => {
    onChangeDraft((current) => ({
      ...current,
      copilot: updater(current.copilot),
    }));
  };

  return (
    <section
      aria-labelledby="copilot-policy-title"
      className="border-border bg-card overflow-hidden rounded-lg border shadow-sm"
    >
      <header className="border-border/70 bg-muted/25 flex items-start gap-3 border-b px-4 py-3.5">
        <GitFork
          className="text-primary mt-0.5 h-4 w-4 shrink-0"
          aria-hidden="true"
        />
        <div className="min-w-0 flex-1">
          <h4
            id="copilot-policy-title"
            className="text-sm font-semibold"
          >
            Copilot analysis policy
          </h4>
          <p className="text-muted-foreground mt-0.5 text-xs leading-relaxed">
            Govern account eligibility, approved models, and per-analysis safety
            limits.
          </p>
        </div>
        <div className="border-border bg-background/70 flex shrink-0 items-center gap-2 rounded-full border px-2.5 py-1.5">
          <Label
            htmlFor="analysis-copilot-enabled"
            className="text-xs font-semibold"
          >
            Enabled
          </Label>
          <Switch
            id="analysis-copilot-enabled"
            checked={policy.enabled}
            onCheckedChange={(enabled) =>
              updateCopilot((current) => ({ ...current, enabled }))
            }
          />
        </div>
      </header>
      <div className="space-y-4 p-4">
        <div className="border-border/70 bg-muted/20 text-muted-foreground rounded-md border px-3 py-2.5 text-xs leading-relaxed">
          {COPILOT_USAGE_EXPLANATION}
        </div>
        <CopilotPolicyList
          id="analysis-copilot-hosts"
          label="Allowed GitHub account hostnames"
          entryConfig={{
            label: "New tenant hostname",
            schema: githubHostSchema,
          }}
          options={savedCopilot.allowed_github_hosts}
          selected={policy.allowed_github_hosts}
          onChange={(allowed_github_hosts) =>
            updateCopilot((current) => ({
              ...current,
              allowed_github_hosts,
            }))
          }
        />
        <div className="grid gap-4 @lg/analysis:grid-cols-2">
          <CopilotPolicyList
            id="analysis-copilot-models"
            label="Allowed Copilot models"
            options={[...approvedCopilotModels, ...savedCopilot.allowed_models]}
            selected={policy.allowed_models}
            onChange={(allowed_models) =>
              updateCopilot((current) => ({
                ...current,
                allowed_models,
                default_model:
                  current.default_model &&
                  allowed_models.includes(current.default_model)
                    ? current.default_model
                    : null,
              }))
            }
          />
          <div className="space-y-1.5">
            <Label htmlFor="analysis-copilot-default">
              Default Copilot model
            </Label>
            <Select
              disabled={policy.allowed_models.length === 0}
              value={
                policy.default_model === null
                  ? NO_COPILOT_DEFAULT
                  : "model:" + policy.default_model
              }
              onValueChange={(value) =>
                updateCopilot((current) => ({
                  ...current,
                  default_model:
                    value === NO_COPILOT_DEFAULT
                      ? null
                      : value.slice("model:".length),
                }))
              }
            >
              <SelectTrigger
                id="analysis-copilot-default"
                aria-describedby="analysis-copilot-help"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NO_COPILOT_DEFAULT}>
                  No default model
                </SelectItem>
                {policy.allowed_models.map((model) => (
                  <SelectItem
                    key={model}
                    value={"model:" + model}
                  >
                    {model}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <LimitInput
            field={{
              key: "copilot-tokens",
              label: "Reported token threshold",
              description:
                "Observed tokens per distinct repository, pooled across the analysis.",
              unit: "tokens",
            }}
            value={policy.max_tokens}
            error={
              copilotValidation.success
                ? undefined
                : copilotValidation.error.issues.find(
                      (issue) => issue.path[0] === "max_tokens"
                    )
                  ? "Enter a positive whole number."
                  : undefined
            }
            onChange={(value) =>
              updateCopilot((current) => ({
                ...current,
                max_tokens: value,
              }))
            }
          />
          <LimitInput
            field={{
              key: "copilot-tools",
              label: "Source tool limit",
              description:
                "Source calls per distinct repository, pooled across the analysis.",
              unit: "calls",
            }}
            value={policy.max_tool_calls}
            error={
              copilotValidation.success
                ? undefined
                : copilotValidation.error.issues.find(
                      (issue) => issue.path[0] === "max_tool_calls"
                    )
                  ? "Enter a positive whole number."
                  : undefined
            }
            onChange={(value) =>
              updateCopilot((current) => ({
                ...current,
                max_tool_calls: value,
              }))
            }
          />
        </div>
        <p
          id="analysis-copilot-help"
          role={copilotValidation.success ? undefined : "alert"}
          className={cn(
            "rounded-md border px-3 py-2 text-xs leading-relaxed",
            copilotValidation.success
              ? "border-border/70 bg-muted/20 text-muted-foreground"
              : "border-destructive/30 bg-destructive/5 text-destructive"
          )}
        >
          {copilotValidation.success
            ? "Each user supplies their own token. Enabling this policy also requires a verified analysis worker."
            : copilotValidation.error.issues[0]?.message}
        </p>
      </div>
    </section>
  );
}
