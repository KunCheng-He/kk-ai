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
- 复盘阶段**不编辑** `../woaile-gzh-write/` 下的任何文件；待用户审核报告并明确指定实施编号（如“执行 S1、S2”）后，再用 `edit` 定向落地。

## 已知限制

| 限制 | 降级 |
|---|---|
| 后台未登录或会话过期 | 提示用户在浏览器扫码登录，完成后继续 `bsk sync` |
| 浏览器不可用 | 降级用 `ask_user_question` 请用户提供后台截图（`read_image` 解析）或文本 |
| 发表超过 30 天或不足 1 天 | 单篇详情页仅保留 30 天内数据且次日中午 12 点更新；如实注明 |
