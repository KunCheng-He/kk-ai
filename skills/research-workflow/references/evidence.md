# 证据规范

## 一条证据

每条证据都是提炼后的记录，不含 DOM、原始 HTML、快照或抓取日志：

```yaml
- evidence_id: zhihu-01          # 前缀-两位序号，全流程唯一
  claim: 可直接写入报告的事实或观点
  source_title: 具体页面或帖子标题
  source_url: https://...        # 社区/评测用具体内容页；官方首页须实际承载该事实
  platform: 来源平台
  published_at: 2026-11-20       # 无发布时间写 not stated
  retrieved_at: 2026-11-25       # 实际抓取日期
  evidence_type: official | community | repository | review
  engagement: null               # 点赞/评论/Stars，无则 null
  confidence: high | medium | low
```

可选字段：`quote`（原文关键句，≤120 字）、`cross_ref`（与哪条证据互相印证或冲突）、`key_claim`（是否为会改变建议的关键论断）、`verification`（`unverified | supported | partial | unsupported | unreachable`）与 `locator`（章节、表格或 release 位置）。

`key_claim: true` 至少覆盖价格、版本、兼容性、迁移、删除/清理、默认配置、功能缺口、重要性能数字和否定结论。standard/deep 交付前，关键论断必须有 `quote`，且 `verification: supported`；其余状态必须修订、补证或降级，不能作为已核验事实交付。quick 不强制建立证据文件，但也须在简短日志中记录同等核验。

写法约定：

- `source_url` 是标准字段名。旧文件里的 `url:` 仍可用，门禁会通过但给一条警告，迁移时统一为 `source_url`。
- `confidence` 只写三档之一。需要解释理由时写进 `claim` 或 `quote`，不要在字段值里追加括号说明（门禁容忍但会警告）。
- `evidence_type` 建议用上面四个值，允许更细的后缀（如 `official_pricing`、`official_blog`、`review_article`）。门禁按 `community` / `review` 前缀判定首页规则，并拒绝非仓库来源的搜索页。

规则：

- 不确定的字段写 `not stated` 或 `null`，**不得猜测**。
- 社区、评测和用户反馈必须链接到具体内容页；普通搜索页不能替代事实正文。仓库 Issue/API 等元数据检索可按仓库事实使用，但须说明检索口径。官方产品首页只有在所证事实直接呈现于该页时可使用，并写 `retrieved_at`；不得用首页代替实际存在的专门文档页。
- 编号在整个调研内唯一；**补采顺延**，不复用、不重排已有编号。
- 竞品对比另需记录：对比维度、该维度上的取数口径（谁测的、什么环境）。

## 证据文件头（机读）

每份证据文件的第一段必须是 YAML front-matter，供 `scripts/check-evidence.mjs` 判定：

```markdown
---
schema: 2
run: 20261125_example-topic
status: collecting            # collecting | complete
frozen_at: null               # status 为 complete 时必填，格式 YYYY-MM-DD HH:MM
counts:
  zhihu: 6
  v2ex: 4
  off: 3
sources: 13
failures:
  - 某内容平台：登录墙，首轮未登录搜索为空，已请用户登录后补采
  - 豆瓣：不适用（非书籍/影视/音乐产品）
---
```

- `counts` 的数字必须等于正文实际 claim 记录条数，门禁脚本会逐前缀核对。
- `schema: 2` 是新版证据格式；`sources` 是独立 `source_url` 数量，用于防止把同一页面拆成多条 claim 后误报来源覆盖。schema 2 至少一条已核验 `key_claim: true`。
- 新文件默认必须有 `schema: 2`。省略 `schema` 的旧文件只有显式传 `--legacy` 才可兼容：缺 `sources` 或没有关键论断只给警告；未传时缺少 schema 即报错。
- `--legacy` 只豁免旧格式文件；混合批次中的 schema 2 文件仍执行关键论断合并校验。
- schema 2 的“至少一条关键论断”按整个调研的全部证据文件合并计算，纯背景或旁证文件可以没有关键论断；是否覆盖全部高风险论断仍需语义核查，不能由计数推断。
- `failures` 必须存在；没有失败就写空列表 `[]`，不能省略。
- 旧格式（`> status: complete` 引用块）不再接受，脚本会提示改写。

## 最终冻结协议

1. 采集和草稿迭代过程中 `status: collecting`，每次补采更新 `counts`、`sources` 与 `failures`。允许先写工作草稿，再定向补证。
2. 正式交付前才写 `status: complete` 和 `frozen_at`，并运行 `scripts/check-evidence.mjs`；退出码 0 才算最终冻结。
3. `collecting` 不得通过门禁或被称为已冻结。
4. 冻结后确需补证 → 改回 `collecting`，同步更新报告、样本量和数据局限，再重新冻结。
5. quick 若不使用证据文件，不强制执行本协议；standard/deep 的正式报告必须与最终冻结版本一致。

## 多份证据文件

允许拆分（例如交互式采集、静态官方、竞品各一份），但每份都要有头，且：

- `run` 字段相同；
- 编号前缀不重叠；
- 协调者需人工核对多文件的 `run` 相同、前缀不重叠，并跨文件规范化 URL 去重；脚本逐文件检查 `counts` / `sources`，不自动完成跨文件合并。

协调者汇总时以"合并后的总数"为准，并在报告附录里按平台分组。

## 冲突证据

两条证据互相矛盾时（版本号、价格、口径、体验差异）：

- **都保留**，不要择一丢弃；
- 在 `claim` 里写清分歧点，`confidence` 降级一档；
- 报告里并列呈现，标注「口径冲突」并说明来源差异（时间、地区、版本）；
- 若冲突影响核心结论，写进「数据局限」。

## 失败记录

每条失败写清四件事：来源、失败类型（登录墙／验证码／反爬／无结果／超时／页面不存在）、尝试过的入口、是否已降级。

- **空结果不等于没有内容**：未登录状态下搜索为空是账号态问题，不是平台无讨论。
- 站外检索（搜索引擎 `site:` 查询）只能作为降级路径，证据里标注 `confidence: low/medium` 与「非站内搜索」。
- 降级后必须回写三处：证据文件的 `failures`、报告里的样本量、「数据局限」中的首轮结论是否被推翻。

## 禁止

- 不返回浏览器快照、accessibility tree、DOM、原始 HTML、控制台或网络日志。
- 不把普通搜索页、只含关键词的链接当来源；不把社区首页当具体反馈。仓库元数据检索/API 的例外只能支持仓库状态与检索统计，不能冒充产品体验正文。
- 不为凑数把同一内容页拆成多条证据。
- 不在证据里记录账号昵称、头像等身份信息；互动数只记数字。
