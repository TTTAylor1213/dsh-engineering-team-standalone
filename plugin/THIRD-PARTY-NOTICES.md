# 第三方声明

客户端 `lib/client.js` 内嵌 [Tabler Icons v3.34.1](https://github.com/tabler/tabler-icons/tree/v3.34.1/icons) 的 12 枚 SVG 图标。路径取自上游提交 `e8fcec66034d15fa893d4d3c740e584f8518ed44`，在 `src/client/icons.tsx` 以 React 组件渲染。下文保留 [上游 MIT 许可证](https://github.com/tabler/tabler-icons/blob/e8fcec66034d15fa893d4d3c740e584f8518ed44/LICENSE) 原文。

插件运行时使用 DSH 提供的 Host peer 和客户端 React。目录安装或源码构建使用 `npm ci` 读取 `package-lock.json`。各依赖沿用各自的许可，原生 CLI 由使用者分别安装。

内置 `src/client/avatars.png` 是项目使用 ImageGen 生成并裁切的头像图集，构建时内嵌为数据 URI。`icon.svg` 沿用项目早期的插件标识。参考图和用户上传的头像不随插件分发。

## Tabler Icons v3.34.1

```text
MIT License

Copyright (c) 2020-2024 Paweł Kuna

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
