# Digital components

This kit uses Aptiv imagery and typography with local interaction conventions. The [live specimen](../index.html#components) is a working reference. The [corporate rules](identity.md) apply to brand communication. Product teal, control geometry and dark mode are implementation choices.

## Token contract

[JSON](../assets/design-tokens.json) is the editable source. [Generated CSS](../assets/design-tokens.css) uses a scoped selector and variable references so that each `data-aptiv` subtree can select its own theme. Every primitive has a description. The semantic and component keys identify the role, property and optional state. Dark overrides replace semantic references.

| Layer     | Example                 | Purpose                                                                                           |
| --------- | ----------------------- | ------------------------------------------------------------------------------------------------- |
| Primitive | `--aptiv-raw-vsda-teal` | Absolute value. Names with a palette group come from the guide or its white neutral.              |
| Semantic  | `--aptiv-action`        | Reusable intent. Resolves to the product teal in light mode and lightened Turquoise in dark mode. |
| Component | `--aptiv-button-bg`     | Property on a specific control. Override at the component when needed.                            |

Use the raw palette in specimens. Use roles in UI code. The generator rejects broken references, cross-layer mistakes and low-contrast pairings. It checks 4.5 to 1 for normal text and 3 to 1 for focus, meaningful strokes and series against their specified surfaces. Verify real compositions separately, especially photos.

| Foundation  | Local scale and use                                                                                                                                                                                                                          |
| ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Type        | Caption 12, label 14, body 16, lead 20, heading 24 / 32 / 48, display 64, cover 96. Sizes are rem-based. Use 1.3 leading in brand copy and 1.5 for longer UI passages.                                                                       |
| Space       | A 4 px unit yields 4, 8, 12, 16, 20, 24, 32, 40, 44, 48, 64, 80 and 96 px at the default root size. Use 8 for related controls, 16 for field groups, 24 for panels and gutters.                                                              |
| Layout      | Map the 12-column desktop grid to 8 columns on tablets and 4 on small screens. Stack complex groups, keep reading order and avoid hiding critical actions. The preview stacks the reference column at 66 rem and simplifies grids at 48 rem. |
| Shape       | Keep artwork square. VSDA controls use a 10 px radius and panels use 14 px. Cards have a small shadow and overlays use the theme’s overlay shadow.                                                                                           |
| Interaction | Standard minimum height 44 px. Use 48 for large fields. Reserve 32 for compact desktop elements with sufficient hit area. Use 150 ms for state changes, 200 ms for disclosure motion and respect reduced motion.                             |
| Focus       | Visible two-pixel outline and two-pixel offset. Keep focused controls in view and return focus after a dialog.                                                                                                                               |

## Component behavior

Import [components.css](../assets/components.css) after tokens. Set `class="ap-ui"` and `data-aptiv="light"` or `"dark"` together on the wrapper. Pick native HTML semantics first.

| Class                                 | Rest and variants                                                                                             | Interaction and state                                                                                                                                                                                                |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `.ap-button`                          | Action fill, outline or danger via `data-kind`. One primary action per task.                                  | Hover and pressed use distinct tokens. Tab shows the ring. Use native disabled, or disable activation in code for ARIA-only states. During requests use `aria-busy`, a progress label and prevent repeat submission. |
| `.ap-link`                            | Underlined in running text                                                                                    | Stronger underline on hover. Use an anchor for navigation and a button for actions.                                                                                                                                  |
| `.ap-label`, `.ap-field`, `.ap-check` | Visible label, 16 px input, helper space. Use for input, textarea, select and native checks.                  | Show stronger edge on hover, ring on focus, error edge with `aria-invalid` and explanatory text via `aria-describedby`. Preserve input after an error.                                                               |
| `.ap-panel`, `.ap-dialog`             | Surface, border, grouped content. Use native `dialog` and `showModal()`.                                      | Give the dialog a title. Focus the safe action, support Escape, return focus and announce the result.                                                                                                                |
| `.ap-nav`                             | Navigation links for the thread list                                                                          | Set `aria-current="page"` on the active link alone. Provide an accessible name and visible hover and focus.                                                                                                          |
| `.ap-message`, `.ap-tool`             | Name the speaker, set `data-speaker="user"` on user turns. Use `details` and `summary` for execution details. | Keep the result visible when collapsed. Announce completion once. Offer retry on failure. Avoid announcing each streamed token.                                                                                      |
| `.ap-alert`                           | Label with a strong element. Set `data-status` to info, success, warning or error.                            | Pair state with text. Use `role="status"` for routine feedback and an alert only for urgent updates.                                                                                                                 |
| `.ap-table`                           | Caption, scoped headers, tabular figures, aligned units                                                       | Provide empty, loading and failure messages. Preserve header associations and use a labeled scroll region for wide data.                                                                                             |

Use the supplied pictograms at illustration scale. The existing app uses Lucide at 16–20 px for interface actions. Give icon-only buttons an accessible name. Decorative icons use `aria-hidden="true"`.

## Tailwind and shadcn/ui

Load [the Tailwind v4 mapping](../assets/tailwind.css) after Tailwind and the token stylesheet. It adds namespaced utilities without replacing the app theme.

```html
<section
  data-aptiv="light"
  class="font-aptiv bg-aptiv-canvas text-aptiv-ink"
>
  <button
    class="min-h-aptiv-target rounded-aptiv bg-aptiv-action text-aptiv-action-label hover:bg-aptiv-action-hover focus-visible:outline-aptiv-focus px-6 focus-visible:outline-2 focus-visible:outline-offset-2"
  >
    Save changes
  </button>
</section>
```

For shadcn/ui, keep existing Radix behavior, state attributes and accessible names. Map background/foreground to canvas/text, card to surface, primary/foreground to action/action-label, destructive to error, input to line and ring to focus. Use namespaced utilities on a scoped variant. The app and Tailwind consume complete CSS colors, including opacity modifiers.

## Production integration

The [application theme](../../src/app/globals.css) imports the generated sheet and the Tailwind bridge. Its shadcn variables alias these roles so the chat, account, workspace, admin and task screens share one palette. [Tailwind](../../tailwind.config.mjs) reads the variables directly. The initial theme script and ThemeProvider set data-aptiv on the document element, including for portalled controls. Actions use product teal with white text in light mode and lightened Turquoise with black text in dark mode.

Use the existing [Button](../../src/components/ui/button.tsx), [Popover](../../src/components/ui/popover.tsx) and [Tooltip](../../src/components/ui/tooltip.tsx) for shared behavior. Keep keyboard actions immediate and use the reduced motion preference for transitions. Update the JSON source and regenerate the kit when a role changes.
