# Deep Agents UI — VSDA

[English](README.md) · [后端项目](https://github.com/awbjcj/vsda-deep-agent/blob/dev/README.zh-CN.md)

这是 VSDA Deep Agent 的对话界面。你可以向智能体提问、查看流式回复、打开生成的文件，并在智能体需要时审核工具操作。FastAPI 负责登录和权限检查，前端通过 LangGraph 客户端发起和查看对话运行。

## 快速开始

```bash
nvm use
npm install --global yarn@1.22.22
yarn install --frozen-lockfile
cp .env.example .env
yarn dev
```

在 `.env` 中设置 `NEXT_PUBLIC_DEPLOYMENT_URL`，并在后端仓库运行 `make dev`。开发服务的 `/api/*` 默认代理到 `http://localhost:2024`，可用 `LANGGRAPH_API_URL` 覆盖。打开 <http://localhost:3000> 并登录。是否开放注册由服务端设置决定。

| 命令                                | 用途                                                   |
| ----------------------------------- | ------------------------------------------------------ |
| `yarn dev`                          | 在 3000 端口启动开发服务                               |
| `yarn build`                        | 将生产版本静态导出到 `out/`，由后端在 `/chat` 提供服务 |
| `yarn lint` / `yarn lint:fix`       | 检查或修复代码风格                                     |
| `yarn format` / `yarn format:check` | 格式化或检查格式                                       |
| `yarn test`                         | 运行 Node 测试。浏览器测试需开启相应开关               |

浏览器测试见 [Playwright 英文说明](README.md#browser-tests)。测试完整对话界面的套件使用 `out/` 下的静态导出。[持续集成](.github/workflows/ci.yml) 使用模拟数据检查登录、页头布局、对话提示和账号设置。

## 对话与设置

![对话区、工作区、账号设置和管理控制台](docs/architecture/workspace-map-zh-CN.png)

[打开工作区图](docs/architecture/workspace-map-zh-CN.html) ·
[查看对话数据流与恢复](docs/architecture/interactive/chat-stream-zh-CN.html) ·
[工作区与账号指南](docs/architecture/README.zh-CN.md)

- **Workspace（工作区）** 管理模型、用量、工具、技能、令牌、聊天机器人、连接和附件。管理员启用后，可在 **Connections（连接）** 使用个人 Copilot 额度。
- **Account settings（账号设置）** 用于修改个人资料、验证新邮箱、提交或撤回待处理申请，以及下载个人数据。如果邮箱已验证且服务端允许，可在 **Password（密码）** 中请求重置链接。
- **Admin console（管理控制台）** 用于审核账号申请、配置角色权限、管理个人 Copilot 连接及审阅反馈数据集。
- **Switch agent（切换智能体）** 显示当前账号可选的智能体。VSDA Deep Agent 是默认入口。候选任务智能体需要开发者或管理员资格，并由服务端按账号启用。代码分析和日志分析共用服务端的分析资格。
- **代码与日志分析。** 在 **Repository workspace（仓库工作区）** 固定并准备待分析代码版本。使用 Log Analyzer 时，在 **Workspace → Tokens → Aspera（工作区 → 令牌 → Aspera）** 保存凭据，再粘贴 Shares 链接或从 Jira 转交工单里的日志。对话可以打开日志图表和分析报告。

## 开发与部署

`src/app/page.tsx` 组合对话、线程和设置界面。`src/providers/ClientProvider.tsx` 将登录凭据附加到 LangGraph 客户端。`src/app/hooks/useChat.ts` 管理提交、流式状态与重连。服务端负责验证身份和资源权限。工具审核由对话界面呈现，支持批准、修改或拒绝。

生产构建默认静态导出，由后端在 `/chat` 提供服务，无法通过 `next start` 启动。本地开发请使用 `yarn dev`。静态构建使用编译时设置的 `NEXT_PUBLIC_DEPLOYMENT_URL`。留空或设置为 `same-origin` 时，浏览器访问页面所在的服务地址。后端的 `make build` 和 `make deploy` 会构建并复制界面。静态导出不使用开发代理。

技术栈包括 Next.js 16、React 19、TypeScript 6、Tailwind CSS 4 和 LangGraph SDK。Node 版本见 [`.nvmrc`](.nvmrc)，Yarn 版本见 [`package.json`](package.json)。

- [面板尺寸与布局](docs/panel-layout.zh-CN.md)
- [版本规则（英文）](docs/versioning.md)
- [上游 Deep Agents UI](https://github.com/langchain-ai/deep-agents-ui)
