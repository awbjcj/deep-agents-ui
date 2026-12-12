# 007 — Hold the position of theme and copy controls

- Baseline `92554d1` · Low · State indication and layout stability
- Scope includes the header theme control and three copy confirmations.

## Problem

`src/app/components/ThemeToggle.tsx:44` swaps icons with `in-[.dark]:hidden`. The copy controls in `src/app/components/PersonalCopilotPanel.tsx:566` and `src/app/components/chat-channels/LinkFlow.tsx:225` change width with `{copied ? "Copied" : "Copy"}`. The icon in `src/app/components/admin/IndexRow.tsx:160` also swaps abruptly.

## Target and steps

1. Overlay each pair of icons in one grid cell. Reuse the existing theme selector and success state. Size copy labels to the larger label in both states. Expose only the current label to assistive technology.
2. Use the same `[data-pointer-input]` gate as `src/app/globals.css:1578`. Transition opacity 0 to 1 and scale .95 to 1 in 150 ms (`--aptiv-transition`) with `--ease-out` (`cubic-bezier(0.23, 1, 0.32, 1)`). Reverse on reset. Keep keyboard and reduced motion instant.

## Boundaries and verification

Preserve clipboard behavior, error states, theme persistence and hydration. Avoid a page-wide fade. Run `yarn build`, then enable `CHAT_CHANNELS_BROWSER_TEST=1` for `node --import tsx/esm --test tests/chat-channels-browser.test.mjs`. At 10% playback reverse the theme twice and check the icon stays centered. A successful copy and its reset must leave adjacent text in place.
