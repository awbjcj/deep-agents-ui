# 006 — Connect starter prompts to their routes

- Baseline `92554d1` · Medium · First use and touch feedback
- Scope is the welcome section in `src/app/globals.css`.

## Problem

At line 892 the route highlight uses `:is(:hover, :focus-visible)`, so an emulated hover can stick after a tap. At line 1133 the card's `transition: scale 120ms var(--ease-out)` is available only to a fine pointer. The whole section rises as one at line 2069.

## Target and steps

1. Retain the existing 200 ms, 6 px welcome rise. Bring the starter grid in together via `@starting-style`, opacity 0 to 1 over 150 ms after 50 ms. Make focus immediately visible. Never stagger individual prompts.
2. Keep the four Aptiv accent pairings. Tie the corresponding route highlight to press and focus, limiting hover to `(hover: hover) and (pointer: fine)`. Use the existing scale .98 for a pointer press in 120 ms and release in 100 ms.
3. Use `--ease-out` (`cubic-bezier(0.23, 1, 0.32, 1)`) as in the existing welcome rise. Reduced motion retains static selection feedback. Keep keyboard focus and editing immediate.

## Boundaries and verification

Keep artwork, copy, prompt order and send behavior intact. After `yarn build`, enable `WELCOME_STATE_BROWSER_TEST=1` for `node --import tsx/esm --test tests/welcome-state-browser.test.mjs`. At 10% playback verify one group entrance. Tap and release, then focus each prompt. At 320 px the last prompt and composer must still fit.
