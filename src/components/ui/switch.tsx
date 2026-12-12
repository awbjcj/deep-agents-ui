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
        "group/switch peer border-input inline-flex h-6 w-10 shrink-0 cursor-pointer items-center rounded-full border",
        "data-[state=unchecked]:bg-muted data-[state=checked]:border-(--color-primary) data-[state=checked]:bg-(--color-primary)",
        "focus-visible:ring-ring focus-visible:ring-2 focus-visible:ring-offset-1 focus-visible:ring-offset-transparent focus-visible:outline-none",
        "disabled:cursor-not-allowed disabled:opacity-50",
        className
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb
        data-slot="switch-thumb"
        className={cn(
          "bg-muted-foreground data-[state=checked]:bg-primary-foreground pointer-events-none block h-[18px] w-[18px] translate-x-0.5 rounded-full",
          "group-focus-visible/switch:transition-none motion-safe:duration-150 motion-safe:[transition-timing-function:var(--ease-out)] motion-safe:in-data-pointer-input:transition-[translate]",
          "data-[state=checked]:translate-x-[18px]"
        )}
      />
    </SwitchPrimitive.Root>
  );
}

export { Switch };
