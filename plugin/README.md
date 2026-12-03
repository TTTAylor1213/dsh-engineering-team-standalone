# 工程团队 0.3.2 独立版

本插件保留 V0.3 的「职位」和「团队」。在团队群聊指派负责人，或输入 `@` 点名成员；各群分别保存成员会话。角色的模型和思考强度在职位编辑器查看。原生 DSH、Codex、Claude Code 的模型执行互相独立。

## 安装

目标版本为 Windows DSH Desktop `0.2.2-rc.5`。使用 Codex 或 Claude Code 职位时，先登录对应 CLI，并确保 Desktop 的 `PATH` 能找到 `codex.exe` 或 `claude.exe`。

### 标准 DSH 插件包

将 `.tgz` 的 SHA-256 与同一版本提供的校验值比较。新环境先启动 Desktop 一次以初始化 profile，退出 Desktop 后，在包所在目录用随 Desktop 提供的 `dsh` 执行：

```powershell
Get-FileHash .\local-dsh-engineering-team-0.3.2.tgz -Algorithm SHA256
dsh plugin --profile desktop add ./local-dsh-engineering-team-0.3.2.tgz
```

然后重开 Desktop，打开侧栏的「职位」与「团队」，在群内点名 `@dev`。`.tgz` 已包含构建产物，安装由 DSH 完成。若先前按目录路径安装了同名插件，请先从 Desktop 的插件列表移除旧安装。

### 目录安装 ZIP 与源码构建

目录安装使用 Node.js 24。

1. 从对应 GitHub Release 的 Assets 下载 `dsh-engineering-team-0.3.2.zip`，将 `Get-FileHash .\dsh-engineering-team-0.3.2.zip -Algorithm SHA256` 的结果与该 Release 的校验值比较。
2. 把 ZIP 解压到固定目录，在解压后的 `plugin` 目录执行 `npm ci`。ZIP 带有 `lib/` 构建产物。从源码检出或使用 GitHub 自动生成的 Source code 压缩包时，在 `npm ci` 后再执行 `npm run build`。
3. 如果已经安装同名旧插件，先停用旧版。在 Desktop 打开「插件 → 添加插件」，填写刚解压的 `plugin` 目录的绝对路径并启用。随后打开侧栏「团队」，在群聊点名 `@dev`，确认 Codex 职位能够回复。Codex 职位的 Harness 和模型可在「职位」中查看。

## 权限与许可

三档权限和审批由职位决定。审批请求在对应的「团队 · 群名 · 职位名」DSH 成员会话处理。Windows 上 Claude 的受限档使用限定的原生文件工具。`0.3.2` 的 Codex 功能已有 Desktop 验证，Claude Code 功能仍待验收。

项目自有代码、内置头像和插件标识采用 [MIT 许可](LICENSE)。Tabler 图标及外部依赖保留各自的许可，详见[第三方声明](THIRD-PARTY-NOTICES.md)。Codex CLI 和 Claude Code CLI 由使用者自行安装。
