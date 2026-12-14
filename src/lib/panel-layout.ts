/** Desktop column budgets, in CSS pixels. Narrower screens use overlays. */
export const PANEL_WIDTHS = {
  threads: { min: 272, preferred: 320, max: 400 },
  chat: { min: 480 },
  settings: { min: 432, adminPreferred: 576, max: 768 },
} as const;

const clamp = (value: number, min: number, max: number) =>
  Math.max(min, Math.min(max, value));

/** Convert pixel budgets to the percentages expected by resizable panels. */
export function getPanelLayout({
  width,
  alignedWidth,
  threadsOpen,
  openPanel,
}: {
  width: number;
  alignedWidth: number;
  threadsOpen: boolean;
  openPanel: "workspace" | "admin" | null;
}) {
  const settingsOpen = openPanel !== null;
  // Keep constraints valid during the transition to the compact overlay layout.
  const availableWidth =
    Math.max(1280, width) - Number(threadsOpen) - Number(settingsOpen);
  const percent = (pixels: number) => (pixels / availableWidth) * 100;
  // On smaller laptops give the difference to chat, keeping the settings
  // budget below anchored to the full 320px thread list.
  const threadsDefault = Math.min(
    PANEL_WIDTHS.threads.preferred,
    Math.round(availableWidth * 0.225)
  );
  const threadsMax = Math.min(
    PANEL_WIDTHS.threads.max,
    availableWidth -
      PANEL_WIDTHS.chat.min -
      (settingsOpen ? PANEL_WIDTHS.settings.min : 0)
  );
  const settingsMax = Math.min(
    PANEL_WIDTHS.settings.max,
    availableWidth -
      PANEL_WIDTHS.chat.min -
      (threadsOpen ? PANEL_WIDTHS.threads.min : 0)
  );
  const settingsDefault = clamp(
    openPanel === "admin"
      ? Math.max(alignedWidth, PANEL_WIDTHS.settings.adminPreferred)
      : alignedWidth,
    PANEL_WIDTHS.settings.min,
    Math.min(
      settingsMax,
      availableWidth -
        PANEL_WIDTHS.chat.min -
        (threadsOpen ? PANEL_WIDTHS.threads.preferred : 0)
    )
  );

  return {
    availableWidth,
    threads: {
      defaultSize: percent(threadsDefault),
      minSize: percent(PANEL_WIDTHS.threads.min),
      maxSize: percent(threadsMax),
    },
    chat: { minSize: percent(PANEL_WIDTHS.chat.min) },
    settings: {
      defaultSize: percent(settingsDefault),
      minSize: percent(PANEL_WIDTHS.settings.min),
      maxSize: percent(settingsMax),
    },
  };
}
