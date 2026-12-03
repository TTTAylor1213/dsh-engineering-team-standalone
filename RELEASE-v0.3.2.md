# DSH Engineering Team v0.3.2

修复了 Codex 职位在调用工具后，完整退出并重开 DSH Desktop 时无法继续原群会话的问题。已能恢复原线程继续对话。独立插件保留 V0.3 的「职位」和「团队」界面，并由同一个插件接入原生 Codex 和 Claude Code。

## 安装

从 Assets 下载 `dsh-engineering-team-0.3.2.zip`，用附件 `dsh-engineering-team-0.3.2.zip.sha256` 校验。解压后在 `plugin` 目录用 Node.js 24 运行 `npm ci`，到 Windows DSH Desktop `0.2.2-rc.5` 的「插件 → 添加插件」填入该目录的绝对路径。详细步骤见 ZIP 内的 `plugin/README.md`。

## 验证范围

在 Windows DSH Desktop 上，原图标版 `0.3.2` 已实测：从群聊点名可获得 Codex 回复；成员调用工具后，完整重启 Desktop 仍能在原线程续聊；审批选择「允许一次」后文件写入，选择「拒绝」后文件未创建。

Tabler 图标版的 Host 构建产物与上述版本逐字节相同。更新并重启 Desktop 后，已核对职位页、团队页的新图标及原有群聊记录。本轮没有再次发起模型任务，未验证运行中的停止图标；Claude Code 尚未完成 Desktop 功能验收。

本版从独立的公开提交开始，以 MIT 许可发布自有代码和素材。职位和团队界面采用 Tabler Icons 的 12 枚 SVG 图标，上游署名和许可随包保留。两份声明分别见 `plugin/LICENSE` 和 `plugin/THIRD-PARTY-NOTICES.md`。
