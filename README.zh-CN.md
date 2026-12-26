<p align="center">
  <a href="https://shenwen2000.github.io/id-lens/?lang=zh#orders"><img src="docs/cover.svg" width="100%" alt="ID Lens · 两个订单 ID 经 JavaScript 解析后变成了同一个数"></a>
</p>

<p align="center">
  <strong>在 JSON 解析丢失精度前，定位会发生碰撞的 64 位 ID。</strong>
</p>

<p align="center">
  <a href="https://shenwen2000.github.io/id-lens/?lang=zh#orders"><strong>在线体验 ↗</strong></a> &nbsp; · &nbsp;
  <a href="https://shenwen2000.github.io/id-lens/compare/?lang=zh#repeat">JS 与 Python 对比</a> &nbsp; · &nbsp;
  <a href="https://github.com/shenwen2000/id-lens/releases/download/v0.1.0/id-lens-extension-v0.1.0.zip">下载 Chrome 扩展</a> &nbsp; · &nbsp;
  <a href="https://github.com/shenwen2000/id-lens/releases/download/v0.1.0/ID-Lens.html">单文件离线版</a> &nbsp; · &nbsp;
  <a href="ROADMAP.md">路线图</a> &nbsp; · &nbsp;
  <a href="README.md">English</a>
</p>

## 为什么两个订单只剩一条？

接口明明返回了两个订单，把它们按 ID 放进 `Map`，却只剩下一个键。

```js
const orders = JSON.parse('[{"id":9007199254740992},{"id":9007199254740993}]')
const byId = new Map(orders.map(order => [order.id, order]))

console.log(orders.length)  // 2
console.log(byId.size)      // 1
```

两个 ID 的最后一位不同，但 `JSON.parse` 把它们读成了同一个数。ID Lens 直接检查 **原始 JSON 文本**，指出哪些字段发生了碰撞。点击结果中的数字可以跳转到原文，还能预览把不安全整数转成字符串的副本，或复制一份报告给同事。

