"use client";

import { SettingsContent, SettingsFooter } from "./settings/SettingsLayout";

import {
  SettingsLoading,
  SettingsLoadError,
} from "./settings/SettingsFeedback";

import { navigateRadioGroup } from "@/lib/radio-navigation";

import { useSettingsDraft } from "@/app/components/settings/useSettingsDrafts";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentType,
} from "react";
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
  TaskBudgetControl,
} from "@/app/components/ModelInferenceControls";
import {
  nextModelDraft,
  requiresThinking,
  switchModelDraft,
  type ModelDraft,
} from "@/lib/model-controls";
import { modelDisplayName, providerDisplayName } from "@/lib/model-names";
import {
  MODEL_SELECTION_CHANGED_EVENT,
  apiGetAllowedModels,
  apiGetUserModel,
  apiSetUserModel,
  type EffectiveModelSelection,
  type ModelEntry,
  type ModelPreset,
  type UserModelSelection,
} from "@/lib/auth";

type PresetOption =
  | {
      kind: "preset";
      value: ModelPreset;
      label: string;
      icon: ComponentType<{ className?: string }>;
    }
  | {
      kind: "custom";
      label: string;
      icon: ComponentType<{ className?: string }>;
    };

const PRESET_OPTIONS: PresetOption[] = [
  {
    kind: "preset",
    value: "economy",
    label: "Economy",
    icon: Leaf,
  },
  {
    kind: "preset",
    value: "balanced",
    label: "Balanced",
    icon: Scale,
  },
  {
    kind: "preset",
    value: "deep_work",
    label: "Deep Work",
    icon: Brain,
  },
  {
    kind: "custom",
    label: "Custom",
    icon: SlidersHorizontal,
  },
];

const PRESET_LABELS: Record<ModelPreset, string> = {
  economy: "Economy",
  balanced: "Balanced",
  deep_work: "Deep Work",
};

const PRESET_VALUES: ModelPreset[] = ["economy", "balanced", "deep_work"];

type DraftState = ModelDraft;

function isPreset(v: string | null | undefined): v is ModelPreset {
  return (
    v !== null && v !== undefined && PRESET_VALUES.includes(v as ModelPreset)
  );
}

function modelKey(provider: string, model: string): string {
  return `${provider}::${model}`;
}

function draftFromEffective(eff: EffectiveModelSelection): DraftState {
  return {
    provider: eff.provider ?? "",
    model: eff.model ?? "",
    effort: eff.effort,
    thinking: eff.thinking,
    max_tokens: eff.max_tokens,
    task_budget: eff.task_budget ?? null,
  };
}

function draftsEqual(a: DraftState, b: DraftState): boolean {
  return (
    a.provider === b.provider &&
    a.model === b.model &&
    (a.effort ?? null) === (b.effort ?? null) &&
    (a.thinking ?? null) === (b.thinking ?? null) &&
    a.max_tokens === b.max_tokens &&
    (a.task_budget ?? null) === (b.task_budget ?? null)
  );
}

