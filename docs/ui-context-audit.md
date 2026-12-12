# UI and project context audit

Reviewed on 2026-12-12. This is a record of the changes and their rationale.
Use [the setup guide](../README.md) for current commands.

The initial inventory covered 1,142 tracked and unignored files, including 382
under `src/`. The review followed route imports, checked references against the
working tree and compared behavior with the backend contracts and browser
fixtures. File dates helped locate evidence. Generated builds, installed
packages and historical screenshots were outside the line-by-line review.

## Confirmed defects

- A numeric saved agent ID could stop the chat shell. [Configuration reads](../src/lib/config.ts)
  now reject malformed IDs while preserving the engine, legacy names and custom UUIDs.
- Chat and scheduled tasks lacked page titles. Settings and sign-in landmarks
  were mis-scoped. Agent and model pickers now include the visible labels in
  their accessible names. The model description retains the exact output limit.
- At 800px the shortcut hint overlapped Send by 8px. Compact mode now starts
  earlier. A sweep from 320px to 1440px in 8px increments found no overlap.
- After a failed task save, the enabled action briefly had 3.24 to 1 contrast.
  Buttons now change disabled opacity immediately and retain press feedback.
- The signed-in reset action was reachable only through an unused sidebar.
  [Account settings](../src/app/components/ChangeProfileDialog.tsx) now offers
  it under Password when the profile reports a verified address and enables
  recovery. The request stops if the signed-in account changes.
- Browser fixtures omitted notification state, thread creation or the interrupt
  ID on an approval. Focus assertions now wait for dialog unmount. A late render
  could also consume a simulated reconnect before reload. The fixture seeds it
  on page exit and checks that both reconnects follow history loading.
- `yarn start` failed after a successful [static export](../next.config.ts).
  Both setup guides now distinguish local development from backend hosting at
  `/chat`. The unsupported script and unused source-only lint wrapper are gone.

## Design and maintenance decisions

New conversations center the editable starters and composer together. Short
screens can scroll the prompts independently. Active transcripts retain their
bottom composer. The header and sign-in form use simpler surfaces. The Tools
summary distinguishes active tools from unsaved selections.

The current profile dialog, model picker and admin console cover the former
account sidebar. Removing that sidebar and its private model selector leaves
one active implementation of each workflow. Two browser fixtures still use
`TooltipIconButton`, so it stays.

No application, build or test import required `diff`, `lodash`, `sass` or
`@langchain/langgraph`. The backend packages the static export. A frozen
install and production build succeeded without those dependencies.
`@langchain/core` stays because the LangGraph SDK requires it as a peer.
Browser fixtures import `esbuild` directly, so it is a development dependency.

## Project instructions

| Reference                                                                 | Decision                                                                                                                                                            |
| ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [CLAUDE.md](../CLAUDE.md)                                                 | Keep the setup entry points, preview limits, delegated file reconciliation, model-save ordering and grading privacy rules. Avoid another copy of the startup guide. |
| [CONTEXT.md](../CONTEXT.md) and [workspace guide](architecture/README.md) | Consult for streaming identity, account boundaries and ownership of state.                                                                                          |
| [Brand guide](../aptiv-brand-design/README.md)                            | Use the checked-in tokens, Formular fonts and shared controls. Keep presentation rules separate. Removed the obsolete frontend path and missing prototype index.    |
| Historical plans, screenshots and reports                                 | Keep for regression analysis. Counts and assumptions describe their original revisions.                                                                             |
| App-managed skills and memory                                             | Preserve the product's permissions, draft review, account isolation and server policy. Coding assistant configuration is maintained separately.                     |

## Verification boundaries

[CI](../.github/workflows/ci.yml) now runs the default Node suite and four
fixture-based browser suites alongside the production build. The broader
browser review used a separate checkout so screenshots could not replace
tracked evidence. Accessibility checks sampled multiple states and themes.
Live approvals, email delivery, physical devices and screen readers were
outside this review.
