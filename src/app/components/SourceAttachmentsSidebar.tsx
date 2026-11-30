"use client";

import { useState } from "react";
import useSWR from "swr";
import { toast } from "sonner";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Switch } from "@/components/ui/switch";
import { apiGetImageFetching, apiSetImageFetching } from "@/lib/auth";
import {
  SOURCE_IMAGE_LABELS,
  SOURCE_IMAGE_SOURCES,
  type EffectiveSourceImagePolicy,
} from "@/lib/source-images";
import { useAuth } from "@/providers/AuthProvider";
import {
  SettingsLoadError,
  SettingsLoading,
} from "./settings/SettingsFeedback";
import { SettingsContent } from "./settings/SettingsLayout";
import { useSettingsDraft } from "./settings/useSettingsDrafts";

function sourcePolicyDescription(
  policy: EffectiveSourceImagePolicy,
  userEnabled: boolean
): string {
  const images = userEnabled && policy.effective_enabled;
  const documents = policy.documents_enabled ?? false;
  if (!images && !documents) {
    return policy.enabled ? "Text only" : "Off for your role";
  }
  const types = images
    ? documents
      ? "Images & documents"
      : "Images"
    : "Documents";
  const scope =
    policy.default_scope === "all"
      ? "Inside the item and in attachments"
      : policy.default_scope === "attachments"
        ? "Attachments only"
        : policy.allow_all
          ? "Inside the item. Attachments on request."
          : "Inside the item only";
  return `${types} · ${scope}`;
}

/** Manage images retrieved by agents and show the effective per-source access. */
export function SourceAttachmentsSidebar() {
  const { user } = useAuth();
  const { data, error, isLoading, mutate } = useSWR(
    user ? ["source-attachments", user.user_id] : null,
    apiGetImageFetching,
    { shouldRetryOnError: false }
  );
  const [savingPreference, setSavingPreference] = useState<boolean | null>(
    null
  );
  const isSaving = savingPreference !== null;
  useSettingsDraft(isSaving);
  const imageFetching =
    savingPreference ?? data?.enabled ?? data?.effective ?? false;
  const sourceImagePolicies = !error ? data?.sources : undefined;
  const disabledByAdmin =
    sourceImagePolicies &&
    SOURCE_IMAGE_SOURCES.every(
      (source) => !sourceImagePolicies[source]?.enabled
    );

  async function savePreference(checked: boolean) {
    setSavingPreference(checked);
    try {
      await mutate(apiSetImageFetching(checked), { revalidate: false });
    } catch {
      toast.error("Couldn’t save your image setting");
    } finally {
      setSavingPreference(null);
    }
  }

  return (
    <ScrollArea className="h-0 flex-1 [&_[data-slot=scroll-area-viewport]>div]:block!">
      <SettingsContent className="[&>*]:max-w-3xl">
        {isLoading ? (
          <SettingsLoading />
        ) : (
          <>
            <section
              className="settings-surface"
              aria-labelledby="source-attachments-heading"
            >
              <div className="flex items-start gap-3 p-4">
                <div className="min-w-0 flex-1 space-y-1">
                  <h3
                    className="text-base font-semibold"
                    id="source-attachments-heading"
                  >
                    <label htmlFor="source-image-attachments">
                      Include source images
                    </label>
                  </h3>
                  <p
                    id="source-image-attachments-description"
                    className="text-muted-foreground text-sm leading-relaxed"
                  >
                    {error || !data
                      ? "We couldn’t check whether this is on."
                      : disabledByAdmin
                        ? "Your role can’t fetch images from connected services."
                        : "Let the agent fetch images from connected services."}
                  </p>
                  {isSaving && (
                    <p
                      role="status"
                      className="text-muted-foreground text-sm"
                    >
                      Saving…
                    </p>
                  )}
                </div>
                <Switch
                  id="source-image-attachments"
                  checked={imageFetching}
                  onCheckedChange={savePreference}
                  disabled={Boolean(
                    error || !data || isSaving || disabledByAdmin
                  )}
                  aria-label={
                    error || !data
                      ? "Include source images (status unavailable)"
                      : undefined
                  }
                  aria-describedby="source-image-attachments-description"
                />
              </div>
              {sourceImagePolicies && (
                <div className="border-border border-t px-4 py-3">
                  <h4 className="mb-2 text-sm font-semibold">
                    What the agent can fetch
                  </h4>
                  <dl className="divide-border/50 divide-y">
                    {SOURCE_IMAGE_SOURCES.map((source) => {
                      const policy = sourceImagePolicies[source];
                      if (!policy) return null;
                      return (
                        <div
                          key={source}
                          className="flex min-w-0 items-center gap-2 py-1.5 first:pt-0 last:pb-0"
                        >
                          <dt className="min-w-0 flex-1 text-sm font-medium">
                            {SOURCE_IMAGE_LABELS[source]}
                          </dt>
                          <dd className="text-muted-foreground max-w-[58%] text-right text-sm leading-snug">
                            {sourcePolicyDescription(policy, imageFetching)}
                          </dd>
                        </div>
                      );
                    })}
                  </dl>
                </div>
              )}
            </section>
            {(error || !data) && (
              <SettingsLoadError
                message="Couldn’t load your source image settings."
                onRetry={() => void mutate()}
              />
            )}
          </>
        )}
      </SettingsContent>
    </ScrollArea>
  );
}
