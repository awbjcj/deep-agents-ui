# Chat, workspace and account flows

[简体中文](README.zh-CN.md) · [Project README](../../README.md)

![Chat UI navigation and backend connection](workspace-map.png)

[Open the workspace map](workspace-map.html) ·
[Explore chat streaming and recovery](interactive/chat-stream.html)

## Where to go

| App surface      | What you can do                                                                                                                                              |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Conversation     | Send or queue messages, follow progress, review tool actions, open artifacts and rate responses or subagent work                                             |
| Workspace        | Choose models, see Usage, manage Tools and Skills, add Tokens, link Bots, choose Connections and view Attachments                                            |
| Account settings | Change username or password, verify a new email or export personal data under Privacy, and submit or withdraw pending Requests                               |
| Admin console    | Review requests in People, set role policy in Models and Tools, manage Personal Copilot in Runtime, and curate or export approved trajectories in RL Dataset |

Open **Account settings** from the header on desktop or the account menu on
narrow screens. **Admin console** has its own header button and requires an
administrator account.

## What happens when you make a change

- **Tools.** Workspace shows the tools available to your account in collapsible
  categories. Your choices apply within role policy and any account grants.
  Administrators use the same category structure to edit role policy.
- **Requests.** Start in Account settings → Requests, or from a relevant
  action in Models, Tools or Usage. The server supplies the choices available to
  your account. Administrators review the request in People.
- **Privacy.** An email change takes effect after verification at the new
  address. The personal ZIP export asks for your current password and lets you
  choose whether to include conversations.
- **Personal Copilot.** In Workspace → Connections, complete GitHub device
  authorization, then enable **Use my GitHub Copilot credit**. Use the same
  panel to check quota, turn off personal routing or disconnect. The feature
  requires administrator enablement and a configured gateway.

## Screen examples

These browser-test captures use fixture accounts and quota data.

![Desktop request dialog with quota, access, reports and account categories](screenshots/request-hub-desktop.png)

![Mobile Personal Copilot panel with a linked account, credit switch and quota](screenshots/personal-copilot-connected-mobile.png)

## How chat stays connected

The authenticated client attaches the signed-in user's bearer token to graph
requests. The chat hook combines streamed events with thread history, renders
pending tool review, and can rejoin an active run. When a send fails, the
composer preserves the draft. The backend enforces account, assistant, tool
and resource access.

Desktop columns reserve room for the conversation. Compact layouts open
settings as overlays. See [column layout](../panel-layout.md) for widths and
navigation behavior.

[Chat entry](../../src/app/page.tsx) ·
[Authenticated client](../../src/providers/ClientProvider.tsx) ·
[Chat hook](../../src/app/hooks/useChat.ts) ·
[Workspace sections](../../src/app/components/WorkspacePanel.tsx) ·
[Account tabs](../../src/app/components/ChangeProfileDialog.tsx) ·
[Admin sections](../../src/app/components/AdminPanel.tsx)

See the backend's [accounts, access and analysis guide](https://github.com/awbjcj/vsda-deep-agent/blob/dev/docs/architecture/access-and-analysis.md)
for deployment settings and server-side behavior.
