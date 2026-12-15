# DeepSeek Harness（DSH）适配

本文件只写「在这套工具上怎么做到」。流程规则一律在 SKILL.md，这里不新增流程规则。

## 加载与派生

- skill 由项目 `.dsh/skills/`、`.agents/skills/` 或用户级技能目录（`~/.dsh/skills/`、`~/.agents/skills/`）发现；触发词命中后主 Agent 加载本 skill。
- 大纲/成稿/只读审查用 `subagent` 派生独立上下文。prompt 里给**账号级规范文件的绝对路径**（位于本 skill 目录 `account/` 下的风格画像/负面清单/可读性规范/终审清单模板），要求先读再执行。**不复述规范正文进 prompt**——规范只在 `account/` 维护，改规范走复盘技能＋用户确认。
- 子代理不能向用户提问、不能再派生、无只读权限硬约束 → 三个关口与一切裁决用 `ask_user_question` 在主会话完成；只读靠 prompt 声明＋事后核对文件指纹。
- 续接用 `send_message(agent, …)`；补采/补图一律续接原执行者，不新建（新建丢浏览器会话与登录态）。
- 等子代理完成通知才进下一阶段，不轮询。

## 取数与浏览器

按能力分派，不按工具名分派；手里有什么用什么，不为文档提过的名字去安装。

| 能力 | 做法 |
|---|---|
| 静态页面 | 静态抓取；整页 HTML 不留主上下文 |
| 搜索/登录态/动态渲染/截图 | 真实浏览器工具（先发现当前可用的那一个，如 `browser-skill`），复用已登录配置；**用完及时 close 会话** |
| 自动截图（阶段5） | 打开→等待渲染→截图，记录来源 URL＋时间戳入 manifest；登录态/隐私页不碰 |
| 图片初审 | 能读图才读；读不了退回可编程校验（sips/file/stat） |

CLI 工具每个子代理都是新 shell：配环境步骤前置，不依赖上一个执行者 export 的东西。同一轮采集只用一个浏览器会话。

## 开跑前体检

建目录后立刻做，结果写 `环境体检.md`，后续子代理引用结论：

1. 浏览器能力：发现→自检→判读（FAIL/N/A 不等于不可用，判不准做一次最小只读动作验证）。
2. 生图能力：有无直接可调用的生图工具；没有 → 阶段4b/5 的非事实图交用户手动辅助。
3. **图表与表格渲染能力**：数据表/代码块/公式/架构图转图所需（浏览器无头截图 HTML/CSS 可用；`mermaid` / `mmdc` 可用性）。公式渲染不可用 → 停下交用户，不得用生图模型画公式。
4. 发布器：node 可用（优先通过 `load_workspace_dependencies` 获取当前会话的 Node 路径）＋`scripts/publisher/node_modules` 存在（缺失时按「发布」节装一次）。
5. 凭证：`WOAILE_GZH_APPID`/`WOAILE_GZH_SECRET` 只记有无，不 echo 值。

体检不设关口；不通过按判读降级并记录。

## 机械核对与指纹

优先调用 `load_workspace_dependencies` 获取当前会话的 `NODE` 绝对路径（未提供时再回退到系统 `node`）：

```bash
"$NODE" "{skill绝对路径}/scripts/check.mjs" "{稿绝对路径}" [--facts "{作者事实}"]
"$NODE" "{skill绝对路径}/scripts/check.mjs" "{稿绝对路径}" --hash
```

输出只有命中项/行号/计数，不含正文。改稿派回执行者，主 Agent 不动手。

## 发布

发布器在本 skill `scripts/publisher/`（自包含副本；依赖缺失时按下面注释装一次）。**优先使用 `load_workspace_dependencies` 返回的 Node 绝对路径**，不依赖硬编码目录或 PATH；每次 bash 是新 shell，NODE/PUB 同一条命令内重新解析：

```bash
# NODE 取自 load_workspace_dependencies（或回退 $(command -v node)）
PUB="{skill绝对路径}/scripts/publisher"
test -d "$PUB/node_modules" && echo "deps ok"   # 缺失时: cd "$PUB" && npm_config_cache="${TMPDIR:-/tmp}/npm-cache" npm install --no-audit --no-fund

"$NODE" "$PUB/main.mjs" config check
"$NODE" "$PUB/main.mjs" prepare "{article.md绝对路径}" --cover "{封面绝对路径}" --dry-run
"$NODE" "$PUB/main.mjs" prepare "{article.md绝对路径}" --cover "{封面绝对路径}"
"$NODE" "$PUB/main.mjs" prepare "{article.md绝对路径}" --cover "{封面绝对路径}" --update "{media_id}"
"$NODE" "$PUB/main.mjs" prepare "{article.md绝对路径}" --cover "{封面绝对路径}" --format text
```

token 缓存已指系统临时目录，不需覆盖 HOME。

**凭证**：脚本按序读真实环境变量 → `~/.config/woaile-gzh-publisher/env`。缺失时按脚本返回指引提示用户配置。**Agent 不得读取/写入/echo 凭证内容**，config check 只报脱敏有无。

**40164（IP 白名单）**：家庭宽带常见，非故障。展示报错中的公网 IP，请用户到后台「基本配置→IP白名单」添加；确认后重预检、再确认、再重发，不自动重试。

**收尾**（主 Agent 不操作浏览器粘贴正文）：
- api-full：汇报 media_id，用户后台草稿箱核对样式/图片/字数后发布。
- manual-segments：`open "{文章目录}/分段/index.html"` 打开粘贴台（只打开），把 分段清单.md 与路径交用户逐段粘贴；不要双击 .html（可能关联到编辑器）。

通道判据、粘贴步骤、待实测假设与降级见 references/publishing.md。

## 已知限制

| 限制 | 降级 |
|---|---|
| 子代理不能提问 | 阻塞项写进返回，主 Agent 统一 ask_user_question |
| 子代理不能再派生 | 任务一次给全；补采取续接 |
| 无只读硬约束 | prompt 声明＋指纹核对 |
| 桌面版不继承终端环境变量 | 凭证放用户级 env 文件；不 echo |
