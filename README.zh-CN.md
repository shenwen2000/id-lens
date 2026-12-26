# ID Lens

[English](README.md) · Chrome 开发者工具 · 离线 HTML · Node.js 命令行 · MIT

**找出哪些不同的 ID 被 JavaScript 读成了同一个数。** 把解析前的 JSON 交给 ID Lens，就能定位原始数字、完整字段路径、JavaScript 输出和实际存储的整数。

![两个订单 ID 发生碰撞，分页游标也丢失了精度](docs/preview.png)

## 30 秒体验

双击打开 `extension/panel.html`，或使用构建后的单文件 `dist/ID-Lens.html`。可在右上角切换中文和英文。选择「示例 → 订单 ID 碰撞」，或者粘贴以下原文。

```json
{"orders":[{"id":9007199254740992},{"id":9007199254740993}]}
```

原生 `JSON.parse` 把两条 ID 都读成了 `9007199254740992`。点结果中的原值可跳转到对应行。「将不安全整数转为字符串」会预览一份副本，保留原始数字写法。此操作覆盖所有超出安全范围的整数，包括数量等字段。使用前请核对 API 的类型要求。

对于标识符，建议后端直接返回字符串。只拿到已经舍入的数值时，无法还原丢失的数字。

## 加载扩展并查看真实请求

1. 在 Chrome 打开 `chrome://extensions`，开启「开发者模式」。
2. 选择「加载已解压的扩展程序」，选中本项目的 `extension` 文件夹。使用扩展 ZIP 时，先解压并选择包含 `manifest.json` 的目录。[Chrome 官方指南](https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world#load-unpacked)
3. 打开自己的网页，按 F12，在开发者工具的标签栏或 `»` 菜单中找到 **ID Lens**。保持开发者工具开启，刷新网页或重新发起请求。
4. 在 ID Lens 中打开「网络请求」，按方法、域名或路径过滤，选择要检查的响应。较早的响应可能被浏览器清理，请重新请求。[网络 API 说明](https://developer.chrome.com/docs/extensions/reference/api/devtools/network)

浏览器工具栏图标可打开独立编辑器，仅开发者工具面板可以读取网络请求。单文件离线版支持粘贴、拖入 UTF-8 文件和导出。格式化保留数字原文，导出不会改变接口或源文件。

## 检查结果

- **整数碰撞**　整份 JSON 中不同的整数变成同一个 JavaScript 数值。重复的同一整数不算碰撞。不同业务字段也可能数值相同，请结合字段含义判断。
- **整数舍入**　浮点数实际存储的整数已经改变。
- **超出安全范围**　当前值可以精确表示，但邻近值可能与它相同。
- **显示值与原文不符**　整数存储精确，转回简短的十进制表示后数字发生了改变。
- **数值溢出**　解析为正无穷或负无穷，JSON 序列化会写成 `null`。

例如，`730027840032501799` 实际被存成 `730027840032501760`，而 JavaScript 输出 `730027840032501800`。可参考 [MDN 安全整数范围](https://developer.mozilla.org/zh-CN/docs/Web/JavaScript/Reference/Global_Objects/Number/MAX_SAFE_INTEGER)。

工具检查负整数和数学上为整数的小数、科学计数法，跳过字符串及非整数。分析以 JavaScript 原生解析行为为准，自定义高精度解析器的结果可能不同。重复键会报错，避免字段路径不唯一。

## 在终端或 CI 中使用

使用 Node.js 22.2 或更高版本，不需要安装第三方依赖。在项目目录运行以下命令。

```sh
node bin/id-lens.cjs response.json
node bin/id-lens.cjs --json response.json
node bin/id-lens.cjs --strict response.json
node bin/id-lens.cjs --quote response.json > quoted.json
```

文件名留空或使用 `-` 可接收标准输入。重定向时请写到新文件。退出码 0 代表未检测到数值变化或转换成功。退出码 1 代表发现碰撞、舍入、显示变化或溢出，严格模式下任何超出安全范围的整数都会触发。退出码 2 代表格式、用法、限制或读写错误。

## 本地处理与限制

扩展不申请站点权限，不注入页面脚本，不上传或持久化响应。面板在内存中列出最近 100 条 HTTP(S) JSON、Fetch 或 XHR 请求，只有点选后才读取正文。列表隐藏 URL 中的账号信息、查询参数和片段。清空请求列表和清空当前输入是两个独立操作。报告会包含字段路径和原始数字，分享前请检查内容。

单份输入上限为 2,097,152 个 UTF-16 代码单元、250,000 个标记、128 层嵌套、每个数字 1,024 字符、10,000 个不安全整数。单条路径最多 8,192 个代码单元，所有命中路径合计不超过 4,194,304 个。超出限制时会明确报错。大文件自动使用纯文本编辑模式。

## 开发

运行 `npm test` 测试解析器、命令行和网络适配器。运行 `npm run build` 在 `dist/` 生成独立 HTML、扩展 ZIP 和源码 ZIP。调试扩展可以直接加载 `extension/`，修改后重新加载扩展并重新打开开发者工具。

[MIT 许可证](LICENSE)
