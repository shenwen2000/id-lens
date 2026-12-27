<p align="center">
  <a href="https://shenwen2000.github.io/id-lens/?mode=jsonl&amp;lang=zh#orders"><img src="docs/cover.svg" width="100%" alt="ID Lens · 两个订单 ID 经 JavaScript 解析后变成了同一个数"></a>
</p>

<p align="center">
  <strong>从接口到数据库，找出 ID 在哪一步变了。</strong><br>
  检查 JSON 和 JSON Lines 中的 ID 碰撞，对比 JavaScript、Python、Go、Java 和 Rust 的解析结果。
</p>

<p align="center">
  <a href="https://shenwen2000.github.io/id-lens/?mode=jsonl&amp;lang=zh#orders"><strong>试试逐行检查 ↗</strong></a> &nbsp; · &nbsp;
  <a href="https://shenwen2000.github.io/id-lens/?lang=zh#orders">单份检查</a> &nbsp; · &nbsp;
  <a href="https://shenwen2000.github.io/id-lens/?mode=diff&amp;lang=zh#orders">对比 JSON</a> &nbsp; · &nbsp;
  <a href="https://shenwen2000.github.io/id-lens/compare/?lang=zh#repeat">五种语言实测</a> &nbsp; · &nbsp;
  <a href="https://github.com/shenwen2000/id-lens/releases/download/v0.4.0/id-lens-extension-v0.4.0.zip">浏览器扩展</a> &nbsp; · &nbsp;
  <a href="https://github.com/shenwen2000/id-lens/releases/tag/v0.4.0">下载</a> &nbsp; · &nbsp;
  <a href="README.md">English</a>
</p>

## 为什么退款记到了另一笔订单上？

第 2 行创建订单 `9007199254740992`，第 8 行给订单 `9007199254740993` 退款。用 JavaScript 逐行解析，再用数值型 ID 作为 Map 的键，**这两条记录就指向了同一笔订单。**

