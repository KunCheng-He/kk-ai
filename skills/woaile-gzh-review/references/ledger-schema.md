# 台账 schema 与爆款漏斗复盘模板

## 台账行（台账.jsonl，每篇一行；新行只由写作流发布环节追加）

```json
{
  "id": "2026-12-08-主题slug",
  "title": "实际发布标题",
  "title_model": "反常识/算账避坑/痛点暴击/独家实测/认知降维",
  "angle": "确定的爆款切入角度",
  "published_at": "实际发布时间（ISO8601，非计划时间）",
  "hypothesis": {
    "audience": "赌哪类受众",
    "open_motive": "赌什么点开动机（标题+封面）",
    "retention_hook": "赌什么完读钩子（前3屏+滑梯推进）",
    "share_reason": "赌什么转发/收藏理由（硬核价值+社交货币）",
    "expected": "预期数据表现（可证伪）"
  },
  "review_due": "published_at + 72h",
  "metrics": {
    "reads": null,
    "open_rate": null,
    "completion": null,
    "shares": null,
    "favorites": null,
    "likes": null,
    "new_follows": null,
    "traffic_source": null
  },
  "review": {
    "verdict": null,
    "bottleneck": null,
    "worked": null,
    "failed": null
  },
  "feedback": "反哺到了哪份规范/偏好库的哪一条",
  "updated_at": "本技能每次更新字段的时间"
}
```

- `metrics` 来源：用户提供的后台截图/文本（个人订阅号无数据 API）。缺失保持 null＋注明。
- `completion` 为完读率（后台口径注明）；`traffic_source` 记推荐/关注/搜索等占比。
- `review.verdict` 枚举：命中／部分／未中／数据不足。
- `review.bottleneck`（四层漏斗卡点枚举）：`选题错`／`标题封面错`／`前3屏或节奏错`／`价值或社交货币弱`／`AI味回潮`／`假设不可证伪`／`无明显卡点（爆款达标）`／`数据不足`。

## 归因纪律

- 对照的是 **`02-大纲.md` 里动笔前写的漏斗 hypothesis**，不是发布时的追认——防马后炮偏差。
- 执行变量从文章目录取：`03-草稿` 定稿字数与段落节奏、`04-配图` 图数、`06-发布` 实际时段、标题模型、前 3 屏写法。
- 跨篇模式样本 <3 篇只列观察不下结论。
- 单篇数据窗口：发布后 72h 为主（推荐流量长尾可至 7~14 天，复核时注明取数时间）。

## 复盘报告模板（复盘/YYYY-MM-DD-复盘报告.md）

```markdown
# 复盘报告 YYYY-MM-DD

## 本期范围
到期待录 N 篇／已录待审 M 篇／数据缺项说明

## 逐篇爆款漏斗归因
| id | 标题 | 阅读/打开/完读/分享/收藏 | verdict | 核心卡点 | 证据与复盘结论 |

## 跨篇爆款模式（样本数注明）
- 标题与打开率观察…（n=…）
- 开头/节奏与完读率观察…（n=…）
- 交付物与转发/收藏观察…（n=…）

## 已生效反哺（用户已确认）
- 偏好库（标题/开头/结构/黑名单）：…
- 规范修订：哪份哪条，依据哪几篇

## 待确认提案
- …（依据…，待用户裁决）

## 下期爆款动作建议
- 选题切口 / 标题模型 / 前 3 屏 / 长度与交付物建议（带依据）
```