[![ID Lens 定位到两个发生碰撞的订单 ID 和一个被舍入的分页游标](docs/preview.png)](https://shenwen2000.github.io/id-lens/?lang=zh#orders)

## 同一份 JSON，会得到几个键？

两个 ID 在 JavaScript 里可能合成一个键。反过来，**同一个 ID 在 Python 里也可能变成两个键**。把 `9007199254740993` 写成 `9007199254740993.00`，Python 默认解析器就会将它读成发生了舍入的浮点数。

[并排查看两种语言的实际存储值 →](https://shenwen2000.github.io/id-lens/compare/?lang=zh#repeat) · [复现测试结果](compat/)

对比页展示 7 组示例的实测记录。检查器使用 JavaScript 在本机分析你自己的 JSON。

| 示例 | 观察结果 |
| --- | --- |
| [订单 ID](https://shenwen2000.github.io/id-lens/?lang=zh#orders) | 尾数 2 和 3 最终变成同一个键。 |
| [纳秒时间戳](https://shenwen2000.github.io/id-lens/?lang=zh#timestamp) | 两个事件相差一纳秒，解析后却无法区分。 |
| [64 位无符号 ID](https://shenwen2000.github.io/id-lens/?lang=zh#uint64) | uint64 范围内最大的两个整数都向上舍入到同一个值。 |
| [相同 ID 重复出现](https://shenwen2000.github.io/id-lens/?lang=zh#repeat) | 同一个整数有三种写法，会发生舍入，却不构成碰撞。 |
| [字符串 ID](https://shenwen2000.github.io/id-lens/?lang=zh#strings) | 用字符串传输 ID，每一位都能保留。 |

[示例库](cases/)还包括[科学计数法](https://shenwen2000.github.io/id-lens/?lang=zh#scientific)和[精确但不安全的整数](https://shenwen2000.github.io/id-lens/?lang=zh#boundary)。网页版、扩展和回归测试共用同一组原始数据。

## 选择使用方式

### 在线或离线使用

[直接打开中文演示](https://shenwen2000.github.io/id-lens/?lang=zh)，或[下载单文件 HTML](https://github.com/shenwen2000/id-lens/releases/download/v0.1.0/ID-Lens.html) 后双击打开。粘贴解析前的响应正文，或将 UTF-8 JSON 文件拖入编辑器。已下载源码的用户也可以直接打开 `extension/panel.html`。

### 在 Chrome 开发者工具中检查真实请求

1. [下载扩展 ZIP](https://github.com/shenwen2000/id-lens/releases/download/v0.1.0/id-lens-extension-v0.1.0.zip) 并解压。已下载源码的用户可以直接使用 `extension/` 目录。
2. 打开 `chrome://extensions`，开启「开发者模式」，点击「加载已解压的扩展程序」，选中包含 `manifest.json` 的文件夹。[Chrome 官方指南](https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world#load-unpacked)
3. 打开自己的网页，按 F12，在开发者工具的标签栏或 `»` 菜单中找到 **ID Lens**。保持开发者工具开启，刷新网页或重新发起请求。
4. 在 ID Lens 中打开「网络请求」，按方法、域名或路径过滤，选择要检查的响应。较早的响应可能被浏览器清理，请重新请求。[网络 API 说明](https://developer.chrome.com/docs/extensions/reference/api/devtools/network)

浏览器工具栏图标可打开独立编辑器。只有开发者工具面板能读取请求。

### 在终端或 CI 中使用

需要 Node.js 22.2 或更高版本。克隆仓库后可以直接运行，无需安装依赖。第一组命令会找到订单 ID 碰撞，预期退出码为 1。

```sh
git clone https://github.com/shenwen2000/id-lens.git
cd id-lens
node bin/id-lens.cjs cases/orders.json
```

```sh
node bin/id-lens.cjs --json cases/uint64.json
node bin/id-lens.cjs --strict cases/strings.json
node bin/id-lens.cjs --quote cases/orders.json > quoted.json
```

文件名留空或使用 `-` 可接收标准输入。重定向输出时请写到新文件。JSON 报告用字符串存放原始数字和解析结果，避免再次丢失精度。

| 退出码 | 含义 |
| --- | --- |
| `0` | 没有检测到数值变化，或成功生成了转换后的副本。 |
| `1` | 检测到碰撞、舍入、显示变化或溢出。启用 `--strict` 后，任何超出安全范围的整数都会触发。 |
| `2` | 输入格式、使用方式、大小限制或文件读写出错。 |

## 数字究竟在哪一步变了？

JavaScript 的 `Number` 使用双精度浮点数。超出[安全整数范围](https://developer.mozilla.org/zh-CN/docs/Web/JavaScript/Reference/Global_Objects/Number/MAX_SAFE_INTEGER)之后，多个整数可能映射到同一个数。这个数转换成最短的十进制文本时，末尾的数字还可能再变一次。

| 阶段 | 示例中的分页游标 |
| --- | --- |
| API 响应原文 | `730027840032501799` |
| JavaScript 实际存储的整数 | `730027840032501760` |
| JavaScript 输出的文本 | `730027840032501800` |

**对于标识符，建议后端直接返回字符串。** 数值一旦舍入，再转成字符串也无法还原原始数字。工具生成的副本会把所有不安全整数转成字符串，包括金额、数量等字段。使用前请核对接口的类型要求。

<details>
<summary><strong>检查规则与限制</strong></summary>

- **整数碰撞**　整份 JSON 中不同的整数变成同一个 JavaScript 数值。重复的同一整数不算碰撞。不同业务字段也可能数值相同，请结合字段含义判断。
- **整数舍入**　浮点数实际存储的整数已经改变。
- **超出安全范围**　当前值可以精确表示，但邻近值可能与它相同。
- **显示值与原文不符**　整数存储精确，转回简短的十进制表示后数字发生了改变。
- **数值溢出**　解析为正无穷或负无穷，JSON 序列化会写成 `null`。

[分析器](extension/analyzer.js)检查负整数和数学上为整数的小数、科学计数法，跳过字符串及非整数。分析以 JavaScript 原生解析行为为准，自定义高精度解析器的结果可能不同。重复键会报错，避免字段路径不唯一。列号按 UTF-16 代码单元计算。

单份输入上限为 2,097,152 个 UTF-16 代码单元、250,000 个标记、128 层嵌套、每个数字 1,024 字符、10,000 个不安全整数。单条路径最多 8,192 个代码单元，所有命中路径合计不超过 4,194,304 个。超出限制时会明确报错。大文件自动使用纯文本编辑模式。

</details>

<details>
<summary><strong>隐私与权限</strong></summary>

分析过程完全在浏览器或 Node.js 本地运行。GitHub Pages 提供静态网页，工具不收集使用数据。扩展不申请站点权限，不注入页面脚本，不上传或持久化响应。面板在内存中列出最近 100 条 HTTP(S) JSON、Fetch 或 XHR 请求，只有点选后才读取正文。列表隐藏 URL 中的账号信息、查询参数和片段。清空请求列表和清空当前输入是两个独立操作。报告会包含字段路径和原始数字，分享前请检查内容。

</details>

## 一起补全下一个案例

最有帮助的贡献是一段能复现问题的最小 JSON。可以从[负数 ID 碰撞](ROADMAP.md#small-first-contributions)入手，也可以[提议新示例](https://github.com/shenwen2000/id-lens/issues/new?template=case.md)或[报告问题](https://github.com/shenwen2000/id-lens/issues/new?template=bug_report.md)。请使用虚构数据，避免在公开 Issue 中贴出真实响应。

```sh
npm run build
npm test
node scripts/build.cjs --check
```

构建会在 `dist/` 生成离线 HTML、扩展 ZIP 和源码 ZIP。欢迎查看[贡献指南](CONTRIBUTING.md)和[项目路线图](ROADMAP.md)，下一步计划包括按字段路径检查、对比处理前后的 JSON，以及接入更多解析器。

[版本下载](https://github.com/shenwen2000/id-lens/releases) · [MIT 许可证](LICENSE)
