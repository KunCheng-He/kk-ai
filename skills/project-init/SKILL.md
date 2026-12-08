---
name: project-init
description: |
  多 harness 项目初始化工具。当用户需要创建新项目、初始化项目、设置项目结构、接入新的 AI 编码工具时使用。按 kk-ai 仓库约定初始化：skills/ 下的通用 skill 与 <harness>/ 下的工具专属资源，通过符号链接按需进入项目。触发关键词："初始化项目"、"创建项目"、"新建项目"、"项目初始化"、"设置项目"、"init project"。即使用户未明确提及，但上下文暗示需要开始一个新项目或给项目接入新 harness 时，也应主动使用。本技能只做初始化：根据用户描述推断项目名称与该链的 skill，创建项目目录、链接资源、写指令文件与 .gitignore；汇报完成即停止，不实现项目代码。
version: 4.3.0
---

# 项目初始化（多 harness）

给一个项目接上该用的 skill 与 agent：从 kk-ai 仓库挑选资源，用**符号链接**放进目标 harness 的项目级目录，并写清库存清单与 `.gitignore`。

本技能只做**项目级**初始化；全局（用户级）链接按需手工维护，本技能**不会改动**它们。但推荐资源时必须**先看全局装了什么**：某个 skill 已经全局可用时，在推荐里说明即可，**不再链进项目**（见下面 §2 与 §4）。

**范围边界：初始化完成即停止。** 本技能的交付物是一个初始化好的项目（目录 + 符号链接 + 指令文件 + `.gitignore` + git 仓库），**不是项目实现**。用户描述「项目要做什么」只是用来**推断项目名称**和**挑选 skill** 的输入，不是开发需求；完成 §8 汇报后就结束，**不要**接着写业务代码、搭脚手架或安装依赖——后续开发由用户另行发起。

## 仓库结构

kk-ai 仓库只有两层含义，判断的方法很简单：**把它单独拷给别的项目还能用吗？**

| 目录 | 含义 | 谁能用 |
|---|---|---|
| `skills/<name>/` | 通用 skill（纯指令 + 可选脚本/模板） | 任何 harness |
| `<harness>/` | 该工具专属资源，依赖该工具工作 | 只有那个工具 |

`<harness>/` 里放该工具专属的资源（agent、command、专属 skill），**其中的文件增删不需要登记**，脚本直接扫目录。各工具的**项目级目录约定**（skill 放哪、agent 放哪、指令文件叫什么）和**全局目录约定**（`h_global_skills_dir`，用于判断"是否已全局配置"）记在 `scripts/init.sh` 的注册表里，当前支持 `opencode`、`pi` 和 `dsh`。

```
kk-ai/
├── skills/                      # 通用：任何 harness 都可链接
│   ├── research-workflow/
│   ├── mermaid/
│   └── project-init/            # 本 skill
├── opencode/                    # OpenCode 专属
│   ├── agents/                  # → .opencode/agents/
│   ├── cmds/                    # → .opencode/commands/（手动按需）
│   └── skills/                  # → .opencode/skills/（如 loop-by-herdr）
└── pi/                          # Pi 专属
    └── extends/                 # pi-k-subagent / pi-agent-switcher 扩展
```

两层结构、注册表位置、新增 harness 的步骤见 [references/repository.md](references/repository.md)。

## 使用思路

**通用 skill 是"货"，harness 目录是"货架"，符号链接是"取货"。** 初始化做的事就是决定取哪些货、摆到哪个货架：

- 全局要用的 skill → 链接到各 harness 的用户级目录（手工维护）
- 本项目的 skill → 链接到 `<项目>/.opencode/skills/`、`<项目>/.dsh/skills/` 等
- **已经全局可用的 skill → 只说明，不进项目**：全局配置对所有项目生效，再链一份是重复，且会让"这个项目里有哪些 skill"变得难读
- 只对某个工具成立的资源 → 只链到那个工具的目录

