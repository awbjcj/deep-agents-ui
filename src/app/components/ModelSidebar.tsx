"use client";

import { SettingsContent, SettingsFooter } from "./settings/SettingsLayout";
import { ModelPresetDialog } from "./ModelPresetDialog";

import {
  SettingsLoading,
  SettingsLoadError,
} from "./settings/SettingsFeedback";

import { navigateRadioGroup } from "@/lib/radio-navigation";

import { useSettingsDraft } from "@/app/components/settings/useSettingsDrafts";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Brain,
  CheckCircle,
  Leaf,
  Loader2,
  Save,
  Scale,
  SlidersHorizontal,
} from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { RunLimitSettings } from "@/app/components/RunLimitSettings";
import { RequestActions } from "@/app/components/account-requests/RequestActions";
import { GrantExpiry } from "@/app/components/account-requests/GrantExpiry";
import {
  AdaptiveThinkingControl,
  OutputTokenControl,
  ReasoningEffortControl,
  ModelControlNotice,
  TaskBudgetControl,
} from "@/app/components/ModelInferenceControls";
import {
  draftFromEffective,
  draftsEqual,
  effectiveOutputCap,
  nextModelDraft,
  requiresThinking,
  savedControlConflict,
  switchModelDraft,
  type ModelDraft,
} from "@/lib/model-controls";
import { modelDisplayName, providerDisplayName } from "@/lib/model-names";
import {
  MODEL_SELECTION_CHANGED_EVENT,
  apiGetAllowedModels,
  apiGetUserModel,
  apiSetUserModel,
  type ModelEntry,
  type ModelPreset,
  type UserModelSelection,
} from "@/lib/auth";

const NAMED_PRESETS = {
  economy: { label: "Economy", icon: Leaf },
  balanced: { label: "Balanced", icon: Scale },
  deep_work: { label: "Deep Work", icon: Brain },
};

const PRESET_VALUES = Object.keys(NAMED_PRESETS) as ModelPreset[];
const NAMED_PRESET_OPTIONS = PRESET_VALUES.map((value) => ({
  value,
  ...NAMED_PRESETS[value],
}));
const PRESET_OPTIONS = [
  ...NAMED_PRESET_OPTIONS,
  { value: "custom" as const, label: "Custom", icon: SlidersHorizontal },
];

type DraftState = ModelDraft;

function activePresetFrom(selection: UserModelSelection): ModelPreset | null {
  if (selection.active_preset !== undefined) return selection.active_preset;
  // Older servers label raw updates with the last built-in preset.
  return PRESET_VALUES.includes(selection.preset) ? selection.preset : null;
}

function modelKey(provider: string, model: string): string {
  return `${provider}::${model}`;
}

