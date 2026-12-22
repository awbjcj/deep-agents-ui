# Deep Agents UI — VSDA

[简体中文](README.zh-CN.md)

This is the chat app for [VSDA Deep Agent](../vsda-deep-agent). Type a
question, read the answer, and review actions when the agent asks. The app uses
Next.js (App Router) and React.
[`@langchain/langgraph-sdk`](https://www.npmjs.com/package/@langchain/langgraph-sdk)
connects it to LangGraph, and the FastAPI backend handles sign-in.

The app is based on
[`langchain-ai/deep-agents-ui`](https://github.com/langchain-ai/deep-agents-ui).
It adds Aptiv branding and account features such as model and connection
settings, weekly token limits, and admin controls. You can review tool actions
and open files from your chat. The backend uses JWTs to sign you in and applies
the permissions for your role (`user`, `developer`, or `admin`).

## Quick Start

```bash
# 1. Use the pinned Node LTS version
nvm use                       # reads .nvmrc

# 2. Install Yarn 1 and the locked dependencies
npm install --global yarn@1.22.22
yarn install --frozen-lockfile

# 3. Configure the deployment URL
cp .env.example .env          # set NEXT_PUBLIC_DEPLOYMENT_URL

# 4. Run the dev server (http://localhost:3000)
yarn dev
```

This is a single-package app, so `.yarnrc` disables Yarn 1's workspace handling
to avoid warnings from published dependency manifests. The PostCSS resolution
sets a minimum of `8.5.33` for transitive dependencies, including Next.js;
`yarn.lock` pins the installed version.

In development the app proxies `/api/*` to the LangGraph + FastAPI runtime at
`http://localhost:2024` (override with `LANGGRAPH_API_URL`), so start the backend
(`make dev` in [`../vsda-deep-agent`](../vsda-deep-agent)) alongside the UI.

Open <http://localhost:3000>, sign in, and start a chat. Sign-up depends on the
server's policy. Open **Workspace** to choose a model, inspect usage, manage
tools and tokens, or link a chat app. Use **Account settings** for your profile,
requests, verified email and data export. Under **Password**, you can request
a reset link if your verified address is eligible. Administrators manage role policy,
requests and linked Copilot accounts in the **Admin console**.
[Workspace and account guide](docs/architecture/README.md)

## Scripts

| Command                             | Description                                                       |
| ----------------------------------- | ----------------------------------------------------------------- |
| `yarn dev`                          | Dev server with Turbopack on `localhost:3000`                     |
| `yarn build`                        | Export production files to `out/` for the backend's `/chat` route |
| `yarn typecheck`                    | Generate Next.js declarations and check types without a build     |
| `yarn lint` / `yarn lint:fix`       | ESLint                                                            |
| `yarn format` / `yarn format:check` | Prettier                                                          |
| `yarn test`                         | Node test runner over `tests/**/*.mjs`                            |

## Browser tests

UI flows have opt-in Playwright suites (`tests/*browser*.test.mjs`). `yarn test`
skips them unless their flag is set, for example:

```bash
TASK_OUTCOME_BROWSER_TEST=1 node --import tsx/esm --test tests/task-outcome-browser.test.mjs
```

Suites that load the full chat serve the static export in `out/`, so run
`yarn build` first. The build can call the agent on the serving origin
(`same-origin`, or unset) or on a separate `NEXT_PUBLIC_DEPLOYMENT_URL`; the
fixtures intercept both.

Install Playwright's Chromium with `yarn playwright install chromium` where
Playwright supports the host. On hosts it doesn't support, such as Ubuntu 20.04,
the suites fall back to the system Google Chrome (`tests/browser-fixtures.mjs`).
Each suite's `*_PLAYWRIGHT_MODULE` and browser executable variables still
override both.

[CI](.github/workflows/ci.yml) runs the default Node suite and four browser
suites covering sign-in, header layout, starter prompts and account settings.
These use local fixtures. They do not require a live backend or send email.

## Configuration

Environment variables (see `.env.example`):

| Variable                        | Required | Description                                                                                   |
| ------------------------------- | -------- | --------------------------------------------------------------------------------------------- |
| `NEXT_PUBLIC_DEPLOYMENT_URL`    | Dev only | LangGraph deployment URL; `same-origin` (or unset in a static export) uses the serving origin |
| `NEXT_PUBLIC_LANGSMITH_API_KEY` | No       | Visible to anyone loading the UI. Leave blank when using the backend proxy.                   |
| `LANGGRAPH_API_URL`             | No       | Dev-only override for the `/api/*` proxy target                                               |

The assistant ID is selected in the UI and stored in `localStorage`; the JWT from
login is also kept client-side and attached to backend requests.

### Assistant availability

Select **Switch agent** to see the agents your account can use. **VSDA Deep
Agent** is the default. Choose another agent before starting a chat with it.
Each chat keeps the agent it started with.

Three agents have extra access rules.

- **VSDA Task Agent**: developer and admin accounts only, and only after an
  administrator enrolls the account on the server (`VSDA_ORCHESTRATION_ROLLOUT`
  and `VSDA_ORCHESTRATION_ALLOWLIST`). It must be chosen explicitly.
- **VSDA Code Analyzer Agent**: developer and admin accounts only. Its SCM
  credential, Copilot credential and Copilot quota panels in **Workspace →
  Tokens** appear only for these accounts.
- **VSDA Log Analyzer Agent**: developer and admin accounts with the same
  `can_use_code_analyzer` profile permission as Code Analyzer.

The UI reads `can_use_task_agent` and `can_use_code_analyzer` from
`GET /api/user/profile` (treated as `false` when an older server omits them)
through `src/lib/agent-access.ts`. Ordinary `user` accounts never see these
assistants, their descriptions, welcome copy or settings panels, and a saved or
bookmarked selection of one falls back to VSDA Deep Agent. The server enforces
the same rules and answers 403 for runs and `/api/code-analysis/*` or
`/api/user/scm/*` requests from accounts without access.

### Prepare multiple repositories in Code Analyzer

Select **VSDA Code Analyzer Agent** and open **Repository workspace** above the
message box. Open **Repositories** and choose the code to read. If asked to sign
in to a code server, go to **Workspace → Tokens**. You can browse for a
repository and version, or type them in. Add up to 20 versions, including more
than one from the same repository. To add related code, select **Find
dependencies** and choose any Gerrit submodules or supported Bazel dependencies
you need.

Select **Prepare workspace** to copy the versions you chose to the worker. When
it’s ready, open **Analysis** and enter a question. You can pick an engine,
compare two versions, or list questions the report should answer. Follow the
progress and open the report in the chat.

You can reopen the prepared workspace after refreshing the same browser tab.
While you stay in the same chat, your selections and question stay when you
close the workspace or switch its tabs. If the prepared copy expires or the
worker removes it, select **Prepare workspace** again.

### Analyze MAT logs and review chat history

Open **VSDA Log Analyzer Agent** and save your Aspera username and password in
**Workspace → Tokens → Aspera**. Paste an Aspera Shares link to start. If you
have a Jira ticket with an Aspera **Log Location**, ask **VSDA Deep Agent** or
**VSDA Task Agent** to look up the ticket and send the link to Log Analyzer.
Select a small plot in the answer to open it at full size.

The app updates a chat’s title when the server finishes naming it. You can queue
a message to guide the agent while it works. Earlier messages stay in the chat.
Code preparation and analysis progress appear together in the conversation.

### Admin settings

Open a saved credential or endpoint summary to see its settings. In **Code
analysis**, choose a shared Deep Agent model only if both the Developer and
Admin roles can use it. Copilot analysis has its own list of allowed models and
its own default. In **Tools**, check which tools are available and choose which
roles can use them.

### Deployment profiles

`next.config.ts` selects behavior by build mode:

- **dev** (`next dev`) — talks to `http://localhost:2024`; rewrites proxy `/api/*`.
- **build / deploy** (`yarn build`) — a **static export** served under
  `basePath: /chat`. An absolute `NEXT_PUBLIC_DEPLOYMENT_URL` is baked in at
  build time (`make deploy` uses `https://agent.vsda.top`); `same-origin`, or no
  value, makes the export call the origin that served it (`make build`, the
  native run, and the desktop app). Static exports ignore rewrites, so there is
  no dev proxy in this mode.

Production builds are orchestrated from the backend repo: `make build` /
`make deploy` in [`../vsda-deep-agent`](../vsda-deep-agent) run
the backend's `scripts/rebuild.sh`, which builds this UI, copies the export into its
static-files directory, and serves it from the FastAPI app on port 8000.
All production builds use `output: "export"`, including a plain `yarn build`.
Use `yarn dev` for local development. Next.js cannot serve this export with `next start`.

## Architecture

![Chat, Workspace, Account settings and Admin console](docs/architecture/workspace-map.png)

[Open the workspace map](docs/architecture/workspace-map.html) ·
[Explore chat streaming and recovery](docs/architecture/interactive/chat-stream.html) ·
[Read the workspace and account guide](docs/architecture/README.md)

App Router layout under `src/`:

```
src/
  app/
    page.tsx                 Main chat experience
    login/, forgot-password/, reset-password/ Auth screens (shared shell in components/auth/)
    tasks/                   Scheduled tasks
    components/              Chat UI, sidebars, dialogs, approvals
    hooks/                   useChat, useThreads, useTokenUsage, ...
    types/                   Shared TS types
    utils/                   Stream modes, markdown helpers
  providers/                 Auth, Chat, Client, Connectivity, Notifications, Theme
  lib/                       auth, config, uploads, utils
  components/ui/             Reusable primitives (Radix-based)
```

Key pieces:

- **Auth & roles** — `providers/AuthProvider.tsx` + `lib/auth.ts`. JWTs are
  decoded client-side for role and expiry. The backend enforces authorization.
- **Chat streaming** — `hooks/useChat.ts` drives the LangGraph stream;
  `ChatInterface` / `ChatMessage` render it. `buildConfig()` injects the
  `system_username` the backend uses to resolve per-user tokens.
- **Conversation Projection** — an identity-stable transform
  (`hooks/internal/conversationProjection.ts`) that reconciles tool results into
  their calls and preserves referential identity so memoized renderers skip work
  during streaming. See [`CONTEXT.md`](./CONTEXT.md) for the rationale.
- **Markdown** — `MarkdownContent` renders GitHub-flavored Markdown
  (`remark-gfm`), LaTeX (`remark-math` + `rehype-katex`), and highlighted code.
- **Human-in-the-loop** — `ToolApprovalInterrupt` / `BatchToolApprovalInterrupt`
  surface approve / edit / reject prompts for write-capable tools.
- **Model, connectivity & budgets** — `ModelQuickPicker` / `ModelSidebar`,
  `ConnectivitySidebar`, and `TokenManagementSidebar` / `useTokenUsage` map to
  the backend's per-user model selection and weekly usage endpoints. **Workspace →
  Connections** also offers Personal Copilot when enabled.
- **Admin** — `AdminPanel` opens user and role management, account request
  review, runtime policy and dataset curation for administrators.

## Tech Stack

- Next.js 16 (App Router) · React 19 · TypeScript 6
- Tailwind CSS 4 with Radix UI primitives
- `@langchain/langgraph-sdk` for streaming
- Node 26 LTS (`.nvmrc`) · Yarn 1.22 (`packageManager`)

Tailwind CSS 4 targets Safari 16.4+, Chrome 111+, and Firefox 128+.

## Related

Version tags and GitHub Releases are generated automatically from stable
`main` history after CI passes. See [automated versioning](docs/versioning.md)
for version rules, historical labels, and the release cadence.

- Backend & agent graphs: [`../vsda-deep-agent`](../vsda-deep-agent)
- Upstream project: https://github.com/langchain-ai/deep-agents-ui
- Deep Agents: https://github.com/langchain-ai/deepagents