[打开示例](https://shenwen2000.github.io/id-lens/?mode=jsonl&lang=zh#orders)，选中 `$.id`，点击任意一个数字就能跳回原文。第 4 行的游标会从报告中排除，预览副本时它也会保留原来的数值类型。所有分析都在浏览器本地完成。

[![ID Lens 定位第 2 行和第 8 行的两个订单 ID，展示它们如何变成同一个 JavaScript 数值](docs/lines.zh-CN.png)](https://shenwen2000.github.io/id-lens/?mode=jsonl&lang=zh#orders)

### 用命令行检查日志

只需 Node.js 22.2 或更高版本。克隆后可以直接运行，无需安装项目依赖。

```sh
git clone https://github.com/shenwen2000/id-lens.git
cd id-lens
node bin/id-lens.cjs --jsonl --scope '$.id' cases/lines/orders.jsonl
```

```text
CROSS-LINE COLLISION  →  9007199254740992
  2:7  $.id  9007199254740992 (unsafe)
  8:7  $.id  9007199254740993 (rounded)
```

这个例子会返回 **1**。接入 CI 时加上 `--json`，就能逐行读取发现的问题和最后的汇总。若遇到损坏的记录、超过限制或路径完全没有匹配，命令会返回 **2**。扫描中途失败时，已经输出的结果会保留，请同时检查退出码和最终汇总。

[字段路径、流式读取限制和 Node API](docs/lines.md) · [分开检查订单 ID 和用户 ID](https://shenwen2000.github.io/id-lens/?mode=jsonl&lang=zh#mixed) · [试试带引号的 ID](https://shenwen2000.github.io/id-lens/?mode=jsonl&lang=zh#strings)

## 同一个 ID，去重后会剩几个键？

下面三个 JSON 数字代表**同一个整数**。解析后，把每个值都当作键放进去。

```json
[9007199254740993, 9007199254740993.00, 9.007199254740993e15]
```

| JavaScript | Python | Go | Go · UseNumber | Java · Jackson | Rust · serde_json |
| :---: | :---: | :---: | :---: | :---: | :---: |
| **1** 个键 | **2** 个键 | **1** 个键 | **3** 个键 | **2** 个键 | **3** 个键 |

Go 和 Rust 都得到了三个键，原因却不同。Go 的 `UseNumber` 保留每种写法。这次实测中，Rust 把整数存为 `…993`，小数形式舍入到 `…994`，指数形式舍入到 `…992`。

[![六种配置解析同一个 ID，橙色标出存值或键数的变化](docs/parsers.zh-CN.png)](https://shenwen2000.github.io/id-lens/compare/?lang=zh#repeat)

[查看 8 组实测](https://shenwen2000.github.io/id-lens/compare/?lang=zh#orders) · [换成 42 试试](https://shenwen2000.github.io/id-lens/compare/?lang=zh#forms) · [查看版本与原始结果](compat/) · [下载离线对比页](https://github.com/shenwen2000/id-lens/releases/download/v0.4.0/ID-Lens-Parsers.html)

网页展示各解析器实际运行后保存的结果。勾选「显示打印形式有差异的值」，还能看到打印文本与真实存值的差别。

## 用自己的 JSON 实测

需要 Node.js 22.2 或更高版本，以及你选择的语言环境。电脑上已有 Go 的话，可以直接比较两个订单 ID，导出独立的 HTML 报告。

```sh
node bin/id-lens.cjs --compare js,go cases/orders.json --scope '$.orders[*].id' --html > report.html
```

在浏览器里打开 `report.html` 即可查看。这个例子中有两种配置把两个 ID 合并了，所以命令会返回 **1**。按需[配置本地解析器](compat/#setup)后，可以一次测五种语言，也可以只选几种。

```sh
node bin/id-lens.cjs --compare all cases/repeat.json
node bin/id-lens.cjs --compare java,rust cases/uint64.json --json
```

CLI 会把完整原文交给选中的本地解析器。输入上限为 2 MiB 的 UTF-8 JSON，默认检查所有整数和整数字符串，最多 256 个字段。用 `--scope '$.orders[*].id'` 选中数组中的订单 ID，或重复使用 `--path` 提供多个 JSON Pointer。两种选择方式只能用一种。报告包含选中的路径和数值，分享前请检查内容。[命令用法和退出码](compat/#compare-your-own-json)

## 为什么两个订单只剩一条？

接口明明返回了两个订单，把它们按 ID 放进 `Map`，却只剩下一个键。

```js
const orders = JSON.parse('[{"id":9007199254740992},{"id":9007199254740993}]')
const byId = new Map(orders.map(order => [order.id, order]))

console.log(orders.length)  // 2
console.log(byId.size)      // 1
```

解析时，第二个 ID 被舍入成了比原值小 1 的数。ID Lens 直接检查**原始 JSON 文本**，可以看到哪些值发生了碰撞，还能比较处理前后的字段。[浏览器检查器](https://shenwen2000.github.io/id-lens/?lang=zh#orders)在本机运行，打开就能用。

[![ID Lens 并排显示订单 ID 和分页游标在两次请求之间的变化](docs/diff.png)](https://shenwen2000.github.io/id-lens/?mode=diff&lang=zh#orders)

## 两份 JSON 之间，哪些数字变了？

[打开对比模式](https://shenwen2000.github.io/id-lens/?mode=diff&lang=zh#orders)。把接口返回的原文放在「变更前」，把下一次请求的正文放在「变更后」。只有第一份输入时，点「模拟 JS 输出」即可查看原生 JavaScript 解析后重新序列化的结果。点击某一侧的值，可以跳到对应的行和列。

| 点开示例 | 对比结果 |
| --- | --- |
| [订单 ID 重新序列化](https://shenwen2000.github.io/id-lens/?mode=diff&lang=zh#orders) | `$.orders[1].id` 从 `9007199254740993` 变成 `9007199254740992`，分页游标也变了。 |
| [接口字段迁移](https://shenwen2000.github.io/id-lens/?mode=diff&lang=zh#migration) | 数字转成字符串、数量变更、移除旧字段和新增字段分别列出。 |
| [数值溢出](https://shenwen2000.github.io/id-lens/?mode=diff&lang=zh#overflow) | 超大整数变成了 JSON 的 `null`。 |
| [字符串 ID](https://shenwen2000.github.io/id-lens/?mode=diff&lang=zh#strings) | 对象字段换了顺序，`2` 改写成 `2.0`，检测到 0 处整数变化。 |

任一侧是整数或整数字符串，工具就会比较该路径。数组按下标对齐。标注「与 JS 舍入一致」只能说明结果相符，单凭两份输入无法确定是哪段程序引起的。[查看对比规则和 Node API](docs/diff.md)。

<details>
<summary><strong>只有原始响应？检查碰撞并预览修复结果</strong></summary>

[检查原始订单 ID](https://shenwen2000.github.io/id-lens/?lang=zh#orders)。点击数值可以跳到原文，还能预览将不安全整数转成字符串的副本，或复制一份报告。分享前请先核对字段路径和原始数字。

[![单份检查模式定位到两个发生碰撞的订单 ID 和一个被舍入的分页游标](docs/preview.png)](https://shenwen2000.github.io/id-lens/?lang=zh#orders)

</details>

## 选择使用方式

### 在线或离线使用

[直接打开中文演示](https://shenwen2000.github.io/id-lens/?lang=zh)，或[下载单文件 HTML](https://github.com/shenwen2000/id-lens/releases/download/v0.4.0/ID-Lens.html) 后双击打开。粘贴解析前的响应正文，或将 UTF-8 的 `.json`、`.jsonl` 或 `.ndjson` 文件拖入编辑器。逐行检查会保留每一行的位置，较大的日志可以使用流式 CLI。已下载源码的用户也可以直接打开 `extension/panel.html`。

### 在 Chrome 开发者工具中检查真实请求

1. [下载扩展 ZIP](https://github.com/shenwen2000/id-lens/releases/download/v0.4.0/id-lens-extension-v0.4.0.zip) 并解压。已下载源码的用户可以直接使用 `extension/` 目录。
2. 打开 `chrome://extensions`，开启「开发者模式」，点击「加载已解压的扩展程序」，选中包含 `manifest.json` 的文件夹。[Chrome 官方指南](https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world#load-unpacked)
3. 打开自己的网页，按 F12，在开发者工具的标签栏或 `»` 菜单中找到 **ID Lens**。保持开发者工具开启，刷新网页或重新发起请求。
4. 在 ID Lens 中打开「网络请求」，按方法、域名或路径过滤，选择要检查的响应。较早的响应可能被浏览器清理，请重新请求。[网络 API 说明](https://developer.chrome.com/docs/extensions/reference/api/devtools/network)

切换到「对比两份 JSON」可以把已检查的响应作为变更前的输入。浏览器工具栏图标可打开独立编辑器。只有开发者工具面板能读取请求。

### 在终端或 CI 中使用

在项目根目录运行单份检查、加引号或双文件对比，只需要 Node.js。下面的命令会找到两处整数变化，预期退出码为 1。

```sh
node bin/id-lens.cjs --diff cases/orders.json cases/after/orders.json
```

```text
ID Lens diff  |  Compared: 5  Changes: 2
…
First change: $.orders[1].id  (ROUNDED)
  before 4:13  9007199254740993 (number)  →  after 9:13  9007199254740992 (number)
```

```sh
node bin/id-lens.cjs --diff cases/before/migration.json cases/after/migration.json --json
node bin/id-lens.cjs cases/orders.json
node bin/id-lens.cjs --json cases/uint64.json
node bin/id-lens.cjs --strict cases/strings.json
node bin/id-lens.cjs --quote --scope '$.orders[*].id' cases/orders.json > quoted.json
node bin/id-lens.cjs --diff cases/orders.json cases/after/orders.json --scope '$.orders[*].id'
```

在 `--diff` 任意一侧使用 `-` 可读取标准输入，最多用一次。单份检查可省略文件名。重定向输出时请写到新文件。JSON 报告用字符串存放原始数字和解析结果，避免再次丢失精度。

| 退出码 | 含义 |
| --- | --- |
| `0` | 没有检测到数值变化，或成功生成了转换后的副本。 |
| `1` | 双文件对比中有整数相关变化。`--compare` 检测到实际存值、键数变化或解析器无法返回结果。单份或逐行检查中检测到碰撞、舍入、显示变化或溢出，启用 `--strict` 后还包括精确但不安全的整数。 |
| `2` | 输入、路径匹配、使用方式、大小限制、读写或运行环境出错。 |

也可以直接调用 [Node API](docs/diff.md#node-api)，传入两段原始文本即可取得与 `--diff --json` 相同的对象。仓库内附 [TypeScript 类型声明](extension/analyzer.d.ts)。

## 数字究竟在哪一步变了？

JavaScript 的 `Number` 使用双精度浮点数。超出[安全整数范围](https://developer.mozilla.org/zh-CN/docs/Web/JavaScript/Reference/Global_Objects/Number/MAX_SAFE_INTEGER)之后，多个整数可能映射到同一个数。这个数转换成最短的十进制文本时，末尾的数字还可能再变一次。

| 阶段 | 示例中的分页游标 |
| --- | --- |
| API 响应原文 | `730027840032501799` |
| JavaScript 实际存储的整数 | `730027840032501760` |
| JavaScript 输出的文本 | `730027840032501800` |

**对于标识符，建议后端直接返回字符串。** 数值一旦舍入，再转成字符串也无法还原原始数字。生成副本时，选定范围内的所有不安全整数都会转成字符串。可先用字段路径排除金额、数量等字段。使用前请核对接口的类型要求。

<details>
<summary><strong>单份检查的规则与限制</strong></summary>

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

分析在浏览器、Node.js 或指定的本地解析器中运行。使用 `--compare` 时，即使指定了 `--path` 或 `--scope`，每种解析器都会读取完整原文。GitHub Pages 提供静态网页，工具不收集使用数据。扩展不申请站点权限，不注入页面脚本，不上传或持久化响应。面板在内存中列出最近 100 条 HTTP(S) JSON、Fetch 或 XHR 请求，只有点选后才读取正文。列表隐藏 URL 中的账号信息、查询参数和片段。清空请求列表和清空当前输入是两个独立操作。报告会包含字段路径和原始数字，分享前请检查内容。

</details>

## 一起补全下一个案例

最有帮助的贡献是一段能复现问题的最小 JSON。可以从[负数 ID 碰撞](ROADMAP.md#small-first-contributions)入手，也可以[提议新示例](https://github.com/shenwen2000/id-lens/issues/new?template=case.md)或[报告问题](https://github.com/shenwen2000/id-lens/issues/new?template=bug_report.md)。请使用虚构数据，避免在公开 Issue 中贴出真实响应。

```sh
npm run build
npm test
node scripts/build.cjs --check
```

构建会在 `dist/` 生成离线检查器、离线解析器对比页、扩展 ZIP 和源码 ZIP。欢迎查看[贡献指南](CONTRIBUTING.md)和[项目路线图](ROADMAP.md)，欢迎贡献可复现的跨行碰撞样例或不同解码选项的实测结果。

[更新日志](CHANGELOG.md) · [版本下载](https://github.com/shenwen2000/id-lens/releases) · [MIT 许可证](LICENSE)
