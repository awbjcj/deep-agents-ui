"use client";

import {
  LIMIT_GROUPS,
  type SettingsFormDraft,
  type WorkerLimitKey,
} from "./limitDefinitions";
import { LimitInput } from "./LimitInput";

export function WorkerLimitsSection({
  limits,
  fieldErrors,
  onChangeDraft,
}: {
  limits: Record<WorkerLimitKey, string>;
  fieldErrors: Record<string, string>;
  onChangeDraft: (
    updater: (current: SettingsFormDraft) => SettingsFormDraft
  ) => void;
}) {
  return (
    <>
      {LIMIT_GROUPS.map((group) => {
        const Icon = group.icon;
        return (
          <section
            key={group.title}
            className="border-border bg-card overflow-hidden rounded-lg border shadow-sm"
          >
            <header className="border-border/70 bg-muted/25 flex items-start gap-3 border-b px-4 py-3.5">
              <Icon
                className="text-primary mt-0.5 h-4 w-4 shrink-0"
                aria-hidden="true"
              />
              <div>
                <h4 className="text-sm font-semibold">{group.title}</h4>
                <p className="text-muted-foreground mt-0.5 text-xs leading-relaxed">
                  {group.description}
                </p>
              </div>
            </header>
            <div className="grid gap-x-4 gap-y-5 p-4 @lg/analysis:grid-cols-2">
              {group.fields.map((field) => (
                <LimitInput
                  key={field.key}
                  field={field}
                  value={limits[field.key]}
                  error={fieldErrors[field.key]}
                  onChange={(value) =>
                    onChangeDraft((current) => ({
                      ...current,
                      limits: { ...current.limits, [field.key]: value },
                    }))
                  }
                />
              ))}
            </div>
          </section>
        );
      })}
    </>
  );
}
