"use client";

import * as React from "react";
import * as SwitchPrimitive from "@radix-ui/react-switch";

import { cn } from "@/lib/utils";

function Switch({
  className,
  ...props
}: React.ComponentProps<typeof SwitchPrimitive.Root>) {
  return (
    <SwitchPrimitive.Root
      data-slot="switch"
      className={cn(
        "group/switch peer border-border inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border",
        "data-[state=unchecked]:bg-muted data-[state=checked]:border-(--color-primary) data-[state=checked]:bg-(--color-primary)",
        "focus-visible:ring-2 focus-visible:ring-(--color-primary)/40 focus-visible:ring-offset-1 focus-visible:ring-offset-transparent focus-visible:outline-none",
        "disabled:cursor-not-allowed disabled:opacity-50",
        className
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb
        data-slot="switch-thumb"
        className={cn(
          "pointer-events-none block h-4 w-4 translate-x-0.5 rounded-full bg-white shadow-sm",
          "group-focus-visible/switch:transition-none motion-safe:duration-150 motion-safe:[transition-timing-function:var(--ease-out)] motion-safe:in-data-pointer-input:transition-[translate]",
          "data-[state=checked]:translate-x-[18px]"
        )}
      />
    </SwitchPrimitive.Root>
  );
}

export { Switch };