export function ModelSidebar({ threadId }: { threadId?: string | null } = {}) {
  const [selection, setSelection] = useState<UserModelSelection | null>(null);
  const [allowed, setAllowed] = useState<ModelEntry[]>([]);
  const [draft, setDraft] = useState<DraftState | null>(null);
  const [activePreset, setActivePreset] = useState<ModelPreset | null>(null);
  const [serverCustom, setServerCustom] = useState(false);
  const [customManuallySelected, setCustomManuallySelected] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [isSaving, setIsSaving] = useState(false);
  const [pendingPreset, setPendingPreset] = useState<ModelPreset | null>(null);
  const [saved, setSaved] = useState(false);
  const autosaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const savedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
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
        if (isPreset(current.preset)) {
          setActivePreset(current.preset);
          setServerCustom(false);
        } else {
          setActivePreset(null);
          setServerCustom(true);
        }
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
  const isCustom = serverCustom || dirty || customManuallySelected;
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
      if (isPreset(next.preset)) {
        setActivePreset(next.preset);
        setServerCustom(false);
      } else {
        setActivePreset(null);
        setServerCustom(true);
      }
    }
    window.addEventListener(MODEL_SELECTION_CHANGED_EVENT, onExternalChange);
    return () =>
      window.removeEventListener(
        MODEL_SELECTION_CHANGED_EVENT,
        onExternalChange
      );
  }, []);

  const handleSave = useCallback(
    (silent = false) => {
      if (!draft || !dirty || !draft.provider || !draft.model) return;
      if (autosaveTimerRef.current) {
        clearTimeout(autosaveTimerRef.current);
        autosaveTimerRef.current = null;
      }
      failedDraftRef.current = null;
      setIsSaving(true);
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
          setServerCustom(true);
          setCustomManuallySelected(false);
          setSaved(true);
          if (savedTimerRef.current) clearTimeout(savedTimerRef.current);
          savedTimerRef.current = setTimeout(() => {
            setSaved(false);
            savedTimerRef.current = null;
          }, 2000);
          if (!silent) toast.success("Custom model settings saved");
        })
        .catch((err) => {
          failedDraftRef.current = draft;
          toast.error(err instanceof Error ? err.message : "Failed to save");
        })
        .finally(() => setIsSaving(false));
    },
    [draft, dirty]
  );

  // Auto-save the custom configuration a beat after the user stops tweaking
  // controls, mirroring the connectivity panel's debounced autosave. The
  // manual Save button (frozen at the bottom) still commits immediately.
  useEffect(() => {
    if (isLoading || isSaving || !dirty || !draft?.provider || !draft?.model) {
      return;
    }
    // Retry a failed draft only after another edit or an explicit Save.
    if (failedDraftRef.current && draftsEqual(draft, failedDraftRef.current))
      return;
    if (autosaveTimerRef.current) clearTimeout(autosaveTimerRef.current);
    autosaveTimerRef.current = setTimeout(() => {
      autosaveTimerRef.current = null;
      handleSave(true);
    }, 800);
    return () => {
      if (autosaveTimerRef.current) {
        clearTimeout(autosaveTimerRef.current);
        autosaveTimerRef.current = null;
      }
    };
  }, [draft, dirty, isLoading, isSaving, handleSave]);

  useEffect(() => {
    return () => {
      if (autosaveTimerRef.current) {
        clearTimeout(autosaveTimerRef.current);
        autosaveTimerRef.current = null;
      }
      if (savedTimerRef.current) {
        clearTimeout(savedTimerRef.current);
        savedTimerRef.current = null;
      }
    };
  }, []);

  function applyPreset(preset: ModelPreset) {
    if (isSaving) return;
    setIsSaving(true);
    setPendingPreset(preset);
    apiSetUserModel({ preset })
      .then((result) => {
        setSelection(result);
        setDraft(draftFromEffective(result.effective));
        setActivePreset(isPreset(result.preset) ? result.preset : preset);
        setServerCustom(false);
        setCustomManuallySelected(false);
        toast.success(`Preset set to ${PRESET_LABELS[preset]}`);
      })
      .catch((err) =>
        toast.error(
          err instanceof Error ? err.message : "Couldn’t load that preset"
        )
      )
      .finally(() => {
        setIsSaving(false);
        setPendingPreset(null);
      });
  }

  function updateDraft(patch: Partial<DraftState>) {
    failedDraftRef.current = null;
    setSaved(false);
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
    setSaved(false);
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
              <section className="space-y-3">
                <h3
                  id="model-preset-heading"
                  className="text-sm font-semibold"
                >
                  Model preset
                </h3>
                <div
                  role="radiogroup"
                  onKeyDown={navigateRadioGroup}
                  aria-labelledby="model-preset-heading"
                  className="grid grid-cols-2 gap-2"
                >
                  {PRESET_OPTIONS.map((option) => {
                    const active =
                      option.kind === "custom"
                        ? isCustom
                        : !isCustom && activePreset === option.value;
                    const loading =
                      option.kind === "preset" &&
                      pendingPreset === option.value;
                    const handleClick =
                      option.kind === "custom"
                        ? () => setCustomManuallySelected(true)
                        : () => applyPreset(option.value);
                    const Icon = option.icon;
                    const key =
                      option.kind === "custom" ? "custom" : option.value;
                    return (
                      <button
                        key={key}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        tabIndex={active ? 0 : -1}
                        onClick={handleClick}
                        disabled={isSaving}
                        className={[
                          "group min-h-touch relative flex items-center gap-2 rounded-lg border border-transparent px-3 py-2 text-left text-sm transition-colors duration-150",
                          "focus-visible:ring-primary/40 focus-visible:ring-2 focus-visible:ring-offset-1 focus-visible:ring-offset-transparent focus-visible:outline-none",
                          "disabled:cursor-not-allowed disabled:opacity-50",
                          active
                            ? "bg-primary/10 text-primary"
                            : "bg-muted/40 hover:bg-muted/70",
                        ].join(" ")}
                      >
                        <span
                          className={[
                            "inline-flex h-4 w-4 items-center justify-center transition-colors",
                            active
                              ? "text-primary"
                              : "text-(--color-text-tertiary) group-hover:text-(--color-primary)",
                          ].join(" ")}
                        >
                          {loading ? (
                            <Loader2
                              className="h-3.5 w-3.5 animate-spin"
                              aria-hidden="true"
                            />
                          ) : (
                            <Icon className="h-3.5 w-3.5" />
                          )}
                        </span>
                        <span className="text-foreground min-w-0 flex-1 text-sm leading-tight font-medium wrap-break-word">
                          {option.label}
                        </span>
                        {active && (
                          <CheckCircle
                            className="text-primary size-4 shrink-0"
                            aria-hidden="true"
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
              </section>

              <div className="border-border border-t pt-4">
                <RunLimitSettings />
              </div>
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
                value={draft.max_tokens}
                disabled={isSaving}
                allowUnlimited={!!currentModelEntry?.supports_unlimited_output}
                recommended={currentModelEntry?.recommended_max_tokens ?? 65536}
                onChange={(max_tokens) => updateDraft({ max_tokens })}
              />
              {currentModelEntry?.supports_task_budget && (
                <TaskBudgetControl
                  value={draft.task_budget ?? null}
                  disabled={isSaving}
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
                      disabled={isSaving}
                      onClick={() => updateDraft({ task_budget: null })}
                    >
                      Clear
                    </button>
                  </div>
                )}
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
          <p
            role="status"
            className="text-muted-foreground m-0 text-xs @max-[18rem]/panel:sr-only"
          >
            {isSaving
              ? "Saving model preferences…"
              : dirty
                ? "Model settings save automatically. Select Save to try again now."
                : saved
                  ? "Model preferences saved."
                  : "Model settings save automatically. Select Save limit to save a step limit."}
          </p>
          <Button
            onClick={() => handleSave()}
            disabled={isSaving || !dirty || !draft.provider || !draft.model}
            className="min-h-touch h-auto w-full whitespace-normal"
          >
            {isSaving ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Saving...
              </>
            ) : saved ? (
              <>
                <CheckCircle className="mr-2 h-4 w-4" />
                Saved
              </>
            ) : (
              <>
                <Save className="mr-2 h-4 w-4" />
                Save custom settings
              </>
            )}
          </Button>
        </SettingsFooter>
      )}
    </div>
  );
}