链接**用绝对路径**，指向仓库源目录。这样仓库更新一处，所有项目同步生效；换机器时重新初始化即可（所以链接目录不进 git）。

## 工作流程

### 1. 确认目标 harness

先看会话环境自动判断，再让用户确认：

| 线索 | harness |
|---|---|
| `$DSH_SESSION_ID` / `$DSH_HOME` 存在 | `dsh` |
| `$CLAUDECODE` / `$CLAUDE_CODE_ENTRYPOINT` 存在 | `claude-code` |
| `$OPENCODE` 非空且不为 `0` | `opencode` |
| `$GEMINI_CLI` / `$GEMINI_SESSION_ID` 存在 | `gemini-cli` |
| `$PI_SESSION_ID` / `$PI_HOME` 存在 | `pi` |

都不明确时**直接问用户，不要猜**。用户可能要多个（「DSH 和 OpenCode 都要」），也可能只要一个。

### 2. 巡检现状，再决定链什么

**不要凭记忆列资源。** 三件事都要实际读，因为这些内容都会变：

```bash
./scripts/init.sh index              # 仓库里现在有哪些 skill、每个 harness 有哪些专属资源
./scripts/init.sh globals            # 本机全局（用户级）已装了哪些 skill —— 只读，不改动
./scripts/init.sh discover {项目路径}  # 项目里现在接了哪些东西（只读，不改文件）
```

`index` 看仓库现状，`globals` 看本机全局现状，`discover` 看项目现状。三者都跑过，才知道是**新建**还是**增量补**，不会把已经不存在的 skill 写进计划，也能提前知道哪些 skill 不用再链。

`globals` 的全局目录按 harness 取自 `scripts/init.sh` 的 `h_global_skills_dir`（DSH：`$DSH_HOME/skills` 与 `$DSH_AGENTS_HOME/skills`；OpenCode：`$XDG_CONFIG_HOME/opencode/skills`）。它只**读**，链接的增删仍由用户自己维护。

### 3. 收集需求

- **项目要做什么** — 只用来推断项目名称、判断该挂哪些 skill，**不作为开发需求去实现**
- **项目名称/路径** — 用户给了就用用户的；没给就根据描述拟一个简短的 kebab-case 名称与存放路径，放进 §5 的计划里一并确认，不必单独追问
- **项目类型**（node / python / go / rust / java / universal）— 只影响 `.gitignore` 模板，可从描述推断，同样在计划里确认

### 4. 推荐资源

按项目需求匹配 `index` 的实际输出，再拿 `globals` 的输出去重。下表的「来源」一列就是要用的参数写法：

| 项目情况 | 资源 | 来源 |
|---|---|---|
| 内容创作 / 知识管理（Obsidian、kk-brain） | `kk-obsidian` | 通用 `skills/` |
| 需要调研、竞品分析、选型对比 | `research-workflow` | 通用 `skills/` |
| 需要图表（流程图、时序图、架构图） | `mermaid` | 通用 `skills/` |
| 需要配图、海报提示词 | `image-prompt` | 通用 `skills/` |
| 「我AI了」公众号写作与复盘 | `woaile-gzh-write`、`woaile-gzh-review` | 通用 `skills/` |
| 想把某段流程固化成技能 | `skillify` | 通用 `skills/` |
| 需要设计 agent 工作流 | `workflow-designer` | 通用 `skills/` |
| 需要切换 DSH 会话角色 | `诸葛亮`、`universal-translator` | `opencode/agents/` |
| 需要在 herdr 里跑「执行→审查→优化」循环 | `opencode/loop-by-herdr` | `opencode/skills/` |

**推荐列表里必须标出全局状态**，每个 skill 分三种情况：

| 全局状态 | 推荐里怎么写 | 是否进项目 |
|---|---|---|
| 全局已装且指向仓库同一源 | `mermaid —— 已全局配置（~/.dsh/skills），无需再链` | ❌ 不链 |
| 全局装了但来源不是本仓库 | `mermaid —— 已全局装（指向 ~/other/mermaid，来源与仓库不同），无需再链` | ❌ 不链，但提示来源不同 |
| 全局没有（或全局链接是断的） | `mermaid —— Mermaid 图表` | ✅ 链进项目 |

