#!/usr/bin/env node
// 「我AI了」公众号 C2 发布器
// 图片走微信 API（uploadimg 正文图 / add_material 封面），draft/add 建草稿壳，
// 正文 HTML 写盘后由主 Agent 操作浏览器粘贴进草稿（见 references/publishing.md）。

import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { loadConfig } from "./config.mjs";
import { parseMarkdown } from "./parser.mjs";
import { MarkdownConverter, replaceImagePlaceholders } from "./converter.mjs";
import { listThemes } from "./theme.mjs";
import { WechatAPI, WechatAPIError } from "./wechat.mjs";

const DRAFT_PLACEHOLDER_CONTENT = "<section><br/></section>";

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

    // prepare：C2 发布准备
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
      out({
        success: true,
        dry_run: true,
        title: article.metadata.title,
        theme,
        content_length: previewHtml.length,
        images: article.images.length,
        output: outputPath,
      });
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
      const draft = await api.createDraft({
        title: article.metadata.title,
        content: DRAFT_PLACEHOLDER_CONTENT,
        thumb_media_id: coverResult.media_id,
        author: article.metadata.author,
        digest: article.metadata.digest,
      });

      fs.writeFileSync(outputPath, finalHtml, "utf8");
      out({
        success: true,
        media_id: draft.media_id,
        html_path: outputPath,
        title: article.metadata.title,
        theme,
        images_uploaded: uploaded.length,
        content_length: finalHtml.length,
        next: "浏览器打开该草稿，将 html_path 的内容粘贴进正文编辑器并保存（见 references/publishing.md）",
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