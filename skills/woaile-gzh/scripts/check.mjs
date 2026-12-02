#!/usr/bin/env node
// 「我AI了」成稿机械核对：只输出命中项、行号与计数，不输出正文。
// 判据来源：roles/writer.md、roles/reviewer.md、SKILL.md 阶段 3「机械核对」。
// 用法：
//   node check.mjs <成稿.md> [--facts 作者事实.md] [--json]
//   node check.mjs <成稿.md> --hash          # 只打印 sha256（阶段 5b 取审查指纹）
// 退出码：0 = 无严重项；1 = 有严重项；2 = 用法或文件错误。

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { parseArgs } from "node:util";

const CHAR_LIMIT = 10000;
const MAX_SENTENCES = 3;
const CHAPTER_MAX_CJK = 600;

// 绝对禁止清单，与 roles/writer.md「绝对禁止」及「论述/强调」保持一致。
const BANNED = [
  "本文将", "本文旨在", "希望本文对你有帮助", "综上所述", "总而言之",
  "让我们拭目以待", "双刃剑", "第一幕", "第二幕", "你有没有想过",
  "让我们一起", "值得注意的是", "不难发现", "众所周知", "说到底",
  "先说结论", "核心是", "一句话总结", "中心论点其实只有一句话",
  "本文想说的是",
];
// 正则型禁用（含可插入成分的套路句）
const BANNED_PATTERNS = [
  { re: /随着[^，。！？]{0,8}的发展/, label: "随着…的发展" },
  { re: /不仅[^，。！？]{0,16}而且/, label: "不仅…而且" },
  { re: /在[^，。！？]{0,10}的背景下/, label: "在…的背景下" },
  { re: /不是靠猜/, label: "不是靠猜" },
  { re: /不是[^，。！？]{0,16}，?而是/, label: "不是 X，而是 Y" },
];
// 第一人称经历句式：只列出命中的句子，真伪要对照 作者事实.md
const PERSONAL_VERBS = [
  "我试", "我做", "我测", "我通读", "我读", "我写", "我改",
  "我圈", "我划", "我盯", "我翻", "我用过", "我花了", "我反复",
  "我验证", "我记得", "我发现", "我一直在",
];
const HABIT_WORDS = ["每次", "从来", "一向", "一直以来", "反复验证"];

function fail(message, code = 2) {
  console.error(message);
  process.exit(code);
}

function cjkCount(text) {
  return (text.match(/[\u4e00-\u9fff]/g) ?? []).length;
}

// 去掉行内代码与粗体，避免把 `x` 和 **x** 误判成斜体
function stripCodeAndBold(line) {
  return line.replace(/`[^`]*`/g, "").replace(/\*\*[^*]*\*\*/g, "");
}

function isBlockLine(line) {
  return /^\s*([-*+]\s|\d+[.)]\s|>|\||```|#{1,6}\s|!\[)/.test(line);
}

function parseFacts(filePath) {
  if (!filePath) return { unclaimable: [] };
  let text;
  try {
    text = fs.readFileSync(filePath, "utf8");
  } catch {
    fail(`读取作者事实失败：${filePath}`);
  }
  const lines = text.split("\n");
  let inUnclaimable = false;
  const unclaimable = [];
  for (const raw of lines) {
    const line = raw.trim();
    if (/^#{1,6}\s/.test(line)) {
      inUnclaimable = /不可声称|不能声称|禁止声称/.test(line);
      continue;
    }
    if (!inUnclaimable) continue;
    const item = line.replace(/^[-*+]\s*/, "").trim();
    if (item) unclaimable.push(item);
  }
  return { unclaimable };
}

