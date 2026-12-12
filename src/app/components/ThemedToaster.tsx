"use client";

import { Toaster } from "sonner";
import { useTheme } from "@/providers/ThemeProvider";

export function ThemedToaster() {
  const { theme } = useTheme();

  return (
    <Toaster
      theme={theme}
      toastOptions={{
        style: {
          fontFamily: "var(--aptiv-family)",
          fontSize: "var(--aptiv-label)",
          color: "var(--aptiv-text)",
          background: "var(--aptiv-surface)",
          borderColor: "var(--color-border)",
          borderRadius: "var(--aptiv-panel-radius)",
          boxShadow: "var(--aptiv-shadow-overlay)",
        },
        classNames: {
          success: "[&_[data-icon]]:text-success",
          error: "[&_[data-icon]]:text-error",
          warning: "[&_[data-icon]]:text-warning",
          info: "[&_[data-icon]]:text-aptiv-action",
        },
      }}
    />
  );
}
