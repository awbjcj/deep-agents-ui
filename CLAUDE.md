# VSDA Deep Agent frontend

Before building or changing UI, read [DESIGN.md](DESIGN.md).

Use the Node version in `.nvmrc` and Yarn 1. This is the Next.js root. See
[README](README.md) for local setup, [CONTEXT](CONTEXT.md) for streaming terms
and [the workspace guide](docs/architecture/README.md) for account boundaries.

`yarn test` skips opt-in browser tests. Build the static export with `yarn build`
before running full-app suites. Set the suite's flag, for example
`MODEL_PICKER_BROWSER_TEST=1 node --import tsx/esm --test tests/model-quick-picker-browser.test.mjs`.
The backend serves `out/` under `/chat`. Keep secrets out of `NEXT_PUBLIC_*`.

## Contracts to preserve

- **Rendering**. `MarkdownContent` supports GFM, KaTeX and highlighted code.
  Keep typography under `theme.extend.typography`. In `FileContentView`, Markdown
  document mode preserves authored syntax and separates YAML frontmatter.
  Bound Preview and Source before parsing with `FILE_PREVIEW_CHARACTERS`
  in `src/lib/file-preview.ts` (currently 50,000 characters). Copy, edit
  and download use the whole file. `artifactPreview.ts` reconstructs transcripts,
  removes read-file gutters and defaults legacy text artifacts to Source.
  These are display transforms only.
- **Files**. A subagent's files reach root state when its task returns.
  `src/lib/pending-files.ts` overlays pending writes on root files.
  `useChat` collects pending writes from `updates|tools:<id>` because the server
  cannot read dynamic subagent namespaces. Keep the Saving overlay until root
  reconciliation or settlement. Upload and delete runs need `refreshFiles`.
- **Model settings**. Workspace and the quick picker share `model-controls.ts`.
  Use display names from `model-names.ts` and exact IDs in tooltips and requests.
  Serialize optimistic saves, roll back failures and keep older reads from undoing a successful
  `MODEL_SELECTION_CHANGED_EVENT`. The allowed-model list still needs to load.
- **Completion**. Detect runtime events by payload across graphs. Use
  `DisclosureCard` for context handoffs, checks and grader revisions. Persisted
  `values.task_outcome` is authoritative. Root custom events can refine details
  but cannot change the execution, task, revision, candidate answer or a terminal
  status. Ignore subgraph grading events and suppress grader tokens, raw errors
  and reason codes. Hide checks for `simple_answer` and `not_evaluated`.
  Show live checks only on the latest answer of a live run.
  Replace only its matching status notice. Keep prior notices, context handoffs
  and grader revisions distinct from user messages. See
  [task outcome logic](src/lib/task-outcome.ts) and
  [browser evidence](docs/evidence/task-outcomes/README.md).