**按 harness 分别判断，不要一刀切。** 用户同时要 DSH 和 OpenCode 时，某个 skill 可能只在 DSH 全局装了——那就只链到 OpenCode，DSH 侧不链。`plan`/`init` 会自动这样处理，推荐时也照这个口径说。

**agent 的跨 harness 问题**：`opencode/agents/*.md` 是 markdown + frontmatter，OpenCode 与 Claude Code 原生支持；Pi 的 `k-subagents`/`k-priagent` 也读同格式，脚本会按目标目录改写扩展名。但 **DSH 没有文件式 agent**——只有 DSH 时，二选一并在计划里写明：

1. 把该 agent 的职责改写进一个 skill（推荐）
2. 只把职责写进 `AGENTS.md`,由主 agent 参照执行

### 5. 展示计划并确认

先用 `plan` 预览（不落盘），把结果整理成勾选清单交给用户：

```bash
./scripts/init.sh plan {项目路径} \
  --harness opencode,pi \
  --skill research-workflow,mermaid \
  --agent 诸葛亮 \
  --type python
```

`plan` 的输出本来就会区分「全局已配置，不再链入」与「仍需链入」，照它的结果改写成清单即可：

```
## 项目初始化计划

### 项目
- [x] 名称/路径：{项目名} → {存放路径}（根据描述拟定，可改）
- [x] 类型：python（只影响 .gitignore）

### 目标 harness
- [x] opencode —— .opencode/skills + .opencode/agents + AGENTS.md
- [x] pi —— .pi/k-subagents + .pi/k-priagent + AGENTS.md（skill 目录未核实，不链 skill）

### Skills
已全局配置，不链入项目：
- [x] mermaid —— 已全局配置（~/.dsh/skills/mermaid），无需再链
- [x] research-workflow —— 已全局配置（~/.dsh/skills/research-workflow），OpenCode 侧仍会链入

需要链入项目（源：kk-ai/skills/）：
- [ ] kk-obsidian —— Obsidian 学习与记笔记工作流

### Agents（源：kk-ai/opencode/agents/）
- [x] 诸葛亮.md —— 思维军师
```

用当前 harness 的提问能力（DSH：`ask_user_question`；OpenCode：`question`）确认，允许调整勾选项。**若用户明确要求把已全局配置的 skill 也链进项目**，脚本没有强制开关——按本文最初的原则说明「全局已生效、再链一份是重复」，用户仍坚持时手工 `ln -s` 那个链接，并在汇报里注明这是手工覆盖。

### 6. 执行初始化

确认后把 `plan` 换成 `init`，参数不变：

```bash
./scripts/init.sh init {项目路径} \
  --harness opencode,pi \
  --skill research-workflow,mermaid \
  --agent 诸葛亮 \
  --type python
```

| 开关 | 作用 |
|---|---|
| `--harness <列表>` | 目标 harness，逗号分隔；缺省自动探测 |
| `--skill <列表>` | 通用 skill 名；带前缀 `opencode/loop-by-herdr` 表示 harness 专属 skill |
| `--agent <列表>` | agent 名，可带前缀 `opencode/诸葛亮`，`.md` 可省略 |
| `--command <列表>` | 只写进清单，不建链接（OpenCode 的 command 按需手动链） |
| `--type <类型>` | `.gitignore` 模板，见 [references/gitignore.md](references/gitignore.md) |
| `--repo-root <路径>` | kk-ai 仓库根（默认由脚本位置推断，也可用 `$KK_AI_ROOT`） |
| `--force` | 已存在的**链接**重建为目标路径；真实文件/目录永不覆盖 |
| `--no-git` / `--no-commit` | 跳过 git init / 初始提交 |

脚本行为要点：

