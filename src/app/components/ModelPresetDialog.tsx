"use client";

import { useCallback, useId, useRef, useState } from "react";
import { Loader2, Settings2, type LucideIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import type { ModelPreset } from "@/lib/auth";
import { effectiveOutputCap, type ModelDraft } from "@/lib/model-controls";
import { effortDisplayName, modelDisplayName } from "@/lib/model-names";

type PresetAction = "save" | "reset";

interface ModelPresetDialogProps {
  presets: { value: ModelPreset; label: string; icon: LucideIcon }[];
  customized: ModelPreset[];
  activePreset: ModelPreset | null;
  draft: ModelDraft;
  maxOutputTokens?: number;
  canSave: boolean;
  open: boolean;
  busy: boolean;
  onOpenChange: (open: boolean) => void;
  onUpdate: (preset: ModelPreset, action: PresetAction) => Promise<void>;
}

export function ModelPresetDialog({
  presets,
  customized,
  activePreset,
  draft,
  maxOutputTokens,
  canSave,
  open,
  busy,
  onOpenChange,
  onUpdate,
}: ModelPresetDialogProps) {
  const [restoring, setRestoring] = useState<ModelPreset | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<{
    preset: ModelPreset;
    action: PresetAction;
  } | null>(null);
  const confirmationId = useId();
  const restoreTrigger = useRef<HTMLButtonElement | null>(null);
  const focusCancel = useCallback((button: HTMLButtonElement | null) => {
    button?.focus();
  }, []);

  function cancelRestore() {
    setRestoring(null);
    setError(null);
    restoreTrigger.current?.focus();
  }

  function changeOpen(next: boolean) {
    if (busy) return;
    setRestoring(null);
    setError(null);
    onOpenChange(next);
  }

  async function update(preset: ModelPreset, action: PresetAction) {
    if (busy || pending) return;
    setError(null);
    setPending({ preset, action });
    try {
      await onUpdate(preset, action);
      setRestoring(null);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Couldn’t update the preset."
      );
    } finally {
      setPending(null);
    }
  }

  const effectiveCap = effectiveOutputCap(draft.max_tokens, maxOutputTokens);
  const settings = [
    draft.effort && `${effortDisplayName(draft.effort)} effort`,
    draft.thinking != null && (draft.thinking ? "Thinking on" : "Thinking off"),
    effectiveCap === 0
      ? "Unlimited output"
      : `${effectiveCap.toLocaleString()} output tokens`,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <Dialog
      open={open}
      onOpenChange={changeOpen}
    >
      <DialogTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="text-muted-foreground min-h-touch h-auto px-2"
          aria-disabled={busy}
        >
          <Settings2 aria-hidden="true" />
          Manage presets
        </Button>
      </DialogTrigger>
      <DialogContent className="gap-3 p-4 sm:max-w-md sm:p-5">
        <DialogHeader className="gap-1">
          <DialogTitle>Manage model presets</DialogTitle>
          <DialogDescription className="leading-snug">
            Save your current settings to a preset and apply it.
          </DialogDescription>
        </DialogHeader>
        {canSave && (
          <div
            role="group"
            aria-label="Current settings"
            className="bg-muted/50 grid gap-0.5 rounded-lg px-3 py-2 wrap-anywhere"
          >
            <span className="text-sm font-medium">
              {modelDisplayName(draft.model)}
            </span>
            <span className="text-muted-foreground text-xs leading-snug">
              {settings}
            </span>
          </div>
        )}
        <ul
          role="list"
          className="border-border divide-border m-0 list-none divide-y rounded-lg border p-0"
        >
          {presets.map(({ value: preset, label, icon: Icon }) => {
            const isCustomized = customized.includes(preset);
            const saving =
              pending?.preset === preset && pending.action === "save";
            const resetting =
              pending?.preset === preset && pending.action === "reset";
            return (
              <li
                key={preset}
                className="m-0 px-2.5 py-1.5"
              >
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <div className="flex flex-[1_1_6rem] items-center gap-2">
                    <Icon
                      aria-hidden="true"
                      className="text-muted-foreground hidden size-4 shrink-0 min-[360px]:block"
                    />
                    <div className="grid min-w-0 gap-0.5">
                      <span className="text-sm leading-tight font-medium">
                        {label}
                      </span>
                      {isCustomized && (
                        <span className="text-muted-foreground text-xs leading-tight">
                          Customized
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="ml-auto flex items-center gap-1">
                    {isCustomized && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="text-muted-foreground min-h-touch min-w-touch h-auto px-2"
                        aria-label={`Reset ${label} to default`}
                        aria-expanded={restoring === preset}
                        aria-controls={
                          restoring === preset ? confirmationId : undefined
                        }
                        disabled={busy}
                        onClick={(event) => {
                          if (restoring === preset) {
                            cancelRestore();
                            return;
                          }
                          restoreTrigger.current = event.currentTarget;
                          setRestoring(preset);
                          setError(null);
                        }}
                      >
                        Reset
                      </Button>
                    )}
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="min-h-touch min-w-touch relative h-auto px-3 aria-disabled:opacity-50"
                      aria-label={`Save current as ${label}`}
                      aria-disabled={busy || !canSave}
                      onClick={() => {
                        if (canSave) void update(preset, "save");
                      }}
                    >
                      <span className={saving ? "opacity-0" : undefined}>
                        Save
                      </span>
                      {saving && (
                        <Loader2
                          className="absolute inset-0 m-auto size-4 animate-spin motion-reduce:animate-none"
                          aria-hidden="true"
                        />
                      )}
                    </Button>
                  </div>
                </div>
                {restoring === preset && (
                  <div
                    id={confirmationId}
                    className="bg-muted/50 mt-1.5 grid gap-1.5 rounded-md px-2.5 py-2"
                  >
                    <p className="m-0 text-sm leading-snug">
                      Restore the default settings for {label}?
                      {activePreset === preset && " They’ll apply immediately."}
                    </p>
                    <div className="flex flex-wrap justify-end gap-1">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="min-h-touch h-auto"
                        ref={focusCancel}
                        disabled={busy}
                        onClick={cancelRestore}
                      >
                        Cancel
                      </Button>
                      <Button
                        type="button"
                        variant="destructive"
                        size="sm"
                        className="min-h-touch relative h-auto aria-disabled:opacity-50"
                        aria-disabled={busy}
                        onClick={() => void update(preset, "reset")}
                      >
                        <span className={resetting ? "opacity-0" : undefined}>
                          Restore default
                        </span>
                        {resetting && (
                          <Loader2
                            className="absolute inset-0 m-auto size-4 animate-spin motion-reduce:animate-none"
                            aria-hidden="true"
                          />
                        )}
                      </Button>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
        <p
          className="sr-only"
          role="status"
        >
          {pending ? "Updating preset…" : ""}
        </p>
        {error && (
          <p
            className="text-destructive text-sm"
            role="alert"
          >
            {error}
          </p>
        )}
      </DialogContent>
    </Dialog>
  );
}
