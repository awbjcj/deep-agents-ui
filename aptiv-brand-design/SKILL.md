---
name: aptiv-design
description: Use for Aptiv visual identity, brand reviews, decks, print, social, photography, logos, pictograms, design tokens and VSDA Deep Agent UI. Includes the supplied v5 standards, original artwork, searchable local sources and a working component preview.
user-invocable: true
---

# Aptiv design

Start with [the source map](references/sources.md). Paths below are relative to this skill. For an Aptiv request, use these rules in place of generic presets, example colors, logo generation and stock imagery. For other brands, follow the requested design skill as usual.

1. Identify the medium and audience from the brief. Use the [identity guide](references/identity.md) for voice, colors, typography, layout, illustration and logo handling. Keep the strategy narrative on v5 p. 6 internal.
2. Choose the right starting point.

| Work                                                               | Start here                                                                                                                                                                                                   |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Brand identity, banners, graphics                                  | Use [originals](assets/originals.json), [identity](references/identity.md) and the [asset browser](library.html). Copy existing art intact.                                                                  |
| Presentations, documents, photography, social, video, environments | Follow the [channel guide](references/channels.md) and the relevant native template. Use a working copy.                                                                                                     |
| Web, tokens, VSDA                                                  | Read [components](references/components.md). Use [JSON](assets/design-tokens.json), [scoped CSS](assets/design-tokens.css) and [examples](index.html). Keep product decisions separate from corporate rules. |
| Review                                                             | Report the file or screen, evidence, page number, consequence and a concrete correction. Label local recommendations.                                                                                        |

3. Find assets with `node scripts/library.mjs search "EV Charging"` or browse [Technology icons](library.html?group=Aptiv%20Icons&type=svg&q=03_Technology), including End Markets, Intelligent Edge and Secular Trends. The CLI returns one result per digest with alternate paths. Use the resolved local path for entries marked `[local]`. Never redraw a wordmark, remove its points, invent an unavailable icon or silently substitute a generic logo. Keep full archives, internal examples and machine paths out of deliverables.
4. Check the final size and crop. Keep logo width at least 76 px on screen or 0.75 in for general print, with half its height clear on every side. Use Formular Light and Bold, with Arial in Office or as fallback. Reserve orange for emphasis, points and fine strokes. Use the channel-specific exceptions in the guide.
5. Verify keyboard and focus behavior, contrast, both themes and narrow layouts for UI. Inspect template alignment, overflow and footer fields after export for documents. Cite the relevant guide page or template and identify missing sources.

Use [README.md](README.md) for setup and checks. The PDFs and templates are inside `local/files/` after sync. When the full catalog is unavailable, use the bundled artwork and disclose any missing originals that affect the work.