- **先预检**：任一 skill/agent 不存在就直接失败，不留半成品目录
- **幂等**：已就绪的链接跳过；指令文件的受管区块原地刷新，不重复追加
- **不覆盖**：目标位置是真实文件/目录时只告警，`--force` 也不动它
- **全局已装的 skill 跳过**：逐 harness 检查用户级目录，已可用的只打印「全局已配置，不再链入项目」，不建链接、也不建空的 skill 目录；全局链接若已断，则不算可用、照常链入项目并告警
- **按核实状态链接**：注册表里 `h_skills_verified` 为 `false` 的 harness（当前是 Pi）不会收到 skill 链接，并在输出里告警

### 7. 校验

```bash
./scripts/init.sh globals                # 确认哪些是全局已配置
./scripts/init.sh discover {项目路径}    # 链接是否都指向 kk-ai，有没有断链；不应出现已全局配置的 skill
cat {项目路径}/AGENTS.md                 # 只有一份受管区块，且区分「已链入」与「已全局配置」
cat {项目路径}/.gitignore                # 只忽略链接目录
```

### 8. 汇报

```
✅ 项目初始化完成：{项目路径}

🧩 harness：opencode（.opencode/skills + agents）、pi（.pi/k-subagents + k-priagent）
📦 链入项目：kk-obsidian                     （源 kk-ai/skills/）
🌐 全局已配置（未链入）：mermaid, research-workflow   （已在 ~/.dsh/skills 生效）
📦 Agents：诸葛亮.md                           （源 kk-ai/opencode/agents/）
📄 指令文件：AGENTS.md（已写入受管区块，含全局已配置清单）
⚙️  依赖：mermaid 需要 mmdc（npx @mermaid-js/mermaid-cli）

🛑 初始化到此完成，不继续实现项目代码；后续开发由你另行发起（cd {项目路径}）
```

汇报里要写清四件事：**东西从仓库哪个位置来**、**落到了项目哪个目录**、**哪些 skill 因为已全局配置而没有进项目**（并说明它们同样可用）、**这些 skill 有什么外部依赖**（`mmdc`、Node ≥18、Python 包等，按 `index` 里的说明确认后再说）。

**汇报发出后本技能即结束**：不要顺势开始写代码、建脚手架或装依赖，等用户的下一条指令。

## 注意事项

1. **仓库是唯一数据源**：资源清单一律来自 `index`，不要凭记忆或旧文档列资源
2. **全局查一遍再推荐**：推荐或链接 skill 前先 `globals`；已全局可用的只说明、不进项目，免得同一个 skill 出现两份、项目清单失真
3. **项目现状先巡检**：已有项目一律先 `discover`，避免重复链接或覆盖别人手动放的文件
4. **通用与专属分开**：`skills/` 里的可以给任何 harness；`<harness>/` 里的只给那个 harness,混着链会让别的工具拿到无法工作的文件
5. **只用绝对路径符号链接**：相对链接随目录移动失效；链接目录必须进 `.gitignore`
6. **不删用户内容**：真实文件/目录永不覆盖，`--force` 只作用于链接
7. **DSH 项目必须是 git 仓库**：DSH 用「最近含 `.git` 的祖先目录」判定项目根，再在其中找 `.dsh/skills`
8. **只读全局，不改全局**：`globals`/`plan`/`init` 只识别全局配置，从不创建或删除用户级链接；全局链接坏了告警即可，修复由用户决定
9. **初始化即止**：交付的是初始化好的项目，不是项目实现；§8 汇报后停止，后续开发等用户另行发起

## 参考

- 仓库结构与字段约定 → [references/repository.md](references/repository.md)
- 各 harness 适配矩阵与核实状态 → [references/harnesses.md](references/harnesses.md)
- DSH 专项 → [references/dsh-init.md](references/dsh-init.md)
- OpenCode 专项 → [references/opencode-init.md](references/opencode-init.md)
- Pi 专项 → [references/pi-init.md](references/pi-init.md)
- `.gitignore` 规则 → [references/gitignore.md](references/gitignore.md)