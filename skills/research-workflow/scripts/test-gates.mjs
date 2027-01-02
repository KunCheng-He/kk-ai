#!/usr/bin/env node
/** 零依赖回归测试：node scripts/test-gates.mjs */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const evidenceScript = path.join(root, 'scripts', 'check-evidence.mjs');
const reportScript = path.join(root, 'scripts', 'check-report.mjs');
const miniEvidence = path.join(root, 'examples', 'mini-run', 'browser_results.md');
const miniReport = path.join(root, 'examples', 'mini-run', 'report.md');
const original = fs.readFileSync(miniEvidence, 'utf8');
const originalReport = fs.readFileSync(miniReport, 'utf8');
const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'research-workflow-gates-'));
let passed = 0;

function run(script, args) {
  const result = spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
  return { status: result.status, output: `${result.stdout}${result.stderr}` };
}

function check(name, condition, detail = '') {
  assert.ok(condition, `${name}: ${detail}`);
  passed += 1;
  console.log(`[PASS] ${name}`);
}

function fixture(name, text) {
  const file = path.join(tempRoot, name);
  fs.writeFileSync(file, text);
  return file;
}

function evidence(name, text, args = []) {
  return run(evidenceScript, [fixture(name, text), ...args]);
}

try {
  let result = run(evidenceScript, [miniEvidence]);
  check('schema 2 最小证据样例通过', result.status === 0, result.output);
  check('通过时显示独立 URL 数', result.output.includes('独立URL=4'), result.output);

  result = run(reportScript, [miniReport, '--evidence', miniEvidence]);
  check('最小报告样例通过', result.status === 0, result.output);
  check('报告提示按风险核查', result.output.includes('quick 5–8 条高风险'), result.output);

  result = evidence('collecting.md', original
    .replace('status: complete', 'status: collecting')
    .replace(/frozen_at:.*/, 'frozen_at: null'));
  check('collecting 不得通过最终冻结', result.status === 1, result.output);
  check('collecting 不打印冻结通过', !result.output.includes('最终证据冻结门禁通过'), result.output);

  result = evidence('v2-missing-schema.md', original.replace('schema: 2\n', ''));
  check('默认缺少 schema 报错', result.status === 1 && result.output.includes('缺少 schema: 2'), result.output);

  result = evidence('v2-missing-sources.md', original.replace('sources: 4\n', ''));
  check('schema 2 缺 sources 报错', result.status === 1 && result.output.includes('缺少 sources'), result.output);

  const legacy = original.replace('schema: 2\n', '').replace('sources: 4\n', '');
  result = evidence('legacy-missing-sources.md', legacy, ['--legacy']);
  check('显式 legacy 缺 sources 仅兼容警告', result.status === 0 && result.output.includes('旧文件缺少 sources'), result.output);

  result = evidence('wrong-sources.md', original.replace('sources: 4', 'sources: 5'));
  check('sources 与独立 URL 不符时报错', result.status === 1 && result.output.includes('实测 4'), result.output);

  result = evidence('v2-no-key-claims.md', original.replace('key_claim: true', 'key_claim: false'));
  check('schema 2 没有关键论断时报错', result.status === 1 && result.output.includes('至少需要 1 条'), result.output);

  result = evidence('legacy-no-key-claims.md', legacy.replace('key_claim: true', 'key_claim: false'), ['--legacy']);
  check('显式 legacy 没有关键论断仅兼容警告', result.status === 0 && result.output.includes('没有 key_claim: true'), result.output);

  const noKeyFile = fixture('multi-no-key.md', original.replace('key_claim: true', 'key_claim: false'));
  result = run(evidenceScript, [noKeyFile, miniEvidence]);
  check('多文件合并后有一条关键论断即可通过', result.status === 0, result.output);

  const legacyNoKeyFile = fixture('multi-legacy-no-key.md', legacy.replace('key_claim: true', 'key_claim: false'));
  result = run(evidenceScript, [noKeyFile, legacyNoKeyFile, '--legacy']);
  check('legacy 混合批次仍约束 schema 2 关键论断', result.status === 1 && result.output.includes('合并后至少需要 1 条'), result.output);

  result = run(evidenceScript, [miniEvidence, legacyNoKeyFile, '--legacy']);
  check('legacy 混合批次含有效关键论断可通过', result.status === 0, result.output);

  result = evidence('key-without-quote.md', original.replace('  quote: 提供免费版与每月 19 元的专业版\n', ''));
  check('关键论断缺 quote 时报错', result.status === 1 && result.output.includes('缺 quote'), result.output);

  result = evidence('key-empty-quote.md', original.replace('  quote: 提供免费版与每月 19 元的专业版\n', '  quote: ""\n'));
  check('关键论断空 quote 不得绕过', result.status === 1 && result.output.includes('内容为空'), result.output);

  result = evidence('key-quoted-true.md', original.replace('key_claim: true', 'key_claim: "true"'));
  check('带引号的 key_claim true 仍被识别', result.status === 0, result.output);

  result = evidence('key-unverified.md', original.replace('verification: supported', 'verification: unverified'));
  check('关键论断未核验不得交付', result.status === 1, result.output);

  result = evidence('invalid-schema.md', original.replace('schema: 2', 'schema: 1'));
  check('不支持的 schema 版本报错', result.status === 1 && result.output.includes('schema 只支持 2'), result.output);

  result = evidence('official-home.md', original.replace('https://example.com/pricing', 'https://example.com/'));
  check('官方首页承载事实时允许', result.status === 0, result.output);

  result = evidence('community-home.md', original.replace('https://www.v2ex.com/t/900001', 'https://www.v2ex.com/'));
  check('社区首页不得充当具体证据', result.status === 1, result.output);

  result = evidence('review-home.md', original
    .replace('https://www.v2ex.com/t/900001', 'https://www.v2ex.com/')
    .replace('evidence_type: community\n  engagement: 32 回复', 'evidence_type: review\n  engagement: 32 回复'));
  check('评测首页不得充当具体证据', result.status === 1, result.output);

  result = evidence('review-article-home.md', original
    .replace('https://www.v2ex.com/t/900001', 'https://www.v2ex.com/')
    .replace('evidence_type: community\n  engagement: 32 回复', 'evidence_type: review_article\n  engagement: 32 回复'));
  check('评测后缀也不能绕过首页规则', result.status === 1, result.output);

  result = evidence('community-search.md', original.replace('https://www.v2ex.com/t/900001', 'https://www.google.com/search?q=example'));
  check('社区搜索页不得作为证据', result.status === 1 && result.output.includes('搜索页不能作为证据'), result.output);

  result = evidence('repository-search.md', original
    .replace('https://www.v2ex.com/t/900001', 'https://github.com/Niall-Young/Asky/issues?q=is%3Aissue')
    .replace('evidence_type: community\n  engagement: 32 回复', 'evidence_type: repository\n  engagement: 32 回复'));
  check('仓库元数据检索页不被误伤', result.status === 0, result.output);

  result = evidence('repository-google-search.md', original
    .replace('https://www.v2ex.com/t/900001', 'https://www.google.com/search?q=example')
    .replace('evidence_type: community\n  engagement: 32 回复', 'evidence_type: repository\n  engagement: 32 回复'));
  check('自报 repository 也不能放行 Google 搜索', result.status === 1, result.output);

  result = evidence('repository-github-global-search.md', original
    .replace('https://www.v2ex.com/t/900001', 'https://github.com/search?q=asky')
    .replace('evidence_type: community\n  engagement: 32 回复', 'evidence_type: repository\n  engagement: 32 回复'));
  check('GitHub 全局搜索不属于项目元数据', result.status === 1, result.output);

  result = evidence('repository-issue-prefix.md', original
    .replace('https://www.v2ex.com/t/900001', 'https://github.com/Niall-Young/Asky/issues?q=is%3Aissue')
    .replace('evidence_type: community\n  engagement: 32 回复', 'evidence_type: repository_issue\n  engagement: 32 回复'));
  check('repository 后缀支持合法 Issue 检索', result.status === 0, result.output);

  result = evidence('repository-gitlab-issues.md', original
    .replace('https://www.v2ex.com/t/900001', 'https://gitlab.com/example/asky/-/issues?q=asky')
    .replace('evidence_type: community\n  engagement: 32 回复', 'evidence_type: repository\n  engagement: 32 回复'));
  check('GitLab Issue 检索按同一规则通过', result.status === 0, result.output);

  result = evidence('repository-api-issues.md', original
    .replace('https://www.v2ex.com/t/900001', 'https://api.github.com/search/issues?q=repo%3ANiall-Young%2FAsky+is%3Aissue')
    .replace('evidence_type: community\n  engagement: 32 回复', 'evidence_type: repository\n  engagement: 32 回复'));
  check('GitHub API Issue 检索通过', result.status === 0, result.output);

  const reportWithSearch = fixture('report-search.md', originalReport.replace(
    'https://www.v2ex.com/t/900001',
    'https://www.google.com/search?q=example'
  ));
  result = run(reportScript, [reportWithSearch]);
  check('报告附录搜索页报错', result.status === 1 && result.output.includes('搜索页不能作为证据'), result.output);

  const reportWithRepositorySearch = fixture('report-repository-search.md', originalReport.replace(
    'https://www.v2ex.com/t/900001',
    'https://github.com/Niall-Young/Asky/issues?q=is%3Aissue'
  ));
  result = run(reportScript, [reportWithRepositorySearch]);
  check('报告中的仓库元数据检索页不被误伤', result.status === 0, result.output);

  const reportWithGitlabSearch = fixture('report-gitlab-search.md', originalReport.replace(
    'https://www.v2ex.com/t/900001',
    'https://gitlab.com/example/asky/-/issues?q=asky'
  ));
  result = run(reportScript, [reportWithGitlabSearch]);
  check('报告中的 GitLab 检索页不被误伤', result.status === 0, result.output);

  const reportWithGithubGlobalSearch = fixture('report-github-global-search.md', originalReport.replace(
    'https://www.v2ex.com/t/900001',
    'https://github.com/search?q=asky'
  ));
  result = run(reportScript, [reportWithGithubGlobalSearch]);
  check('报告中的 GitHub 全局搜索被拒绝', result.status === 1, result.output);

  const wideReport = fixture('wide-report.md', originalReport.replace(
    /^\|[^\n]+$/m,
    '| 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 |'
  ));
  result = run(reportScript, [wideReport]);
  check('宽表提示使用新阈值文案', result.output.includes('超过 8 列') && !result.output.includes('超过 5 列'), result.output);

  console.log(`\n${passed} 项门禁回归测试全部通过。`);
} finally {
  const resolved = fs.realpathSync(tempRoot);
  const expectedPrefix = `${fs.realpathSync(os.tmpdir())}${path.sep}research-workflow-gates-`;
  if (!resolved.startsWith(expectedPrefix)) throw new Error(`拒绝清理意外目录: ${resolved}`);
  fs.rmSync(resolved, { recursive: true, force: true });
}
