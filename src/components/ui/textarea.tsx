import * as React from "react";

import { cn } from "@/lib/utils";

type TextareaProps = React.TextareaHTMLAttributes<HTMLTextAreaElement>;

const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ className, ...props }, ref) => {
    return (
      <textarea
        className={cn(
          "border-input bg-card hover:enabled:border-brand placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-ring/20 aria-invalid:border-destructive aria-invalid:ring-destructive/20 flex min-h-20 w-full min-w-0 rounded-md border px-3 py-2 text-base shadow-none transition-colors duration-150 outline-none focus-visible:ring-[3px] focus-visible:transition-none disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none md:text-sm",
          className
        )}
        ref={ref}
        {...props}
      />
    );
  }
);
Textarea.displayName = "Textarea";

export { Textarea };
