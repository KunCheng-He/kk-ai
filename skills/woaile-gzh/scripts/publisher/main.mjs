#!/usr/bin/env node
// 「我AI了」公众号发布器
// 图片走微信 API（uploadimg 正文图 / add_material 封面）。正文按 content 总长度分流：
//   ≤2万字符：纯 API 全文直推 draft/add，无需浏览器；
//   >2万字符：API 建「含图骨架」草稿，正文按图片位置切成文本段写盘，人工逐段粘贴。
// 通道判据、手动步骤与待实测假设见 references/publishing.md。

import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { loadConfig } from "./config.mjs";
import { parseMarkdown } from "./parser.mjs";
import { MarkdownConverter, replaceImagePlaceholders } from "./converter.mjs";
import { listThemes } from "./theme.mjs";
import { WechatAPI, WechatAPIError, validateImageFile } from "./wechat.mjs";
import { splitByImages, segmentIndexDocument, segmentText, textLength, segmentPosition, API_CONTENT_LIMIT } from "./segmenter.mjs";

// 预检长度估算用的图片 URL 预算。
// 正式发布时，正文里的占位符会被 uploadimg 返回的 mmbiz URL 替换（实测 156–160 字符）；
// 预检只能拿到本地绝对路径（几十字符）。如果预检按本地路径算长度，就会系统性低估，
// 让 mode 在 2 万字符边界上翻转——用户先看到 api-full 通过，真实发布又掉进 manual-segments。
// 因此预检一律按每张本地图 IMAGE_URL_BUDGET 字符估算，宁高不低。
const IMAGE_URL_BUDGET = 200;

function estimateFinalLength(html, images) {
  return images.reduce(
    (len, img) => (img.is_local ? len - img.placeholder.length + IMAGE_URL_BUDGET : len),
    html.length,
  );
}

// 上传前统一校验正文图与封面：格式、大小、存在性。
// 微信的限制（uploadimg 1MB / add_material 10MB / 只收 png·jpg）在真实上传阶段才报错，
// 而那时可能已有部分图片传成功，按「失败不自动重试」会留下重复素材，所以必须前置。
function collectImageProblems(article, coverPath) {
  const problems = [];
  for (const img of article.images) {
    if (img.is_local) problems.push(...validateImageFile(img.original, "body"));
  }
  if (coverPath) problems.push(...validateImageFile(coverPath, "cover"));
  return problems;
}

function out(obj) {
  console.log(JSON.stringify(obj, null, 2));
}

function sanitize(message) {
  try {
    const config = loadConfig();
    if (config.secret) message = message.split(config.secret).join("***");
    if (config.appid) message = message.split(config.appid).join(config.appid.slice(0, 4) + "***");
  } catch {}
  return message;
}

function fail(obj) {
  out({ success: false, ...obj });
  process.exit(1);
}

