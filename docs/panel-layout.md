# Application column layout

[简体中文](panel-layout.zh-CN.md)

The conversation is the primary work area. Desktop sidebars use shared pixel
budgets, converted to percentages for the resize library, so saved layouts and
dragging cannot squeeze the chat or grow sidebars across an ultrawide display.
These limits follow the existing Aptiv typography and spacing scale.

| Column        | Minimum | Opening width                                  | Maximum         |
| ------------- | ------- | ---------------------------------------------- | --------------- |
| Threads       | 256px   | 288px                                          | 360px           |
| Chat          | 480px   | Remaining space                                | Remaining space |
| Workspace     | 432px   | Align to the header divider when space permits | 768px           |
| Admin console | 432px   | At least 640px when the chat budget permits    | 768px           |

Workspace and Admin share minimum and maximum widths. Workspace prefers the
header divider between agent selection and the theme toggle. Admin uses the
wider of that alignment and a 640px preference, then applies the available-space
limits. The layout reserves at least 480px for chat and respects the Threads
column's budget. Both resize handles respect the other columns' minimum widths.

Below 1280px, side panels use the existing full-width overlay layout. Expand and
Restore remain available for dense settings and skill editing. Each column
scrolls within the application height, and resize handles have accessible names
and keyboard support. Thread filters and management controls occupy a separate
row so they fit throughout the allowed width range.

Workspace and Admin share a settings shell. A short panel can place the grid
beside the settings content at 480px wide. At 720px, Workspace and expanded
Admin panels use a vertical rail when the panel is tall enough for every
destination. The active form stays in place as the layout changes. Keyboard
navigation lets you move focus before activating a section.

Settings forms register unsaved state with an account-scoped boundary. Leaving a
dirty section or closing/switching panels asks before discarding changes. Token
values remain in form memory, and their Save/Discard footer stays outside the
scrolling fields. See [the UI review](ui-layout-review-2026-11-07.md) for the full
surface inventory and rendered regression coverage.
