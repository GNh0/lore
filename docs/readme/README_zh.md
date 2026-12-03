<div align="center">

[English](../../README.md) · **简体中文** · [日本語](README_ja.md) · [한국어](README_ko.md)

本译文基于英文版 README。

# LORE: Living Operational Records & Evidence

### 由编码代理根据源码编写的维护文档，每一行都有依据

**让你的代理为一个界面、一个 API 或整个模块编写文档。LORE 让它每次都写出同一类文档，为每条陈述保留证据，并把所有内容链接成一个可浏览的 Wiki。**

[![MCP](https://img.shields.io/badge/MCP-stdio-blue?style=flat-square)](https://modelcontextprotocol.io)
[![Node.js](https://img.shields.io/badge/node-%E2%89%A522.13-339933?style=flat-square&logo=node.js&logoColor=white)](https://nodejs.org)
[![License: MIT](https://img.shields.io/badge/license-MIT-yellow?style=flat-square)](../../LICENSE)

[快速开始](#quick-start) · [LORE 的工作方式](#how-lore-works) · [可以编写哪些文档](#what-you-can-document) · [Wiki](#the-wiki) · [常见问题](#faq) · [文档](#documentation)

<code>npm install --global github:GNh0/lore</code>

</div>

> [!IMPORTANT]
> 唯一的官方来源是 [github.com/GNh0/lore](https://github.com/GNh0/lore)。LORE 处于 0.x 阶段，格式和工具仍可能变化。它尚未发布到 npm registry，请按上面的方式从 GitHub 安装。文档正文、模板和 CLI 消息目前为韩语；代理读取的技能为英语。

旧系统的文档通常缺失、过时，或者每个人写法不同。编码代理能读源码，但如果不加约束，它每次描述同一类界面的方式都不一样，还会把猜测写成事实。

LORE 是一个本地 MCP 服务器和 CLI，代理通过它来工作。配置档（profile）告诉代理一份文档必须包含哪些内容；检查清单和台账（ledger）让代理记录每条陈述的出处，并标出哪些只是推断、哪些无法确认。LORE 在保存前检查每份草稿，保留变更历史，并导出一个互相链接的 Markdown Wiki，内容包括项目、模块、组件、数据表和外部连接。

安装设置会把 LORE 注册到你的代理。之后只需用平常的话提出请求，例如“为订单录入界面写文档”，代理就会按照内置的 LORE 技能执行。

<a id="quick-start"></a>
## 快速开始

### 设置代理

需要 Node.js 22.13 或更高版本，以及 Git：从 GitHub 安装时会克隆仓库并进行构建。

```sh
npm install --global github:GNh0/lore
lore --version
```

| 代理 | 设置 |
| --- | --- |
| Claude Code | `lore setup` 预览它要添加的 MCP 服务器和技能；`lore setup --yes` 执行添加。`lore uninstall` 预览移除内容。 |
| Codex、Antigravity 和其他 MCP 客户端 | 添加一个运行 `lore mcp` 的 stdio MCP 服务器，并把本仓库中的技能文件夹 `.agents/skills/lore` 提供给代理。 |

如果 Windows PowerShell 阻止 `npm`，请使用 `npm.cmd`。插件市场安装（`.claude-plugin`、`.codex-plugin`）要等 LORE 发布到 npm 后才能使用。

### 注册项目

在项目文件夹中运行；如果不想在项目里放任何文件，可以使用文件夹映射：

```sh
lore init order-catalog --here --profile generic
# or, keeping the project folder untouched:
mkdir -p ~/lore-markers/order-catalog
lore init order-catalog --folder ~/lore-markers/order-catalog --profile generic
lore map /path/to/order-catalog order-catalog
```

### 向代理提出请求

- “用 LORE 写项目概述。”
- “为订单录入界面及其保存例程写文档。”
- “为销售模块的所有界面写文档。”（全范围运行；如果你没有给出范围，代理会询问）
- “我改了订单例程里的折扣规则，把它记录到 LORE。”

### 使用终端

```sh
lore list --project order-catalog            # docs, status and open questions
lore stale /path/to/order-catalog --project order-catalog   # docs whose source changed
lore export --project order-catalog --wiki ./wiki            # linked wiki
```

### 更新 LORE

再次运行安装命令即可。`~/.lore` 中保存的文档和设置会保留。

<a id="how-lore-works"></a>
## LORE 的工作方式

```mermaid
flowchart LR
  A[Agent reads source] --> B[docs_checklist: questions, template, terms]
  B --> C[Draft + ledger: evidence per claim]
  C --> D{docs_check}
  D -- errors --> C
  D -- ok --> E[docs_save: version, history]
  E --> F[Review loop: re-read source, fix, max 2 rounds]
  F --> G[lore export: linked wiki]
```

- **先定类型。** 代理先判断一个单元从什么开始（页面、HTTP 路由、作业、CLI 命令、窗口、库调用、数据库例程），由此决定文档类型、单元和阅读顺序。各语言的说明涵盖 C#、PowerBuilder、Python、JavaScript/TypeScript、Java、Go、Rust、SQL 和声明文件。
- **每次提取相同的事实。** 一份 14 项的处理约定列出了每个单元要提取的内容：输入、条件、计算、值列表、读取、写入、事务、输出、错误、外部调用、设置和缺口。
- **要么有证据，要么加标记。** 只有读过声明及其使用处，陈述才算已确认。其他情况在末尾加上 `(추정)`（推断）、`(확인 필요)`（需确认）或 `(실행 확인 필요)`（需运行确认），并在台账中写明要检查什么。
- **名称由 LORE 决定。** 键、模块（取自最近的包清单）和连接名称由代码确定，因此不同的代理会生成相同的文档标识。
- **检查能发现偷工减料。** `docs_check` 阻止结构错误，并对风格问题发出警告，包括在多份文档间复制的句子，以及直接写成代码的错误行。

<a id="what-you-can-document"></a>
## 可以编写哪些文档

| 文档 | 内容 |
| --- | --- |
| 项目概述 | 目的、配置、共享组件、设置的读取方式、模块、第三方库、构建和部署、代码值规则 |
| 组件 | 一个界面、页面、路由、作业、命令或窗口：输入、行为、结果、限制和错误，并按标签页和步骤提供视图 |
| 例程 | 被两个或更多已编写文档的组件调用、或以文本传入其主体的存储过程、处理程序或共享函数 |
| 连接 | 程序访问的数据库、API、进程或文件位置，以及相关操作和使用方 |
| 数据库页面 | 文档用到的数据表，包括来自你提供的架构的所有列、键和索引，各界面中的列含义以及代码值 |
| 历史 | 每一次实际变更，并链接到它涉及的文档 |

配置档按技术栈调整模板：`generic`（任何语言）、`web-app`（页面、组件、store、API 客户端、服务器路由和 action）和 `winforms-erp`（业务界面和存储过程）。对于 PowerBuilder，LORE 附带一个读取器，无需 PowerBuilder 运行时即可直接从 `.pbl` 库中取出源码，并提取每个 DataWindow 的列、数据库列、键、更新表和 SQL。

<a id="the-wiki"></a>
## Wiki

`lore export --wiki <folder>` 输出纯 Markdown，GitHub、VS Code 以及 Obsidian 等笔记应用都能读取。

- 文件夹结构跟随源码：项目 → 模块 → 文档，以及项目 → 数据库 → 数据表。使用 `lore project set <id> --tree source` 时，包含多个单元的库或文件会增加自己的一层：项目 → 模块 → 库 → 文档。每个页面开头都有一行指向其上级的路径。
- 文档、连接和数据表页面带有属性（`type`、`key`、`module`、`aliases`、`tags`），方便笔记应用按程序名搜索；项目、模块和库页面带有标签，便于按类型给图谱着色。
- 在图谱视图中，只有树结构（父与子）和直接关系（文档与它使用的数据表、例程和窗口）会画成边。其他链接点击后仍可用，但不出现在图谱中。
- 文档用到、但导入的架构中没有的数据表会连同原因一起列出：未查询、查询失败（附记录的原因）或不在目录中。
- Wiki 文件夹只包含页面和图片。LORE 自己的记录保存在它的数据文件夹（`~/.lore`）中。

<a id="faq"></a>
## 常见问题

**LORE 会改动我的项目或数据库吗？** 不会。LORE 从不连接数据库，也从不写入你的源码。架构、代码主数据和汇总数据只会以元数据的形式到达 LORE，这些元数据由你的代理通过只读工具导出。

**凭据怎么处理？** 文档、台账和截图中只写设置名称。LORE 会拒绝文本和元数据中可识别的密钥和连接字符串，以及连接文档中的地址。它不检查图片。

**怎么知道文档是不是最新的？** 每份文档都记录了编写时所依据文件的哈希。`lore stale` 列出源码已变化的文档，全范围运行会更新它们。

**支持哪些代理？** 任何能运行 stdio 服务器并读取技能文件夹的 MCP 客户端。LORE 已在 Claude Code、Codex 和 Antigravity 上测试。

**我的数据在哪里？** 在你本机 `LORE_HOME`（默认 `~/.lore`）下的 SQLite 中。

<a id="documentation"></a>
## 文档

- [设计](../design.md)（韩语）：数据模型、配置档、检查、Wiki 布局
- [工具设计](../tool-design.md)：MCP 工具约定
- [测试](../testing.md)和[路线图](../roadmap.md)
- [配置档](../../profiles/)和[使用测试数据的演练](../../examples/README.md)
- 代理遵循的[技能](../../.agents/skills/lore/SKILL.md)

<a id="contributing"></a>
## 参与贡献

欢迎提交 issue 和 pull request，也欢迎在 MIT 许可证下 fork。这是一个个人项目，不承诺提供支持：报告可能得不到回复、修复或合并。提交 bug 时，请写明 LORE 版本、所用命令或工具调用，以及你预期的结果。

<a id="license"></a>
## 许可证

[MIT](../../LICENSE)。另见[第三方声明](../../THIRD_PARTY_NOTICES.md)和[变更日志](../../CHANGELOG.md)。