export function ModelSidebar({ threadId }: { threadId?: string | null } = {}) {
  const [selection, setSelection] = useState<UserModelSelection | null>(null);
  const [allowed, setAllowed] = useState<ModelEntry[]>([]);
  const [draft, setDraft] = useState<DraftState | null>(null);
  const [activePreset, setActivePreset] = useState<ModelPreset | null>(null);
  const [customManuallySelected, setCustomManuallySelected] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [isSaving, setIsSaving] = useState(false);
  const [pendingPreset, setPendingPreset] = useState<ModelPreset | null>(null);
  const [managePresetsOpen, setManagePresetsOpen] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const savingRef = useRef(false);
  const autosaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const failedDraftRef = useRef<DraftState | null>(null);
  const externalChangeSeqRef = useRef(0);

  useEffect(() => {
    let mounted = true;
    const externalChangeSeq = externalChangeSeqRef.current;
    setLoadFailed(false);
    setIsLoading(true);

    Promise.all([apiGetUserModel(), apiGetAllowedModels()])
      .then(([current, modelsResp]) => {
        if (!mounted) return;
        setAllowed(modelsResp.models);
        // An external save received while loading is newer than this read.
        if (externalChangeSeq !== externalChangeSeqRef.current) return;
        setSelection(current);
        setDraft(draftFromEffective(current.effective));
        setActivePreset(activePresetFrom(current));
      })
      .catch(() => {
        if (mounted) setLoadFailed(true);
      })
      .finally(() => {
        if (mounted) setIsLoading(false);
      });

    return () => {
      mounted = false;
    };
  }, [loadAttempt]);

  const currentModelEntry = useMemo(() => {
    if (!draft || !draft.provider || !draft.model) return null;
    return (
      allowed.find(
        (m) => m.provider === draft.provider && m.model === draft.model
      ) ?? null
    );
  }, [allowed, draft]);

  const baseline = useMemo(
    () => (selection ? draftFromEffective(selection.effective) : null),
    [selection]
  );

  const dirty =
    draft !== null && baseline !== null && !draftsEqual(draft, baseline);
  const canSave =
    !!currentModelEntry && !savedControlConflict(currentModelEntry, draft);
  const isCustom = activePreset === null || dirty || customManuallySelected;
  useSettingsDraft(dirty || isSaving || pendingPreset !== null);
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;

  // Follow saves made elsewhere (the composer's quick picker) unless the user
  // is mid-edit here; their pending draft wins and autosaves over it.
  useEffect(() => {
    function onExternalChange(event: Event) {
      const next = (event as CustomEvent<UserModelSelection>).detail;
      if (!next?.effective || dirtyRef.current) return;
      externalChangeSeqRef.current += 1;
      setSelection(next);
      setDraft(draftFromEffective(next.effective));
      setActivePreset(activePresetFrom(next));
      setSaveMessage(null);
    }
    window.addEventListener(MODEL_SELECTION_CHANGED_EVENT, onExternalChange);
    return () =>
      window.removeEventListener(
        MODEL_SELECTION_CHANGED_EVENT,
        onExternalChange
      );
  }, []);

  const beginSave = useCallback(() => {
    if (savingRef.current) return false;
    savingRef.current = true;
    if (autosaveTimerRef.current) {
      clearTimeout(autosaveTimerRef.current);
      autosaveTimerRef.current = null;
    }
    setIsSaving(true);
    return true;
  }, []);

  const endSave = useCallback(() => {
    savingRef.current = false;
    setIsSaving(false);
  }, []);

  const handleSave = useCallback(() => {
    if (
      !draft ||
      !dirty ||
      !canSave ||
      !draft.provider ||
      !draft.model ||
      !beginSave()
    )
      return;
    failedDraftRef.current = null;
    apiSetUserModel({
      provider: draft.provider,
      model: draft.model,
      effort: draft.effort,
      thinking: draft.thinking,
      max_tokens: draft.max_tokens,
      task_budget: draft.task_budget ?? null,
    })
      .then((result) => {
        setSelection(result);
        setDraft(draftFromEffective(result.effective));
        setActivePreset(null);
        setCustomManuallySelected(false);
        setSaveMessage("Model settings saved.");
      })
      .catch((err) => {
        failedDraftRef.current = draft;
        toast.error(err instanceof Error ? err.message : "Failed to save");
      })
      .finally(endSave);
  }, [draft, dirty, canSave, beginSave, endSave]);

  // Auto-save the custom configuration a beat after the user stops tweaking
  // controls, mirroring the connectivity panel's debounced autosave. The
  // manual Save button (frozen at the bottom) still commits immediately.
  useEffect(() => {
    if (
      isLoading ||
      isSaving ||
      managePresetsOpen ||
      !canSave ||
      !dirty ||
      !draft?.provider ||
      !draft?.model
    ) {
      return;
    }
    // Retry a failed draft only after another edit or an explicit Save.
    if (failedDraftRef.current && draftsEqual(draft, failedDraftRef.current))
      return;
    if (autosaveTimerRef.current) clearTimeout(autosaveTimerRef.current);
    autosaveTimerRef.current = setTimeout(() => {
      autosaveTimerRef.current = null;
      handleSave();
    }, 800);
    return () => {
      if (autosaveTimerRef.current) {
        clearTimeout(autosaveTimerRef.current);
        autosaveTimerRef.current = null;
      }
    };
  }, [
    draft,
    dirty,
    canSave,
    isLoading,
    isSaving,
    managePresetsOpen,
    handleSave,
  ]);

  useEffect(() => {
    return () => {
      if (autosaveTimerRef.current) {
        clearTimeout(autosaveTimerRef.current);
        autosaveTimerRef.current = null;
      }
    };
  }, []);

  function applyPreset(preset: ModelPreset) {
    if (!beginSave()) return;
    setPendingPreset(preset);
    apiSetUserModel({ preset })
      .then((result) => {
        setSelection(result);
        setDraft(draftFromEffective(result.effective));
        setActivePreset(activePresetFrom(result));
        setCustomManuallySelected(false);
        setSaveMessage(`${NAMED_PRESETS[preset].label} applied.`);
      })
      .catch((err) =>
        toast.error(
          err instanceof Error ? err.message : "Couldn’t load that preset"
        )
      )
      .finally(() => {
        endSave();
        setPendingPreset(null);
      });
  }

  async function updatePreset(preset: ModelPreset, action: "save" | "reset") {
    if (!draft || (action === "save" && !canSave) || !beginSave()) return;
    try {
      const result = await apiSetUserModel(
        action === "save"
          ? {
              ...draft,
              max_tokens: effectiveOutputCap(
                draft.max_tokens,
                currentModelEntry?.max_output_tokens
              ),
              preset,
              preset_action: "save",
            }
          : { preset, preset_action: "reset" }
      );
      setSelection(result);
      setActivePreset(activePresetFrom(result));
      if (action === "save" || preset === activePreset) {
        failedDraftRef.current = null;
        setDraft(draftFromEffective(result.effective));
        setCustomManuallySelected(false);
      }
      setManagePresetsOpen(false);
      setSaveMessage(
        action === "save"
          ? `${NAMED_PRESETS[preset].label} saved and applied.`
          : `${NAMED_PRESETS[preset].label} restored to default.`
      );
    } finally {
      endSave();
    }
  }

  function updateDraft(patch: Partial<DraftState>) {
    failedDraftRef.current = null;
    setSaveMessage(null);
    setDraft((d) => (d ? nextModelDraft(allowed, d, patch) : d));
  }

  function handleModelChange(value: string) {
    const [provider, model] = value.split("::", 2);
    if (!provider || !model) return;
    const entry = allowed.find(
      (m) => m.provider === provider && m.model === model
    );
    if (!entry) return;
    failedDraftRef.current = null;
    setSaveMessage(null);
    setDraft((d) => (d ? switchModelDraft(allowed, d, entry) : d));
  }

  const effortOptions = currentModelEntry?.efforts.length
    ? currentModelEntry.efforts
    : ["low", "medium", "high"];
  const thinkingRequired = requiresThinking(
    currentModelEntry,
    draft?.effort ?? null
  );

  return (
    <div className="absolute inset-0 flex flex-col">
      {/* Navigation and section context are supplied by WorkspacePanel. */}
      <ScrollArea className="h-0 flex-1 [&_[data-slot=scroll-area-viewport]>div]:block!">
        <SettingsContent>
          {isLoading ? (
            <SettingsLoading />
          ) : loadFailed ? (
            <SettingsLoadError
              message="Couldn’t load your model settings."
              onRetry={() => setLoadAttempt((attempt) => attempt + 1)}
            />
          ) : !draft || allowed.length === 0 ? (
            <>
              <div className="border-border bg-muted/30 text-muted-foreground rounded-md border border-dashed px-3 py-6 text-center text-sm">
                No models are available for your account.
              </div>
              <RequestActions location="model" />
            </>
          ) : (
            <>
              <section className="space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-x-2">
                  <h3
                    id="model-preset-heading"
                    className="text-sm font-semibold"
                  >
                    Model preset
                  </h3>
                  {selection?.custom_presets && (
                    <ModelPresetDialog
                      presets={NAMED_PRESET_OPTIONS}
                      customized={selection.custom_presets}
                      activePreset={activePreset}
                      draft={draft}
                      maxOutputTokens={currentModelEntry?.max_output_tokens}
                      canSave={canSave}
                      open={managePresetsOpen}
                      busy={isSaving}
                      onOpenChange={setManagePresetsOpen}
                      onUpdate={updatePreset}
                    />
                  )}
                </div>
                <div
                  role="radiogroup"
                  onKeyDown={navigateRadioGroup}
                  aria-labelledby="model-preset-heading"
                  className="grid grid-cols-2 gap-2 @3xl/panel:grid-cols-4"
                >
                  {PRESET_OPTIONS.map(({ value, label, icon: Icon }) => {
                    const active =
                      value === "custom"
                        ? isCustom
                        : !isCustom && activePreset === value;
                    const loading = pendingPreset === value;
                    return (
                      <button
                        key={value}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        aria-disabled={isSaving}
                        tabIndex={active ? 0 : -1}
                        onClick={() => {
                          if (isSaving) return;
                          if (value === "custom")
                            setCustomManuallySelected(true);
                          else applyPreset(value);
                        }}
                        className={[
                          "min-h-touch pointer-press:scale-[0.97] flex items-center gap-1.5 rounded-lg border border-transparent px-2.5 py-2 text-left text-sm transition-[background-color,scale] duration-100 [transition-timing-function:var(--ease-out)] motion-reduce:transition-none",
                          "focus-visible:ring-primary/40 focus-visible:ring-2 focus-visible:ring-offset-1 focus-visible:ring-offset-transparent focus-visible:outline-none",
                          "aria-disabled:cursor-wait aria-disabled:opacity-50",
                          active
                            ? "bg-primary/10 text-primary"
                            : "bg-muted/40 hover:bg-muted/70",
                        ].join(" ")}
                      >
                        <span
                          className={[
                            "inline-flex size-4 shrink-0 items-center justify-center",
                            active ? "text-primary" : "text-muted-foreground",
                          ].join(" ")}
                        >
                          {loading ? (
                            <Loader2
                              className="size-3.5 animate-spin motion-reduce:animate-none"
                              aria-hidden="true"
                            />
                          ) : (
                            <Icon
                              className="size-3.5"
                              aria-hidden="true"
                            />
                          )}
                        </span>
                        <span className="text-foreground min-w-0 flex-1 text-sm leading-tight font-medium wrap-break-word">
                          {label}
                        </span>
                        <CheckCircle
                          className={`text-primary size-4 shrink-0 ${active ? "" : "invisible"}`}
                          aria-hidden="true"
                        />
                      </button>
                    );
                  })}
                </div>
              </section>

              <section className="space-y-2">
                <Label htmlFor="model-select">Model</Label>
                <Select
                  value={modelKey(draft.provider, draft.model)}
                  onValueChange={handleModelChange}
                  disabled={isSaving}
                >
                  <SelectTrigger
                    id="model-select"
                    className="h-11 rounded-lg"
                  >
                    <SelectValue placeholder="Choose a model" />
                  </SelectTrigger>
                  <SelectContent>
                    {allowed.map((m) => (
                      <SelectItem
                        key={modelKey(m.provider, m.model)}
                        value={modelKey(m.provider, m.model)}
                        textValue={modelDisplayName(m.model)}
                        title={`${m.provider}/${m.model}`}
                      >
                        <span className="text-sm">
                          {modelDisplayName(m.model)}
                        </span>
                        <span className="text-muted-foreground ml-1.5 text-xs">
                          {providerDisplayName(m.provider)}
                        </span>
                        {m.expires_at && <GrantExpiry date={m.expires_at} />}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <RequestActions location="model" />
              </section>

              <ModelControlNotice
                entry={currentModelEntry}
                draft={draft}
                onApply={updateDraft}
                disabled={isSaving}
              />
              <ReasoningEffortControl
                options={effortOptions}
                value={draft.effort}
                recommended={currentModelEntry?.recommended_effort}
                supported={!!currentModelEntry?.supports_effort}
                disabled={isSaving}
                onChange={(effort) => updateDraft({ effort })}
              />
              <AdaptiveThinkingControl
                checked={thinkingRequired || !!draft.thinking}
                disabled={
                  !currentModelEntry?.supports_thinking ||
                  thinkingRequired ||
                  isSaving
                }
                description={
                  thinkingRequired
                    ? currentModelEntry?.thinking_required
                      ? "This model always thinks before it answers. Use Effort to choose how much."
                      : "This effort level requires thinking. Choose a lower level to turn thinking off."
                    : currentModelEntry?.supports_thinking
                      ? "Give the model more time to think about harder questions"
                      : "Not supported by this model"
                }
                onChange={(thinking) => updateDraft({ thinking })}
              />
              <OutputTokenControl
                key={modelKey(draft.provider, draft.model)}
                value={draft.max_tokens}
                disabled={isSaving || !canSave}
                allowUnlimited={!!currentModelEntry?.supports_unlimited_output}
                limit={currentModelEntry?.max_output_tokens}
                recommended={currentModelEntry?.recommended_max_tokens ?? 65536}
                onChange={(max_tokens) => updateDraft({ max_tokens })}
              />
              {currentModelEntry?.supports_task_budget && (
                <TaskBudgetControl
                  value={draft.task_budget ?? null}
                  disabled={isSaving || !canSave}
                  onChange={(task_budget) => updateDraft({ task_budget })}
                />
              )}
              {!currentModelEntry?.supports_task_budget &&
                draft.task_budget != null && (
                  <div className="text-muted-foreground text-xs">
                    This connection can’t use your saved task budget.{" "}
                    <button
                      type="button"
                      className="underline"
                      disabled={isSaving || !canSave}
                      onClick={() => updateDraft({ task_budget: null })}
                    >
                      Clear
                    </button>
                  </div>
                )}
              <div className="border-border border-t pt-4">
                <RunLimitSettings />
              </div>
            </>
          )}
          <RequestActions
            location="usage"
            threadId={threadId}
          />
        </SettingsContent>
      </ScrollArea>
      {!isLoading && draft && allowed.length > 0 && (
        <SettingsFooter>
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <p
              role="status"
              className="text-muted-foreground m-0 min-w-0 flex-[1_1_8rem] text-xs leading-snug wrap-anywhere"
            >
              {isSaving
                ? "Saving model settings…"
                : dirty
                  ? "Changes pending."
                  : (saveMessage ?? "Model settings save automatically.")}
            </p>
            <Button
              onClick={handleSave}
              disabled={
                isSaving ||
                !dirty ||
                !canSave ||
                !draft.provider ||
                !draft.model
              }
              variant={dirty ? "default" : "outline"}
              size="sm"
              className="min-h-touch h-auto max-w-full py-2 whitespace-normal @max-[22.5rem]/panel:w-full"
            >
              {isSaving ? (
                <Loader2
                  className="animate-spin motion-reduce:animate-none"
                  aria-hidden="true"
                />
              ) : (
                <Save aria-hidden="true" />
              )}
              Save custom settings
            </Button>
          </div>
        </SettingsFooter>
      )}
    </div>
  );
}