// 从「不可声称」条目里取能直接在成稿里搜到的短语。
// 作者事实里常写成「不要写『我通读了一百篇论文』」——优先取引号里的原话；
// 没有引号时退化为「去掉前缀与冒号后按标点切分」。
function unclaimablePhrases(items) {
  const phrases = new Set();
  const push = (text) => {
    const t = text.trim();
    if (t.length >= 3) phrases.add(t);
  };
  for (const item of items) {
    const quoted = item.match(/[「『“"]([^」』”"]{3,})[」』”"]/g);
    if (quoted) {
      for (const q of quoted) push(q.slice(1, -1));
      continue;
    }
    const body = item
      .replace(/^[^：:]{0,12}[：:]/, "")
      .replace(/^（[^）]*）/, "")
      .replace(/^(不要|不能|不得|禁止|避免|别|写|说|声称)/, "")
      .trim();
    for (const part of body.split(/[，。；、,;]/)) push(part);
  }
  return [...phrases];
}

function main() {
  const { values, positionals } = parseArgs({
    options: {
      facts: { type: "string" },
      hash: { type: "boolean", default: false },
      json: { type: "boolean", default: false },
    },
    allowPositionals: true,
    strict: true,
  });

  const file = positionals[0];
  if (!file) fail("用法: node check.mjs <成稿.md> [--facts 作者事实.md] [--hash] [--json]");

  let raw;
  try {
    raw = fs.readFileSync(file, "utf8");
  } catch {
    fail(`找不到成稿：${file}`);
  }
  raw = raw.replace(/^\uFEFF/, "");

  const sha256 = crypto.createHash("sha256").update(raw, "utf8").digest("hex");
  if (values.hash) {
    if (values.json) console.log(JSON.stringify({ sha256 }, null, 2));
    else console.log(`sha256: ${sha256}`);
    return;
  }

  const lines = raw.split("\n");
  let bodyStart = 0;
  if (lines[0]?.trim() === "---") {
    const end = lines.findIndex((l, i) => i > 0 && l.trim() === "---");
    if (end > 0) bodyStart = end + 1;
  }
  const frontmatter = lines.slice(0, bodyStart).join("\n");
  const hasTitle = /^\s*title\s*:/m.test(frontmatter) || /^#\s+\S/m.test(raw);

  const issues = [];
  const add = (level, line, message) => issues.push({ level, line, message });

  const totalChars = [...raw].length;
  const cjk = cjkCount(raw);

  if (totalChars > CHAR_LIMIT) {
    add("严重", 0, `成稿 ${totalChars} 字符，超过 ${CHAR_LIMIT} 上限`);
  }
  if (!hasTitle) add("严重", 0, "没有标题（H1 或 frontmatter title）");

  // 占位符：阶段 3 允许存在，属于阶段 4 待办，不算硬伤
  const placeholders = [];
  lines.forEach((line, i) => {
    for (const m of line.matchAll(/\[需配图：\s*([^\]｜|]+)/g)) {
      placeholders.push({ line: i + 1, name: m[1].trim() });
    }
  });

  // 图片可解析性
  lines.forEach((line, i) => {
    for (const m of line.matchAll(/!\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) {
      const target = m[1];
      if (/^https?:\/\//i.test(target)) continue;
      const resolved = path.resolve(path.dirname(path.resolve(file)), decodeURI(target));
      if (!fs.existsSync(resolved)) add("严重", i + 1, `图片不可解析：${target}`);
    }
  });

  let inFence = false;
  const chapters = [];
  let chapter = { title: "(前言)", line: bodyStart + 1, text: "" };

  for (let i = bodyStart; i < lines.length; i++) {
    const line = lines[i];
    const lineNo = i + 1;

    if (/^\s*```/.test(line)) {
      const info = line.replace(/^\s*```/, "").trim();
      if (!inFence && !info) add("一般", lineNo, "代码块没有语言标签");
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;

    if (/^\s*>\s*\[!(NOTE|TIP|WARNING|CAUTION|IMPORTANT)\]/i.test(line)) {
      add("严重", lineNo, "出现 Alert 语法，微信渲染不了");
    }

    if (/^\s*---\s*$/.test(line) && lineNo > bodyStart + 1) {
      add("一般", lineNo, "出现 `---` 分割线，规范禁止");
    }

    const h2 = line.match(/^##\s+(.+?)\s*$/);
    if (h2) {
      chapters.push(chapter);
      chapter = { title: h2[1], line: lineNo, text: "" };
    }
    chapter.text += `${line}\n`;

    for (const word of BANNED) {
      if (line.includes(word)) add("一般", lineNo, `禁用词「${word}」`);
    }
    for (const { re, label } of BANNED_PATTERNS) {
      if (re.test(line)) add("一般", lineNo, `套路句式「${label}」`);
    }

    // 斜体：整行斜体算金句；其余任何斜体都不允许
    const trimmed = line.trim();
    const pureItalic = /^\*[^*\n]+\*$/.test(trimmed) || /^_[^_\n]+_$/.test(trimmed);
    const cleared = stripCodeAndBold(line);
    if (!pureItalic) {
      const inlineItalic = cleared.match(/(?<!\*)\*[^*\n]+\*(?!\*)/g) ?? cleared.match(/(?<![_\w])_[^_\n]+_(?![_\w])/g);
      if (inlineItalic) add("一般", lineNo, `非金句斜体：${inlineItalic[0].slice(0, 12)}`);
    }

    if (!isBlockLine(line)) {
      const text = line.trim();
      if (text) {
        for (const verb of PERSONAL_VERBS) {
          if (text.includes(verb)) add("一般", lineNo, `第一人称经历「${verb}」，需对照作者事实`);
        }
        for (const word of HABIT_WORDS) {
          if (text.includes(word)) add("建议", lineNo, `频率词「${word}」，确认有作者事实依据`);
        }
        const sentences = (text.match(/[。！？!?]/g) ?? []).length;
        if (sentences > MAX_SENTENCES) {
          add("一般", lineNo, `一段 ${sentences} 句，规范上限 ${MAX_SENTENCES} 句`);
        }
        const bolds = (text.match(/\*\*[^*]+\*\*/g) ?? []).length;
        if (bolds > 1) add("建议", lineNo, `同一段 ${bolds} 处粗体，规范上限 1 处`);
      }
    }
  }
  chapters.push(chapter);

  const issueChapters = chapters
    .map((c) => ({ title: c.title, line: c.line, cjk: cjkCount(c.text) }))
    .filter((c) => c.cjk > 0);
  if (issueChapters.length === 0) add("严重", 0, "没有解析到任何正文");
  for (const c of issueChapters) {
    if (c.cjk > CHAPTER_MAX_CJK) {
      add("一般", c.line, `「${c.title}」正文 ${c.cjk} 字，超过手机端单章 ${CHAPTER_MAX_CJK} 字上限`);
    }
  }

  // 作者事实里的「不可声称」内容出现在成稿里 = 严重。
// 但作者事实常把禁句当例子写在引号里（如「不能虚构被读者当面指出"这是 AI 写的"」），
// 成稿里带引号复述这类句子属于讨论、不是声称，所以只认「没加引号的出现」。
function isQuotedAt(line, index, length) {
  const prev = line[index - 1] ?? "";
  const next = line[index + length] ?? "";
  return /[「『“"']/.test(prev) && /[」』”"']/.test(next);
}

const facts = parseFacts(values.facts);
  const phrases = unclaimablePhrases(facts.unclaimable);
  if (phrases.length) {
    lines.forEach((line, i) => {
      for (const p of phrases) {
        const at = line.indexOf(p);
        if (at < 0) continue;
        if (isQuotedAt(line, at, p.length)) continue;
        add("严重", i + 1, `命中作者事实中的不可声称内容「${p}」`);
      }
    });
  }

  // 金句上限：每章 ≤1
  const goldLines = [];
  lines.forEach((line, i) => {
    if (/^\s*\*[^*\n]+\*\s*$/.test(line) || /^\s*_[^_\n]+_\s*$/.test(line)) goldLines.push(i + 1);
  });
  if (goldLines.length > issueChapters.length) {
    add("建议", goldLines[0], `全篇 ${goldLines.length} 句金句，超过章节数 ${issueChapters.length}`);
  }

  const order = { 严重: 0, 一般: 1, 建议: 2 };
  issues.sort((a, b) => order[a.level] - order[b.level] || a.line - b.line);
  const counts = {
    严重: issues.filter((i) => i.level === "严重").length,
    一般: issues.filter((i) => i.level === "一般").length,
    建议: issues.filter((i) => i.level === "建议").length,
  };
  const results = {
    成稿: path.resolve(file),
    sha256,
    字符数: totalChars,
    汉字数: cjk,
    章节数: issueChapters.length,
    图片: (raw.match(/!\[[^\]]*\]\(/g) ?? []).length,
    占位符: placeholders,
    计数: counts,
    通过: counts.严重 === 0,
    问题: issues,
    逐章字数: issueChapters.map((c) => ({ 章: c.title, 行: c.line, 字: c.cjk })),
  };

  if (values.json) {
    console.log(JSON.stringify(results, null, 2));
  } else {
    console.log(`成稿：${results.成稿}`);
    console.log(`sha256：${sha256}`);
    console.log(`字符 ${totalChars}　汉字 ${cjk}　章节 ${issueChapters.length}　图片 ${results.图片}　占位符 ${placeholders.length}`);
    console.log(`严重 ${counts.严重} / 一般 ${counts.一般} / 建议 ${counts.建议}`);
    for (const issue of issues) {
      const at = issue.line ? `L${issue.line}` : "—";
      console.log(`- [${issue.level}] ${at} ${issue.message}`);
    }
    if (placeholders.length) {
      console.log("占位符（阶段 4 要出图）：");
      for (const p of placeholders) console.log(`- L${p.line} ${p.name}`);
    }
    console.log("逐章字数：");
    for (const c of results.逐章字数) console.log(`- L${c.行} ${c.章}：${c.字} 字`);
  }

  process.exit(counts.严重 > 0 ? 1 : 0);
}

main();