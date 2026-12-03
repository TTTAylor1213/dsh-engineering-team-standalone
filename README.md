<p align="center"><img src="plugin/icon.svg" width="84" height="84" alt="工程团队插件图标"></p>
<h1 align="center">DSH Engineering Team</h1>
<p align="center">把开发、审查和项目负责人叫进同一个 DSH Desktop 群聊。</p>
<p align="center"><a href="https://github.com/TTTAylor1213/dsh-engineering-team-standalone/releases/tag/v0.3.2">下载 v0.3.2</a> · <a href="plugin/README.md">安装指南</a> · <a href="RELEASE-v0.3.2.md">版本说明</a> · <a href="LICENSE">MIT</a></p>

## 从一条群消息开始

> `@dev 请检查刚才的改动，运行相关测试，把结果发回群里。`

在侧栏的 **职位** 页给成员设定职责、执行端和权限，再到 **团队** 页选群、点名。成员把结果带回群里；下次在同一个群点名，可以接着上次的工作继续。换一个群，同一职位会单独保留会话。

| 你想做什么 | 在哪里操作 |
| :--- | :--- |
| 让负责人拆任务，或直接找某个成员 | 在「团队」设置负责人，或在消息里输入 `@` 选人 |
| 让开发用 Codex、给审查分配另一套执行端 | 在「职位」选择 DSH、原生 Codex 或 Claude Code，设置模型与职责 |
| 查看成员为什么在等待，决定是否允许写入 | 打开对应成员会话，查看请求后选择允许或拒绝 |

## 安装与第一次点名

已验证环境：**Windows · DSH Desktop `0.2.2-rc.5` · Node.js 24**。要使用 Codex 职位，请先登录 Codex CLI，并确保 Desktop 能找到 `codex.exe`。

1. 从 [v0.3.2 下载页](https://github.com/TTTAylor1213/dsh-engineering-team-standalone/releases/tag/v0.3.2) 下载标准插件包 `local-dsh-engineering-team-0.3.2.tgz` 和同名 `.sha256` 文件，核对校验值。首次安装请先打开 Desktop 一次；如果之前按目录安装过同名插件，先移除旧安装，再退出 Desktop。
2. 在下载目录执行以下命令，无需解压或编译：

   ```sh
   dsh plugin --profile desktop add ./local-dsh-engineering-team-0.3.2.tgz
   ```

3. 重开 Desktop，打开 **团队**，发送 `@dev 请回复「已就绪」`。看到该成员回复，就完成了第一次点名。使用目录安装 ZIP 的步骤见[安装指南](plugin/README.md)。

从源码使用时，在仓库的 `plugin` 目录运行：

```sh
npm ci
npm run build
```

## 本版验证了什么

`v0.3.2` 修复了 Codex 调用工具后、重启 Desktop 无法继续原会话的问题。真实 Desktop 已验证 Codex 点名、工具调用、重启续聊，以及审批允许后写入、拒绝后不落盘。随后替换为 Tabler 图标的版本另验了职位页、团队页和原有群聊；Claude Code 尚未完成功能验收。详见[验证记录摘要](RELEASE-v0.3.2.md#验证范围)。

## 许可

本项目自有代码与随附自有素材采用 [MIT](LICENSE)。界面内置的 12 枚 Tabler 图标保留上游版权和 MIT 许可，详见[第三方声明](plugin/THIRD-PARTY-NOTICES.md)。插件不分发 Codex CLI 或 Claude Code CLI。