// 长文手动分段：把文本段写盘 + 生成粘贴清单。
// format=html（默认）写单页粘贴台 分段/index.html（浏览器打开，逐段一键复制富文本）；
// format=text 写 分段/段NN.txt（纯文本兜底，丢粗体/斜体/段落间距/装饰贴图）。
// 骨架草稿已含图片，段号与骨架空行一一对应；空段不写文件，清单标注跳过。
function writeSegmentArtifacts({ split, outputDir, mediaId, title, format = "html" }) {
  const segDir = path.join(outputDir, "分段");
  fs.mkdirSync(segDir, { recursive: true });
  // 清掉上一轮的分段文件，避免旧段残留误导粘贴（只动本工具自己的命名）
  for (const name of fs.readdirSync(segDir)) {
    if (/^段\d+\.(html|txt)$/.test(name) || name === "index.html") fs.rmSync(path.join(segDir, name), { force: true });
  }

  const n = split.imageCount;
  const files = [];
  if (format === "text") {
    split.segments.forEach((seg, i) => {
      if (!seg) return;
      const p = path.join(segDir, `段${String(i + 1).padStart(2, "0")}.txt`);
      fs.writeFileSync(p, segmentText(seg), "utf8");
      files[i] = p;
    });
  }
  const pastePage = format === "html" ? path.join(segDir, "index.html") : null;
  if (pastePage) {
    fs.writeFileSync(pastePage, segmentIndexDocument({ segments: split.segments, imageCount: n, title, mediaId }), "utf8");
  }

  const rows = split.segments.map((seg, i) => {
    const label = `段${String(i + 1).padStart(2, "0")}`;
    const target = !seg ? "—" : format === "text" ? `分段/${label}.txt` : `粘贴台「${label}」`;
    const chars = seg ? textLength(seg) : 0;
    const preview = seg ? seg.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 24) : "";
    return `| ${i + 1} | ${target} | ${segmentPosition(i, n)} | ${chars} | ${preview}${seg ? "" : "（空段，跳过）"} |`;
  });

  const howto =
    format === "text"
      ? `1. 用任意编辑器打开 \`分段/段NN.txt\`，全选复制。
2. 后台打开该草稿，把光标定位到对应空行，粘贴。
3. 纯文本会丢粗体、斜体金句、段落间距和装饰贴图，只保证文字；能走富文本就不要用这条路径。`
      : `1. **用浏览器打开 \`分段/index.html\`**（不要用代码编辑器/文本编辑器打开，否则看到的是 HTML 源码；主 Agent 可用 \`open\` 命令打开这一页，但不代替用户粘贴）。
2. 后台打开该草稿，把光标定位到对应空行。
3. 在粘贴台点该段的「复制本段」，回草稿粘贴，按顺序逐段做完。
4. 浏览器不给写剪贴板时，按钮会选中该段正文，按 ⌘C/Ctrl+C 再粘贴即可。`;

  const manifest = `# 分段粘贴清单

- 标题：${title}
- 草稿 media_id：${mediaId ?? "（dry-run 预览，未建草稿）"}
- 模式：长文手动分段（草稿骨架已含 ${n} 张正文图，图间留有可编辑空行）
- 文本段数：${split.segments.length}（= 图片数 + 1，含空段，空段不粘）
${split.movedDecorations ? `- 装饰块：${split.movedDecorations} 个（主题贴纸/分隔线）已随骨架就位，不需要粘贴\n` : ""}${pastePage ? `- 粘贴台：\`分段/index.html\`（浏览器打开）` : "- 载体：纯文本分段（每个非空段一个 .txt）"}

## 怎么贴

${howto}

| 段 | 载体 | 粘贴位置 | 正文字数 | 首句预览 |
|---|---|---|---|---|
${rows.join("\n")}

## 收尾

