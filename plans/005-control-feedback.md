# 005 — Keep disclosure feedback consistent

- Baseline `92554d1` · Medium · Keyboard access, state indication and timing
- Scope covers existing disclosure chevrons, pressable controls and side panel entrances.

## Problem

`src/app/components/AccountMenu.tsx:90` uses `transition-transform duration-150` even on keyboard activation. `src/app/components/CodeAnalysisJob.tsx:145` uses `motion-safe:transition-transform` for the same purpose. `src/app/components/DisclosureCard.tsx:130` changes `group-open/disclosure:rotate-90` instantly. The shared button in `src/components/ui/button.tsx:8` uses 150 ms in both directions.

## Target and steps

1. Reuse `disclosure-motion` from `src/app/globals.css:2020` and `src/app/components/ResponseSources.tsx:29`. Use rotate only, 150 ms (`--aptiv-transition`) with `--ease-out` (`cubic-bezier(0.23, 1, 0.32, 1)`). Apply to existing stateful chevrons in chat, settings, workspace and admin. Right arrows turn 90 degrees and down arrows turn 180. Derive the state from the existing control.
2. Keep the transition inside `[data-pointer-input]` and `prefers-reduced-motion: no-preference`. Leave keyboard activation, native scrolling and disclosure heights immediate.
3. Match `src/app/components/composerMenuStyles.ts:12` for shared buttons and the Radix close button. Scale to .97 in 150 ms, release in 100 ms. Keep focus outlines and disabled guards.
4. Touch browsers can defer `:active`. Set `data-touch-press` on the primary touch target in `src/app/components/PointerInput.tsx`. Clear it on release, pointer cancellation, blur or keyboard input. Preserve native scrolling and activate only on click.
5. In `src/app/globals.css:2040` replace `translate 200ms var(--ease-out)` with `translate var(--aptiv-motion) var(--ease-drawer)`. Use `cubic-bezier(0.32, 0.72, 0, 1)` over 200 ms and the existing 8 px offset from each panel's edge. Fade opacity 0 to 1 over the same 200 ms with `--ease-out`. Match the desktop rule at line 2172. Keep panel resizing immediate.

## Boundaries and verification

Keep existing focus management, menu opt-outs, tooltips and semantic states. After `yarn build`, run `node --import tsx/esm --test tests/frontend-review-browser.test.mjs` with `FRONTEND_REVIEW_BROWSER_TEST=1`. At 10% playback reverse the chevron before it settles. It should turn back smoothly. Enter, Escape and reduced motion should settle immediately.
