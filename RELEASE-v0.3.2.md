# DSH Engineering Team v0.3.2

修复了 Codex 职位在调用工具后，完整退出并重开 DSH Desktop 时无法继续原群会话的问题。已能恢复原线程继续对话。独立插件保留 V0.3 的「职位」和「团队」界面，并由同一个插件接入原生 Codex 和 Claude Code。

## 安装

**推荐：标准 DSH 插件包。** 从 Assets 下载 `local-dsh-engineering-team-0.3.2.tgz`，核对同名 `.sha256` 文件。先启动过一次 Windows DSH Desktop `0.2.2-rc.5` 以初始化配置。若已按目录安装同名插件，先移除旧安装。退出 Desktop，在下载目录运行：

```sh
dsh plugin --profile desktop add ./local-dsh-engineering-team-0.3.2.tgz
```

重开 Desktop 即可使用。原目录安装包 `dsh-engineering-team-0.3.2.zip` 仍可下载：解压后在 `plugin` 目录用 Node.js 24 运行 `npm ci`，再从 Desktop 的「插件 → 添加插件」添加该目录。GitHub 自动生成的 Source code 对应首次发布的标签；标准包是在该版本上补充宿主依赖声明后打包的。

## 验证范围

标准包已由 DSH CLI 在隔离的 Desktop 配置中安装并注册，用户随后确认桌面验证没有问题。

在 Windows DSH Desktop 上，原图标版 `0.3.2` 已实测：从群聊点名可获得 Codex 回复；成员调用工具后，完整重启 Desktop 仍能在原线程续聊；审批选择「允许一次」后文件写入，选择「拒绝」后文件未创建。

Tabler 图标版的 Host 构建产物与上述版本逐字节相同。更新并重启 Desktop 后，已核对职位页、团队页的新图标及原有群聊记录。本轮没有再次发起模型任务，未验证运行中的停止图标；Claude Code 尚未完成 Desktop 功能验收。

本版从独立的公开提交开始，以 MIT 许可发布自有代码和素材。职位和团队界面采用 Tabler Icons 的 12 枚 SVG 图标，上游署名和许可随包保留。两份声明分别见 `plugin/LICENSE` 和 `plugin/THIRD-PARTY-NOTICES.md`。
