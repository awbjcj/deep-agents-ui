"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import { useSettingsDraft } from "@/app/components/settings/useSettingsDrafts";
import { apiGetTierModels, type TierModelEntry } from "@/lib/auth";
import {
  analysisSettingsSchema,
  copilotSettingsSchema,
  exactCopilotModel,
  getAnalysisEngineSettings,
  getAnalysisEngines,
  isAbortError,
  saveAnalysisEngineSettings,
  type EngineCatalog,
} from "@/lib/code-analysis";

import {
  CodeAnalysisSettingsView,
  type CodeAnalysisFormState,
} from "./code-analysis/CodeAnalysisSettingsView";
import {
  ACCOUNT_MODEL,
  analysisModelValue,
  extractSettingsFieldErrors,
  isSettingsDraftDirty,
  parseNonNegativeInteger,
  parseSettingsDraft,
  toSettingsDraft,
  type SettingsFormDraft,
} from "./code-analysis/limitDefinitions";

/** Administrator controls for engine policy and worker resource limits. */
export function CodeAnalysisSettings() {
  const [formState, setFormState] = useState<CodeAnalysisFormState | null>(
    null
  );
  const [catalog, setCatalog] = useState<EngineCatalog | null>(null);
  const [allowedModels, setAllowedModels] = useState<Map<
    string,
    TierModelEntry
  > | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const mountedRef = useRef(true);
  const loadAbortRef = useRef<AbortController | null>(null);
  const saveAbortRef = useRef<AbortController | null>(null);
  const catalogAbortRef = useRef<AbortController | null>(null);
  const loadRequestIdRef = useRef(0);
  const saveRequestIdRef = useRef(0);
  const catalogRequestIdRef = useRef(0);

  const load = useCallback(async () => {
    loadAbortRef.current?.abort();
    const controller = new AbortController();
    loadAbortRef.current = controller;
    const requestId = ++loadRequestIdRef.current;

    setLoading(true);
    setLoadError(null);
    setFieldErrors({});
    try {
      const [engineValue, engineCatalog, tierModels] = await Promise.all([
        getAnalysisEngineSettings(controller.signal),
        getAnalysisEngines(controller.signal).catch(() => null),
        Promise.all([
          apiGetTierModels("developer"),
          apiGetTierModels("admin"),
        ]).catch(() => null),
      ]);
      if (
        controller.signal.aborted ||
        requestId !== loadRequestIdRef.current ||
        !mountedRef.current
      ) {
        return;
      }
      setFormState({
        saved: engineValue,
        draft: toSettingsDraft(engineValue),
      });
      setCatalog(engineCatalog);
      if (tierModels) {
        const [developer, admin] = tierModels;
        const developerModels = new Set(
          developer.models.map(analysisModelValue)
        );
        setAllowedModels(
          new Map(
            admin.models
              .map((model) => [analysisModelValue(model), model] as const)
              .filter(([value]) => developerModels.has(value))
          )
        );
      } else {
        setAllowedModels(null);
      }
    } catch (error) {
      if (
        isAbortError(error) ||
        controller.signal.aborted ||
        requestId !== loadRequestIdRef.current ||
        !mountedRef.current
      ) {
        return;
      }
      const message =
        error instanceof Error
          ? error.message
          : "Failed to load analysis settings";
      setLoadError(message);
      toast.error(message);
    } finally {
      if (requestId === loadRequestIdRef.current && mountedRef.current) {
        setLoading(false);
      }
    }
  }, []);

  const refreshCatalog = useCallback(async () => {
    catalogAbortRef.current?.abort();
    const controller = new AbortController();
    catalogAbortRef.current = controller;
    const requestId = ++catalogRequestIdRef.current;

    try {
      const refreshedCatalog = await getAnalysisEngines(controller.signal);
      if (
        controller.signal.aborted ||
        requestId !== catalogRequestIdRef.current ||
        !mountedRef.current
      ) {
        return;
      }
      setCatalog(refreshedCatalog);
    } catch {
      // Keep the existing catalog snapshot if live readiness refresh fails.
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    void load();
    return () => {
      mountedRef.current = false;
      loadAbortRef.current?.abort();
      saveAbortRef.current?.abort();
      catalogAbortRef.current?.abort();
    };
  }, [load]);

  const savedOverride = formState?.saved.model_override ?? null;
  const savedOverrideValue = analysisModelValue(savedOverride);
  const overrideModel = formState?.draft.override_model ?? ACCOUNT_MODEL;
  // If the approved-model lists fail to load, the saved override stays a valid,
  // unchanged choice; the backend still revalidates it on save.
  const selectedOverride =
    allowedModels?.get(overrideModel) ??
    (allowedModels === null && overrideModel === savedOverrideValue
      ? (savedOverride ?? undefined)
      : undefined);
  const overrideInvalid = overrideModel !== ACCOUNT_MODEL && !selectedOverride;

  const approvedCopilotModels = useMemo(
    () =>
      Array.from(allowedModels?.values() ?? [])
        .map(({ model }) => model)
        .filter((model) => exactCopilotModel.safeParse(model).success),
    [allowedModels]
  );

  const copilotDraft = formState?.draft.copilot;
  const copilotValidation = useMemo(
    () =>
      copilotDraft
        ? copilotSettingsSchema.safeParse({
            ...copilotDraft,
            max_tokens: parseNonNegativeInteger(copilotDraft.max_tokens),
            max_tool_calls: parseNonNegativeInteger(
              copilotDraft.max_tool_calls
            ),
          })
        : null,
    [copilotDraft]
  );

  const dirty = useMemo(
    () =>
      formState
        ? isSettingsDraftDirty(formState.draft, formState.saved)
        : false,
    [formState]
  );
  useSettingsDraft(dirty || saving);

  const updateDraft = useCallback(
    (updater: (current: SettingsFormDraft) => SettingsFormDraft) => {
      setFieldErrors((current) => (Object.keys(current).length ? {} : current));
      setFormState((current) =>
        current ? { ...current, draft: updater(current.draft) } : current
      );
    },
    []
  );

  const save = async () => {
    if (!formState || overrideInvalid || !copilotValidation?.success) return;
    const candidate = parseSettingsDraft(
      formState.draft,
      formState.saved,
      selectedOverride
    );
    const parsed = analysisSettingsSchema.safeParse({
      ...candidate,
      copilot: copilotValidation.data,
    });
    if (!parsed.success) {
      const nextErrors = extractSettingsFieldErrors(parsed.error.issues);
      setFieldErrors(nextErrors);
      const firstKey = Object.keys(nextErrors)[0];
      if (firstKey && typeof document !== "undefined") {
        const element = document.getElementById(`analysis-${firstKey}`);
        if (element instanceof HTMLElement) {
          element.focus();
          element.scrollIntoView?.({ block: "center" });
        }
      }
      return;
    }

    setFieldErrors({});
    setSaving(true);
    saveAbortRef.current?.abort();
    const controller = new AbortController();
    saveAbortRef.current = controller;
    const requestId = ++saveRequestIdRef.current;

    try {
      const savedEngines = await saveAnalysisEngineSettings(
        parsed.data,
        controller.signal
      );
      if (
        controller.signal.aborted ||
        requestId !== saveRequestIdRef.current ||
        !mountedRef.current
      ) {
        return;
      }
      setFormState({
        saved: savedEngines,
        draft: toSettingsDraft(savedEngines),
      });
      toast.success("Code-analysis settings saved");
      // Refresh live engine readiness in the background without discarding the
      // current snapshot so a refresh failure cannot mask a successful save.
      void refreshCatalog();
    } catch (error) {
      if (
        isAbortError(error) ||
        controller.signal.aborted ||
        requestId !== saveRequestIdRef.current ||
        !mountedRef.current
      ) {
        return;
      }
      toast.error(
        error instanceof Error ? error.message : "Check the resource limits"
      );
    } finally {
      if (requestId === saveRequestIdRef.current && mountedRef.current) {
        setSaving(false);
      }
    }
  };

  return (
    <CodeAnalysisSettingsView
      loading={loading}
      loadError={loadError}
      formState={formState}
      catalog={catalog}
      allowedModels={allowedModels}
      saving={saving}
      dirty={dirty}
      overrideInvalid={overrideInvalid}
      approvedCopilotModels={approvedCopilotModels}
      copilotValidation={copilotValidation}
      fieldErrors={fieldErrors}
      onRetry={() => void load()}
      onSave={() => void save()}
      onChangeDraft={updateDraft}
    />
  );
}