全部贴完后：核对图片数（应为 ${n}）与正文字数、确认图片 src 均为 mmbiz.qpic.cn、填摘要、点「保存为草稿」。
任何一段粘贴后样式/位置异常，停下报告，不盲目重试（见 references/publishing.md）。
`;
  const manifestPath = path.join(outputDir, "分段清单.md");
  fs.writeFileSync(manifestPath, manifest, "utf8");
  return { segmentsDir: segDir, manifestPath, pastePage, segmentFiles: files.filter(Boolean) };
}

async function main() {
  const { values, positionals } = parseArgs({
    options: {
      theme: { type: "string" },
      cover: { type: "string" },
      output: { type: "string" },
      format: { type: "string", default: "html" },
      update: { type: "string" },
      "dry-run": { type: "boolean", default: false },
    },
    allowPositionals: true,
    strict: true,
  });
  const [command, file] = positionals;

  if (values.format !== "html" && values.format !== "text") {
    fail({ error: `--format 只支持 html 或 text，收到: ${values.format}` });
  }

  if (command === "themes") {
    out({ success: true, themes: listThemes() });
    return;
  }

  if (command === "config" && positionals[1] === "check") {
    try {
      const config = loadConfig();
      out({ success: true, appid: config.appid.slice(0, 8) + "***", secret: "***", message: "配置正常" });
    } catch (e) {
      out({ success: false, error: e.message });
    }
    return;
  }

  if (command === "convert" || command === "prepare") {
    if (!file) fail({ error: `用法: ${command} <Markdown 文件路径>` });
    let article;
    try {
      article = parseMarkdown(file);
    } catch (e) {
      fail({ error: e.message });
    }
    const theme = values.theme || article.metadata.theme;
    let converted;
    try {
      converted = new MarkdownConverter(theme).convert(article);
    } catch (e) {
      fail({ error: sanitize(e.message) });
    }
    const { html, hasTables, hasCodeBlocks } = converted;

    if (command === "convert") {
      const result = { success: true, title: article.metadata.title, theme, content_length: html.length };
      if (values.output) {
        fs.writeFileSync(values.output, html, "utf8");
        result.output = values.output;
      } else {
        result.html = html;
      }
      if (hasTables) result.warning = "文档包含表格，建议先在阶段 4 转为图片再发布。";
      out(result);
      return;
    }

    // prepare：发布准备（按 content 长度分流 api-full / manual-segments）
    if (hasTables || hasCodeBlocks) {
      const confirmations = [];
      if (hasTables) confirmations.push({ type: "table", warning: "文档包含表格，应先在阶段 4 转为图片。" });
      if (hasCodeBlocks) confirmations.push({ type: "code_block", warning: "文档包含代码块，应先在阶段 4 转为图片。" });
      fail({
        needs_confirmation: true,
        confirmations,
        warning: "正文仍有表格/代码块未转图，违反阶段 5 嵌入门禁。请先完成转图，不要用任何方式绕过。",
        title: article.metadata.title,
        theme,
      });
    }

    const outputPath = values.output || path.join(path.dirname(path.resolve(file)), "发布预览.html");

    let coverPath = values.cover || article.metadata.cover;
    if (!coverPath) {
      const firstLocal = article.images.find((img) => img.is_local);
      if (firstLocal) coverPath = firstLocal.original;
    }
    const imageProblems = collectImageProblems(article, coverPath);

    if (values["dry-run"]) {
      // 离线预检：图片用解析后的本地路径，便于本地预览；不调用任何微信 API
      if (imageProblems.length) {
        fail({ error: "图片未通过上传前校验（未上传任何素材）", image_problems: imageProblems });
      }
      const localImages = article.images.map((img) => ({ ...img, wechat_url: img.original }));
      const previewHtml = replaceImagePlaceholders(html, localImages);
      fs.writeFileSync(outputPath, previewHtml, "utf8");
      // mode 与 content_length 都按「已上传 URL」的保守估算判定，不按本地路径长度
      const estimated = estimateFinalLength(html, article.images);
      const mode = estimated < API_CONTENT_LIMIT ? "api-full" : "manual-segments";
      const result = {
        success: true,
        dry_run: true,
        mode,
        title: article.metadata.title,
        theme,
        content_length: estimated,
        content_length_note: `保守估算：每张本地图按 ${IMAGE_URL_BUDGET} 字符的 mmbiz URL 计；正式发布的实测值不会超过它`,
        content_length_preview: previewHtml.length,
        api_content_limit: API_CONTENT_LIMIT,
        headroom: API_CONTENT_LIMIT - estimated,
        images: article.images.length,
        cover: coverPath || null,
        output: outputPath,
      };
      if (mode === "manual-segments") {
        const split = splitByImages(previewHtml);
        const artifacts = writeSegmentArtifacts({
          split,
          outputDir: path.dirname(outputPath),
          mediaId: null,
          title: article.metadata.title,
          format: values.format,
        });
        result.segment_count = split.segments.length;
        result.skeleton_length = split.skeletonHtml.length;
        result.segments_dir = artifacts.segmentsDir;
        result.manifest = artifacts.manifestPath;
        if (artifacts.pastePage) result.paste_page = artifacts.pastePage;
        result.segment_format = values.format;
      }
      out(result);
      return;
    }

    let config;
    try {
      config = loadConfig();
    } catch (e) {
      fail({ error: e.message });
    }
    const api = new WechatAPI(config);

    try {
      // 上传前先整体校验：任一图不合规就一张都不传，避免「部分已上传 + 失败不重试」留下重复素材
      if (imageProblems.length) {
        fail({ error: "图片未通过上传前校验（未上传任何素材）", image_problems: imageProblems });
      }
      if (!coverPath) fail({ error: "未找到封面图，请通过 --cover 参数指定或在 frontmatter 中设置 cover" });

      const uploaded = [];
      for (const img of article.images) {
        if (img.is_local) {
          const result = await api.uploadImage(img.original);
          img.wechat_url = result.url;
          uploaded.push({ original: img.original, wechat_url: result.url });
        }
      }
      const finalHtml = replaceImagePlaceholders(html, article.images);

      const coverResult = await api.uploadMaterial(coverPath);
      fs.writeFileSync(outputPath, finalHtml, "utf8");
      const reuse = values.update ? `（复用草稿 ${values.update}，未新建）` : "";

      // 通道按 content 总长度分流：微信 draft/add 的 2 万字符限制作用于存储全文，分段追加绕不开。
      if (finalHtml.length < API_CONTENT_LIMIT) {
        // 短文：纯 API 全文直推，一次建草稿，无需浏览器。样式保真为待实测假设。
        const payload = {
          title: article.metadata.title,
          content: finalHtml,
          thumb_media_id: coverResult.media_id,
          author: article.metadata.author,
          digest: article.metadata.digest,
        };
        const draft = values.update ? await api.updateDraft(values.update, payload) : await api.createDraft(payload);
        out({
          success: true,
          mode: "api-full",
          media_id: draft.media_id,
          updated: Boolean(values.update),
          html_path: outputPath,
          title: article.metadata.title,
          theme,
          images_uploaded: uploaded.length,
          content_length: finalHtml.length,
          next: `纯 API 全文直推完成${reuse}，无需浏览器。到后台草稿箱打开该草稿，核对样式/图片/字数后发布（样式保真见 references/publishing.md 待实测假设）。`,
        });
        return;
      }

      // 长文：API 建「含图骨架」草稿（图片就位 + 可编辑空行），正文按图片位置切成文本段写盘，人工逐段粘贴。
      const split = splitByImages(finalHtml);
      const payload = {
        title: article.metadata.title,
        content: split.skeletonHtml,
        thumb_media_id: coverResult.media_id,
        author: article.metadata.author,
        digest: article.metadata.digest,
      };
      const draft = values.update ? await api.updateDraft(values.update, payload) : await api.createDraft(payload);
      const artifacts = writeSegmentArtifacts({
        split,
        outputDir: path.dirname(outputPath),
        mediaId: draft.media_id,
        title: article.metadata.title,
        format: values.format,
      });
      out({
        success: true,
        mode: "manual-segments",
        media_id: draft.media_id,
        updated: Boolean(values.update),
        html_path: outputPath,
        title: article.metadata.title,
        theme,
        images_uploaded: uploaded.length,
        content_length: finalHtml.length,
        skeleton_length: split.skeletonHtml.length,
        image_count: split.imageCount,
        segment_count: split.segments.length,
        segments_dir: artifacts.segmentsDir,
        segment_format: values.format,
        ...(artifacts.pastePage ? { paste_page: artifacts.pastePage } : {}),
        manifest: artifacts.manifestPath,
        next: `草稿骨架已含图片${reuse}。用浏览器打开粘贴台（分段/index.html），按 分段清单.md 逐段复制粘贴到对应空行，核对后保存（见 references/publishing.md）。`,
      });
    } catch (e) {
      if (e instanceof WechatAPIError) fail({ error: `微信 API 错误: [${e.errcode}] ${e.errmsg}` });
      fail({ error: sanitize(e.message) });
    }
    return;
  }

  out({
    success: false,
    error: "未知命令",
    usage: [
      "config check",
      "themes",
      "convert <file> [--theme t] [--output path]",
      "prepare <file> [--cover path] [--theme t] [--output path] [--dry-run] [--format html|text] [--update <media_id>]",
    ],
  });
  process.exit(1);
}

main().catch((e) => fail({ error: sanitize(e.message ?? String(e)) }));