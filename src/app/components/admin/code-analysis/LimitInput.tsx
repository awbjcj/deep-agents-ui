"use client";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

import type { LimitDefinition } from "./limitDefinitions";

export function LimitInput({
  id,
  field,
  value,
  onChange,
  error,
}: {
  id?: string;
  field: LimitDefinition;
  value: string;
  onChange: (value: string) => void;
  error?: string;
}) {
  const inputId = id ?? `analysis-${field.key}`;
  const descriptionId = `${inputId}-description`;
  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-3">
        <Label
          htmlFor={inputId}
          className="text-xs font-semibold"
        >
          {field.label}
        </Label>
        <span className="text-muted-foreground text-xs tracking-[0.12em] uppercase">
          {field.unit}
        </span>
      </div>
      <Input
        id={inputId}
        type="number"
        min={field.min ?? 1}
        step={1}
        inputMode="numeric"
        value={value}
        aria-describedby={descriptionId}
        aria-invalid={Boolean(error)}
        onChange={(event) => onChange(event.target.value)}
      />
      <p
        id={descriptionId}
        role={error ? "alert" : undefined}
        className={cn(
          "text-xs leading-relaxed",
          error ? "text-destructive" : "text-muted-foreground"
        )}
      >
        {error ?? field.description}
      </p>
    </div>
  );
}
