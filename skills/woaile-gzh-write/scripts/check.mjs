#!/usr/bin/env node
// woaile-gzh-write 机械核对器 v3.2（零 AI 味 + 反剧场雕琢腔 + 移动端完读率引擎）
// 升级要点：
// 1. 新增“电报体碎句连发”严查（单段≥5个≤10字短句 或 全文≥3段疑似电报体 → HARD）；
// 2. 新增“伪老手/剧场雕琢腔”高危模式提示（如“卡的从来不是”“真正…从来不是”等）；
// 3. 统一加粗上限为 ≤3 处，「不是A，而是B」≥2 处即 HARD，彻底消除与负面清单的冲突；
// 4. 保留移动端呼吸感检查（>140字WARN、>180字HARD、连续长段、开头预告、结尾复述）。
// 5. 新增 emoji 适量提示（0 处 / 过量 / 单段堆砌 → WARN；来自 2026-12-16 kk 口径）。
// 6. 新增：03-草稿/ 或 05-终稿/ 的稿子所在文章根目录的上一级若残留 dsh-image-gen/ → WARN（收尾清理提醒）。
// 输出只有命中项/行号/计数，不含正文。退出码：有硬伤=1，否则=0。
// 用法: node check.mjs <稿.md> [--facts <作者事实.md>] [--embedded] [--hash]
import { readFileSync, existsSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { createHash } from 'node:crypto';

const args = process.argv.slice(2);
const file = args.find(a => !a.startsWith('--'));
const factsIdx = args.indexOf('--facts');
const factsPath = factsIdx >= 0 ? args[factsIdx + 1] : null;
const embedded = args.includes('--embedded');
const hashOnly = args.includes('--hash');
if (!file) { console.error('usage: check.mjs <稿.md> [--facts f] [--embedded] [--hash]'); process.exit(2); }
const abs = resolve(file);
const text = readFileSync(abs, 'utf8');
if (hashOnly) {
  console.log('sha256: ' + createHash('sha256').update(text).digest('hex'));
  process.exit(0);
}
const lines = text.split('\n');
const hard = [], warn = [], info = [];
const H = (ln, msg) => hard.push(`L${ln} ${msg}`);
const W = (ln, msg) => warn.push(`L${ln} ${msg}`);
const I = (ln, msg) => info.push(`L${ln} ${msg}`);

// ---- 1. AI 味词级禁令（HARD）与高危词（WARN）----
const bannedHard = [
  '赋能', '闭环', '抓手', '颗粒度', '总而言之', '综上所述', '值得注意的是',
  '不难发现', '在这个快速发展的时代', '不可否认', '毋庸置疑', '换言之',
  '由此可见', '归根结底', '令人瞩目', '划时代', '颠覆性'
];
const aiWarnWords = [
  '本质上来说', '显而易见', '全面解析', '深度剖析', '一文读懂',
  '家人们谁懂啊', '绝绝子', '宝子们', '冲就完事'
];

let notButCount = 0;
let notOnlyButAlsoCount = 0;

lines.forEach((l, i) => {
  for (const w of bannedHard) if (l.includes(w)) H(i + 1, `AI味禁词「${w}」→ 直接删除或换大白话`);
  for (const w of aiWarnWords) if (l.includes(w)) W(i + 1, `AI味/油腻词「${w}」→ 建议替换或删掉`);
  if (/随着.{0,16}的不断发展|随着.{0,16}的飞速发展/.test(l)) H(i + 1, 'AI味禁句式「随着…的发展」→ 直接进具体处境');
  if (/(?:从来)?不是[^，。]{1,24}，而是/.test(l)) {
    notButCount++;
    W(i + 1, `「不是A，而是B」第${notButCount}处 → 做删除测试，全文最多保留1处`);
  }
  if (/不仅[^，。]{1,24}，而且|不仅[^，。]{1,24}，更/.test(l)) {
    notOnlyButAlsoCount++;
    W(i + 1, `「不仅…而且/更…」第${notOnlyButAlsoCount}处 → 打碎工整感，直接说重点`);
  }
  if (/真正(?:决定|卡住|重要|值钱|可怕)的(?:从来)?不是/.test(l)) {
    W(i + 1, '疑似「伪老手金句雕琢腔」→ 改成平实大白话直接说结论');
  }
});
if (notButCount >= 2) H(0, `「不是A，而是B」出现 ${notButCount} 次（≥2次显AI腔，必须削减至≤1次）`);
if (notOnlyButAlsoCount >= 3) H(0, `「不仅…而且/更…」出现 ${notOnlyButAlsoCount} 次（≥3次为典型AI腔，必须改写）`);

// ---- 2. 结构解析：段落 / 节 / 小标题 ----
const blocks = [];
let cur = null, inCode = false, section = 0;
const sectionOfLine = [];
const headings = [];
lines.forEach((l, i) => {
  if (/^```/.test(l)) { inCode = !inCode; if (cur) { blocks.push(cur); cur = null; } sectionOfLine[i] = section; return; }
  if (inCode) { sectionOfLine[i] = section; return; }
  if (/^#{1,6}\s/.test(l)) {
    section++;
    headings.push({ line: i + 1, text: l.replace(/^#{1,6}\s+/, '').trim() });
    if (cur) { blocks.push(cur); cur = null; }
    sectionOfLine[i] = section;
    return;
  }
  sectionOfLine[i] = section;
  const isParagraph = l.trim() !== '' && !/^(\s*[-*+]\s|\s*\d+\.\s|!\[|\||>|\[需配图：|\s*https?:\/\/\S+\s*$)/.test(l);
  if (isParagraph) {
    if (!cur) cur = { startLine: i + 1, text: '', kind: 'p' };
    cur.text += l.trim();
  } else if (cur) { blocks.push(cur); cur = null; }
});
if (cur) blocks.push(cur);
const paras = blocks.filter(b => b.kind === 'p');
const sentCount = t => (t.match(/[。！？；…]/g) || []).length;

// ---- 3. 移动端完读率节奏 & 电报体检查 ----
let longStreak = 0;
let shortParas = 0;
let telegraphParas = 0;
paras.forEach(p => {
  const n = p.text.replace(/\s/g, '').length;
  const s = sentCount(p.text);
  // 检测电报体碎句连发（单段内 ≥4 个 ≤15字的极短句）
  const shortSents = p.text.split(/[。！？；]/).filter(x => x.trim().length > 0 && x.trim().length <= 15);
  if (shortSents.length >= 5) {
    telegraphParas++;
    H(p.startLine, `严重电报体碎句连发（单段含 ${shortSents.length} 个≤15字短句）→ 合并为自然连贯的口语长短句`);
  } else if (shortSents.length >= 4) {
    telegraphParas++;
    W(p.startLine, `疑似电报体碎句连发（单段含 ${shortSents.length} 个≤15字短句）→ 合并为自然连贯的口语长短句`);
  }
  if (n <= 100 && s <= 3) shortParas++;
  if (n > 180) {
    H(p.startLine, `段落 ${n} 字 > 180（移动端严重视觉墙，必拆段）`);
    longStreak++;
  } else if (n > 140) {
    W(p.startLine, `段落 ${n} 字 > 140（移动端偏长，建议拆为1~3句短段）`);
    longStreak++;
  } else {
    longStreak = 0;
  }
  if (longStreak >= 3) W(p.startLine, '连续 3 段以上偏长，移动端易跳出，建议插入短句/表/图打破节奏');
});
if (telegraphParas >= 3) {
  H(0, `全文 ${telegraphParas} 段出现电报体碎句连发（典型“AI装老手”机械感，必须整体改顺）`);
}
const shortRatio = paras.length ? (shortParas / paras.length) * 100 : 0;
I(0, `段落 ${paras.length}，清爽短段(≤100字且≤3句) ${shortParas}（${shortRatio.toFixed(0)}%）`);

// ---- 4. 克制加粗（防 AI 金句成瘾）----
const bolds = text.match(/\*\*[^*\n]+\*\*/g) || [];
if (bolds.length > 3) H(0, `加粗 ${bolds.length} 处 > 3（满屏加粗显 AI 味，请克制在 0~3 处）`);
else I(0, `加粗计数 ${bolds.length}/3`);

// ---- 4b. Emoji 观感（2026-12-16 新增；只提示，不参与硬伤）----
const emojiRe = /\p{Extended_Pictographic}/gu;
const emojiCount = (text.match(emojiRe) || []).length;
const emojiOverPara = paras
  .map(p => ({ ...p, n: (p.text.match(emojiRe) || []).length }))
  .filter(p => p.n >= 4);
if (emojiCount === 0) W(0, 'emoji 0 处 → 按风格画像适量用 3~8 处语义路标（❓✅❌⚠️ 等），给手机屏加呼吸点');
else if (emojiCount > 15) W(0, `emoji ${emojiCount} 处偏多 → 留 3~8 处，别堆成装饰`);
else I(0, `emoji ${emojiCount} 处`);
if (emojiOverPara.length) W(emojiOverPara[0].startLine, `单段 emoji ${emojiOverPara[0].n} 个（≥4）→ 一段最多 1~2 个`);

// ---- 5. 跨节句框复用 & 说明书式小标题检查 ----
const frameMap = new Map();
paras.forEach(p => {
  const head = p.text.slice(0, 10);
  if (head.length < 8) return;
  const sec = sectionOfLine[p.startLine - 1];
  if (!frameMap.has(head)) frameMap.set(head, new Set());
  frameMap.get(head).add(sec);
});
for (const [head, secs] of frameMap) if (secs.size >= 2) H(0, `句框「${head}…」跨 ${secs.size} 节复用（典型AI模板感）`);

const numberedHeadings = headings.filter(h => /^[一二三四五六七八九十]+、|^\d+[\.、]/.test(h.text));
if (numberedHeadings.length >= 6) {
  W(0, `序号式小标题多达 ${numberedHeadings.length} 个（易沦为说明书结构，检查是否具备滑梯推进感）`);
}

// ---- 6. 黄金开头与结尾防 AI 复述 ----
if (paras.length) {
  if (/本文将|接下来将|下面将|我们会从|首先来看|今天这篇文章.*包括|前言[：:]/.test(paras[0].text)) {
    W(paras[0].startLine, '开头寒暄/目录预告嫌疑 → 黄金前3屏应直接进读者处境/反常识结论/算账');
  }
  const last = paras[paras.length - 1].text;
  if (/综上|总结一下|回顾一下|以上就是|总而言之/.test(last)) {
    W(paras[paras.length - 1].startLine, '结尾机械复述嫌疑 → 改为大白话点睛/下一步行动/开放问题');
  }
}

// ---- 7. 占位符 / 图片 / 表格代码（兼容 publisher 门禁）----
lines.forEach((l, i) => {
  if (/\[需配图：/.test(l)) (embedded ? H : I)(i + 1, embedded ? '占位符残留' : '配图占位（阶段5待填，预期）');
  const m = l.match(/!\[[^\]]*\]\(([^)]+)\)/);
  if (m && !/^(https?:|data:)/.test(m[1])) {
    const p = join(dirname(abs), decodeURIComponent(m[1]));
    if (!existsSync(p)) H(i + 1, `图片不可解析: ${m[1]}`);
  }
});
const tableLines = lines.map((l, i) => (/^\s*\|.*\|\s*$/.test(l) ? i + 1 : 0)).filter(Boolean);
const codeFences = lines.map((l, i) => (/^```/.test(l) ? i + 1 : 0)).filter(Boolean);
if (tableLines.length) (embedded ? H : I)(tableLines[0], `markdown 表格 ${tableLines.length} 行${embedded ? '（嵌入后必须已转图）' : '（阶段5待转图）'}`);
if (codeFences.length) (embedded ? H : I)(codeFences[0], `代码块围栏 ${codeFences.length} 处${embedded ? '（嵌入后必须已转图）' : '（阶段5待转图）'}`);

// ---- 8. 第一人称经历句式（严守事实红线）----
const expRe = /我(?:试过|用了|装了|折腾|遇到|发现|实测|跑了|买了|踩了)[^。！？]{0,30}/g;
lines.forEach((l, i) => {
  const hits = l.match(expRe);
  if (hits) hits.forEach(h => W(i + 1, `第一人称经历「${h}」→ 对照作者事实/用户原话核依据`));
});
if (factsPath) {
  if (!existsSync(resolve(factsPath))) H(0, `作者事实文件不存在: ${factsPath}`);
  else I(0, '作者事实在场：经历句依据由人工对照（脚本只列命中）');
} else I(0, '无作者事实文件：第一人称经历默认无依据，须用户确认');

// ---- 9. 字数 ----
const chars = text.replace(/\s/g, '').length;
I(0, `非空白字符 ${chars}`);

// ---- 10. 生图临时目录（收尾清理提醒）----
if (['03-草稿', '05-终稿'].includes(dirname(abs).split(/[\\/]/).pop() || '')) {
  const articleDir = dirname(dirname(abs));
  const workspaceRoot = dirname(articleDir);
  if (existsSync(join(workspaceRoot, 'dsh-image-gen'))) {
    W(0, '根目录还有 dsh-image-gen/ 临时生图输出 → 先归档到 04-配图/，再删掉该目录');
  }
}

// ---- 输出 ----
console.log(`== check.mjs v3.2 ${embedded ? '[embedded]' : '[draft]'} ==`);
console.log(`硬伤 ${hard.length} / 警告 ${warn.length} / 信息 ${info.length}`);
hard.forEach(x => console.log('HARD ' + x));
warn.forEach(x => console.log('WARN ' + x));
info.forEach(x => console.log('INFO ' + x));
process.exit(hard.length ? 1 : 0);
