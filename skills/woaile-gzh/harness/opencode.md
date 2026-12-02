# OpenCode 适配

本文件只写「在这套工具上怎么做到」。流程规则一律在 `SKILL.md`，这里不新增任何流程规则。

## 加载方式

- skill 放在 `.opencode/skills/`（或用户级 skills 目录），命中触发关键词后主 Agent 加载。
- 角色加载：用 `task` 派生文件式 agent。`.opencode/agents/` 下建两个薄壳角色文件，**正文只写一句「先读 `<本 skill 绝对路径>/roles/writer.md`（或 `reviewer.md`）并按其执行」**，不复制规范内容。
  - 规范仍只在 `roles/` 维护；agent 文件是平台必需的入口，不含规则，改规范不必同步 agent 文件。
  - 若平台支持角色文件内直接引用外部路径，用引用；不支持时必须保留人工 diff 检查。
- 主 Agent 负责关口：三个关口（大纲确认、成稿终审、发布确认）都用 `question` 工具在主会话完成。

## 派生与续接

| 动作 | OpenCode 写法 |
|---|---|
| 派生执行者 | `task`，调用 `woaile-gzh-writer` / `woaile-gzh-reviewer`，返回 `task_id` |
| 等结果 | 必须等 task 返回，才能向用户展示大纲/成稿或进下一阶段 |
| 续接 | 用同一个 `task_id` 继续原任务，保留上下文 |
| 补采 | 续接同一个采集执行，不新建，否则浏览器 task space 与登录态丢失 |

角色能力约束（OpenCode 侧）：

- agent frontmatter 里用 `permission` 收紧权限：审查 agent 设 `edit: deny`、`write: deny`，只读才真正被硬约束
- 写作 agent 设 `task: deny`，使其不能再派生
- 采集 agent 允许加载 skill，以便使用浏览器工具

## 外部调研工作流

环境里存在独立调研 skill 时，阶段 2 优先调用它：任务输入带工作目录绝对路径、`调研报告.md` 路径、`素材/` 路径，以及「所有产物落工作目录」的约束。它的方法与模板自带；平台适配见该工作流自己的 `harness/opencode.md`。

## 取数

- **静态页面**：`webfetch`。不要把整页 HTML 留在主上下文。
- **搜索、登录态、动态渲染、翻页、截图**：交给能驱动真实浏览器的工具，串行执行；补采续接同一采集执行。
- 图片初审：能读图才读；读不了就退回可编程校验（`sips`、`file`、`stat`）。

## 开跑前体检

体检项见 `SKILL.md` 阶段 1，结果写进 `{工作目录}/环境体检.md`，后续执行者直接引用结论：

- **浏览器能力**：有没有可用的浏览器工具，用其自检手段确认真能驱动；没有就记「无浏览器能力」，交互式采集降级。
- **生图能力**：有没有可直接调用的生图工具；没有就记「无生图能力」，阶段 4 交用户手动辅助。顺带确认通道的中文渲染是否可靠（表格图、清单图、封面标题都靠中文），没把握就生成一张含 8 个中文词的测试图验证。
- **发布器参考项**（只记录，不阻塞）：node 可用、`scripts/publisher/node_modules` 存在；`WOAILE_GZH_APPID` / `WOAILE_GZH_SECRET` 只记有无，不 echo 值。

## 发布（按正文长度分流：短文纯 API ／ 长文含图骨架＋人工分段）

命令与 DSH 完全相同，见 `harness/dsh.md`「发布」节（发布器是纯 JS 脚本，与 Harness 无关）。node 优先用 DSH 自带绝对路径；OpenCode 若继承终端 PATH 且 node 可见，也可直接用 `node`。token 缓存已在系统临时目录，**不需要覆盖 `HOME`**。凭证配置（真实环境变量 / 用户级 `~/.config/woaile-gzh-publisher/env` 回退）与 40164 IP 白名单处理同 DSH；Agent 不得读取或 echo 凭证内容。

拿到 `media_id` 与 `mode` 后按通道收尾（api-full 提示用户后台核对；manual-segments 先 `open {工作目录}/分段/index.html` 把粘贴台在浏览器打开，再把 `分段清单.md` 与粘贴台路径交用户逐段复制粘贴），主 Agent 不操作浏览器粘贴正文。步骤见 `references/publishing.md`。

## 已知限制

| 限制 | 采取的降级 |
|---|---|
| 角色必须是文件式 agent | agent 文件写成只含「读 roles/*.md 并执行」的薄壳，规范只维护一份 |
| 内置 `explorer` 只读但不能加载 skill | 需要 skill 的角色一律用自定义 agent |
| 无 OpenCode 侧实测记录 | 首次运行前先用一个短主题走通阶段 3，确认 `task` 续接语义 |