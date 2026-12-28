# DeepSeek Harness（DSH）适配 · 复盘

本文件只写「在这套工具上怎么做到」。流程规则一律在 SKILL.md。

## 执行形态

- **主会话内联执行**：需要调用浏览器采集数据，并在必要时请用户扫码登录。

## 浏览器采集微信公众号后台（browser-skill）

1. 先加载 `browser-skill`，使用独立 `--scope gzh-review` 打开后台：
   ```bash
   bsk open "https://mp.weixin.qq.com/" --scope gzh-review
   ```
2. 检查是否已登录：
   - 若已进入后台首页：记录顶部总用户数；在首页 **近期发表**（或 **全部发表记录**）记下目标文章的实际发表日与时间（如“星期三 09:00”）。单篇详情页只显示日期，实际时间由这里补齐。随后点击左侧 **数据分析** → `bsk sync` → 点击 **内容分析** → `bsk sync`。
   - **超过近期窗口时的只读回退**：若首页/发表记录列表只显示日期（如“12月21日”）而不显示时分，不要猜时刻。打开 **全部发表记录**，在页面嵌入数据（HTML 中的 `publish_info`）里找到目标文章对应记录，读 `sent_info.time`（Unix 秒）并按 Asia/Shanghai 换算为 `YYYY-MM-DD HH:mm:ss`；同一记录再取 `sent_status.total/succ/fail` 和 `appmsg_info[]` 的 `claim_source`、`copyright_type`、`disable_recommend`、`appmsg_modified`，用于核验送达、AIGC/原创/推荐开关与发表后是否修改。此为只读操作。
   - **公网文章页不可访问时**：若公开文章页触发环境验证/验证码，不绕过、不把公开页抓取失败当作复盘阻断；改以后台发表记录的标题、摘要、`appmsg_modified` 与上述开关核验版本，并在报告写明「线上全文未逐字核验」。
   - 若停留在扫码登录页：用 `ask_user_question` 提示用户在浏览器完成扫码，用户确认后再 `bsk sync`。
3. 在「内容分析」表格中找到目标文章，点击其 **详情** 链接。
   - **关键细节**：点击「详情」会在同会话内打开一个**新标签页**（URL 含 `action=detailpage`）。
   - 运行 `bsk tab list --session <session_id>` 找到新标签页的 `TAB` id，再运行 `bsk sync --session <session_id> --tab-id <tab_id>` 读取完整单篇数据。
4. 若需查看留言原话，可回到主标签页点击「互动管理 → 留言」。
5. **收尾必做**：数据提取完毕后立即关闭会话，释放浏览器资源：
   ```bash
   bsk close --session <session_id>
   ```

## 文件写入

- 复盘报告写入 `$article_dir/07-复盘/YYYY-MM-DD-复盘报告.md`（若 `07-复盘/` 不存在则先创建）。
- 复盘阶段**不编辑** `../woaile-gzh-write/` 下的任何文件；待用户审核报告并明确指定实施编号（如“执行 S1、S2”）后，再到 `~/Code/kk-ai` 源仓定向修改并用 `edit` 落地、在 kk-ai 单独提交（`type(scope): 中文摘要`），不在项目仓库直接改 `.dsh/skills/` 符号链接或建副本。
- 多份报告标注「同文合并」的条目只落地一次；落地后在所有相关复盘报告 §3 同步回写状态（`已实施`）与实施记录（提交 hash、改动文件与落点），撤回留档的条目一律不执行。

## 已知限制

| 限制 | 降级 |
|---|---|
| 后台未登录或会话过期 | 提示用户在浏览器扫码登录，完成后继续 `bsk sync` |
| 浏览器不可用 | 降级用 `ask_user_question` 请用户提供后台截图（`read_image` 解析）或文本 |
| 发表超过 30 天或不足 1 天 | 单篇详情页仅保留 30 天内数据且次日中午 12 点更新；如实注明 |
