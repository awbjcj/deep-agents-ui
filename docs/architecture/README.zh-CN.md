# 对话、工作区与账号操作

[English](README.md) · [项目主页](../../README.zh-CN.md)

![对话界面的导航与后端连接](workspace-map-zh-CN.png)

[打开工作区图](workspace-map-zh-CN.html) ·
[查看对话数据流与恢复](interactive/chat-stream-zh-CN.html)

## 功能入口

| 界面                         | 可执行的操作                                                                                                         |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| 对话区                       | 发送消息或加入队列、跟踪任务进度、审核工具操作、打开文件、评价回复或子智能体的工作                                   |
| Workspace（工作区）          | 选择模型、查看用量、管理工具和技能、添加令牌、连接聊天机器人、设置模型连接方式及查看附件                             |
| Account settings（账号设置） | 修改用户名或密码，在 Privacy 验证新邮箱或导出个人数据，在 Requests 提交申请或撤回待处理申请                          |
| Admin console（管理控制台）  | 在 People 审核申请，在 Models 和 Tools 设置角色规则，在 Runtime 管理个人 Copilot，在 RL Dataset 审查与导出获准的轨迹 |

桌面上通过标题栏打开 **Account settings**。窄屏下，通过账号菜单打开。**Admin console** 有单独的标题栏按钮，仅管理员可用。

## 设置如何生效

- **工具。** 工作区将账号可用的工具按可折叠类别展示。用户可在角色规则和账号授权范围内选择工具。管理员通过相同的类别结构编辑角色权限。
- **申请。** 可从 **Account settings → Requests**，或从 **Models、Tools、Usage** 的相关入口提交。服务端返回当前账号可申请的选项。管理员在 **People** 审核。
- **隐私。** 新邮箱验证通过后才会生效。下载个人 ZIP 时需要当前密码，可选择是否包含对话。
- **个人 Copilot。** 在 **Workspace → Connections** 完成 GitHub 设备授权，再开启 **Use my GitHub Copilot credit（使用我的 GitHub Copilot 额度）**。同一面板可查看额度、关闭个人路由或断开连接。功能由管理员启用，并需要配置网关。

## 界面示例

以下为浏览器测试截图。界面沿用应用的英文按钮和标签，账号与额度为测试数据。

![桌面端的新申请对话框，按额度、权限、报告和账号分类](screenshots/request-hub-desktop.png)

![移动端的个人 Copilot 面板，显示关联账号、额度开关和剩余额度](screenshots/personal-copilot-connected-mobile.png)

## 对话连接与恢复

已登录的客户端发送图运行请求时会附带 Bearer 令牌。对话逻辑将流式事件与线程历史合并，显示待审核操作，并可重新连接正在运行的任务。发送失败时，编辑框保留草稿。账号、智能体、工具及资源权限由后端检查。

桌面布局为对话保留空间。窄屏下，设置以覆盖面板打开。具体尺寸和导航方式见[面板布局](../panel-layout.zh-CN.md)。

[对话入口](../../src/app/page.tsx) ·
[已认证的客户端](../../src/providers/ClientProvider.tsx) ·
[对话逻辑](../../src/app/hooks/useChat.ts) ·
[工作区选项](../../src/app/components/WorkspacePanel.tsx) ·
[账号标签页](../../src/app/components/ChangeProfileDialog.tsx) ·
[管理控制台选项](../../src/app/components/AdminPanel.tsx)

部署设置和服务端行为见后端的[账号、权限与分析指南](https://github.com/awbjcj/vsda-deep-agent/blob/dev/docs/architecture/access-and-analysis.zh-CN.md)。
