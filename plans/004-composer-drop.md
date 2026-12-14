# 004 — Keep the file drop target steady

- Baseline `92554d1` · High · Feedback and interruption
- Scope includes the composer, attachment chips and shared styles.

## Problem

`src/app/components/ChatComposer.tsx:590` runs `onDragLeave={() => setIsDragging(false)}` even when the drag crosses a nested control. In `src/app/components/AttachmentChip.tsx:73` the chip transitions only `border-color,background-color`. New files appear without a connection to the drop.

## Target and steps

1. In the form, track nested file entries and exits, clear on drop, and keep ordinary text drags alone. Honor the existing disabled state and upload checks.
2. Place an absolute, pointer-transparent drop label inside the form. Use the Aptiv action and surface roles with a solid fallback for higher contrast or reduced transparency. Retarget opacity between 0 and 1 in 150 ms on entry and 100 ms on exit. Keep the backdrop blur constant.
3. Follow the `@starting-style` pattern in `src/app/globals.css:2007` for new pointer-added chips. Start at opacity 0 and scale .97, settling in 150 ms. Keep the existing local ID through upload state changes. Use `--ease-out` (`cubic-bezier(0.23, 1, 0.32, 1)`) throughout and make reduced motion instant.

## Boundaries and verification

Keep the composer and file names in place. Do not delay drop handling or change upload requests. Build with `yarn build` and enable `COMPOSER_LAYOUT_BROWSER_TEST=1` for `node --import tsx/esm --test tests/composer-layout-browser.test.mjs`. At 10% playback drag across the textarea and toolbar, leave, return and drop. The label must stay steady across children, clear on exit and leave the composer usable in both themes.
