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
import { WechatAPI, WechatAPIError } from "./wechat.mjs";
import { splitByImages, segmentDocument, API_CONTENT_LIMIT } from "./segmenter.mjs";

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

// 长文手动分段：把文本段写盘（可独立打开的 HTML 文档）+ 生成粘贴清单。
// 骨架草稿已含图片，段号与骨架空行一一对应；空段不写文件，清单标注跳过。
function writeSegmentArtifacts({ split, outputDir, mediaId, title }) {
  const segDir = path.join(outputDir, "分段");
  fs.mkdirSync(segDir, { recursive: true });
  const files = split.segments.map((seg, i) => {
    if (!seg) return null;
    const p = path.join(segDir, `段${String(i + 1).padStart(2, "0")}.html`);
    fs.writeFileSync(p, segmentDocument(seg, i), "utf8");
    return p;
  });
  const n = split.imageCount;
  const rows = split.segments.map((seg, i) => {
    const pos = n === 0 ? "全文（无正文图）" : i === 0 ? "第1张图之前" : i < n ? `第${i}张图与第${i + 1}张图之间` : `第${n}张图之后`;
    const preview = seg ? seg.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 24) : "";
    const fileCell = files[i] ? `分段/${path.basename(files[i])}` : "—";
    return `| ${i + 1} | ${fileCell} | ${pos} | ${seg ? seg.length : 0} | ${preview}${seg ? "" : "（空段，跳过）"} |`;
  });
  const manifest = `# 分段粘贴清单

- 标题：${title}
- 草稿 media_id：${mediaId ?? "（dry-run 预览，未建草稿）"}
- 模式：长文手动分段（草稿骨架已含 ${n} 张正文图，图间留有可编辑空行）
- 文本段数：${split.segments.length}（= 图片数 + 1，含空段）

## 粘贴顺序

在公众号后台打开该草稿，图片已就位。按下表把每个文本段贴到对应空行：浏览器打开「分段/段NN.html」→ 全选复制 → 到草稿对应空行粘贴。空段跳过。

| 段 | 文件 | 粘贴位置 | 字符数 | 首句预览 |
|---|---|---|---|---|
${rows.join("\n")}

## 收尾

全部贴完后：核对图片数（应为 ${n}）与正文字数、确认图片 src 均为 mmbiz.qpic.cn、填摘要、点「保存为草稿」。
任何一段粘贴后样式/位置异常，停下报告，不盲目重试（见 references/publishing.md）。
`;
  const manifestPath = path.join(outputDir, "分段清单.md");
  fs.writeFileSync(manifestPath, manifest, "utf8");
  return { segmentsDir: segDir, manifestPath, segmentFiles: files.filter(Boolean) };
}

async function main() {
  const { values, positionals } = parseArgs({
    options: {
      theme: { type: "string" },
      cover: { type: "string" },
      output: { type: "string" },
      "dry-run": { type: "boolean", default: false },
    },
    allowPositionals: true,
    strict: true,
  });
  const [command, file] = positionals;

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

    if (values["dry-run"]) {
      // 离线预检：图片用解析后的本地路径，便于本地预览；不调用任何微信 API
      const localImages = article.images.map((img) => ({ ...img, wechat_url: img.original }));
      const previewHtml = replaceImagePlaceholders(html, localImages);
      fs.writeFileSync(outputPath, previewHtml, "utf8");
      const mode = previewHtml.length < API_CONTENT_LIMIT ? "api-full" : "manual-segments";
      const result = {
        success: true,
        dry_run: true,
        mode,
        title: article.metadata.title,
        theme,
        content_length: previewHtml.length,
        api_content_limit: API_CONTENT_LIMIT,
        images: article.images.length,
        output: outputPath,
      };
      if (mode === "manual-segments") {
        const split = splitByImages(previewHtml);
        const artifacts = writeSegmentArtifacts({ split, outputDir: path.dirname(outputPath), mediaId: null, title: article.metadata.title });
        result.segment_count = split.segments.length;
        result.skeleton_length = split.skeletonHtml.length;
        result.segments_dir = artifacts.segmentsDir;
        result.manifest = artifacts.manifestPath;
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
      const uploaded = [];
      for (const img of article.images) {
        if (img.is_local) {
          const result = await api.uploadImage(img.original);
          img.wechat_url = result.url;
          uploaded.push({ original: img.original, wechat_url: result.url });
        }
      }
      const finalHtml = replaceImagePlaceholders(html, article.images);

      let coverPath = values.cover || article.metadata.cover;
      if (!coverPath) {
        const firstLocal = article.images.find((img) => img.is_local);
        if (firstLocal) coverPath = firstLocal.original;
      }
      if (!coverPath) fail({ error: "未找到封面图，请通过 --cover 参数指定或在 frontmatter 中设置 cover" });

      const coverResult = await api.uploadMaterial(coverPath);
      fs.writeFileSync(outputPath, finalHtml, "utf8");

      // 通道按 content 总长度分流：微信 draft/add 的 2 万字符限制作用于存储全文，分段追加绕不开。
      if (finalHtml.length < API_CONTENT_LIMIT) {
        // 短文：纯 API 全文直推，一次建草稿，无需浏览器。样式保真为待实测假设。
        const draft = await api.createDraft({
          title: article.metadata.title,
          content: finalHtml,
          thumb_media_id: coverResult.media_id,
          author: article.metadata.author,
          digest: article.metadata.digest,
        });
        out({
          success: true,
          mode: "api-full",
          media_id: draft.media_id,
          html_path: outputPath,
          title: article.metadata.title,
          theme,
          images_uploaded: uploaded.length,
          content_length: finalHtml.length,
          next: "纯 API 全文直推完成，无需浏览器。到后台草稿箱打开该草稿，核对样式/图片/字数后发布（样式保真见 references/publishing.md 待实测假设）。",
        });
        return;
      }

      // 长文：API 建「含图骨架」草稿（图片就位 + 可编辑空行），正文按图片位置切成文本段写盘，人工逐段粘贴。
      const split = splitByImages(finalHtml);
      const draft = await api.createDraft({
        title: article.metadata.title,
        content: split.skeletonHtml,
        thumb_media_id: coverResult.media_id,
        author: article.metadata.author,
        digest: article.metadata.digest,
      });
      const artifacts = writeSegmentArtifacts({ split, outputDir: path.dirname(outputPath), mediaId: draft.media_id, title: article.metadata.title });
      out({
        success: true,
        mode: "manual-segments",
        media_id: draft.media_id,
        html_path: outputPath,
        title: article.metadata.title,
        theme,
        images_uploaded: uploaded.length,
        content_length: finalHtml.length,
        skeleton_length: split.skeletonHtml.length,
        image_count: split.imageCount,
        segment_count: split.segments.length,
        segments_dir: artifacts.segmentsDir,
        manifest: artifacts.manifestPath,
        next: "草稿骨架已含图片。按 分段清单.md 把各文本段人工粘贴到对应空行，核对后保存（见 references/publishing.md）。",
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
    usage: ["config check", "themes", "convert <file> [--theme t] [--output path]", "prepare <file> [--cover path] [--theme t] [--output path] [--dry-run]"],
  });
  process.exit(1);
}

main().catch((e) => fail({ error: sanitize(e.message ?? String(e)) }));