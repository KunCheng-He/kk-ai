// 长文手动分段：按图片位置把正文 HTML 切成「含图骨架」+「文本段」。
// 骨架（图片就位 + 可编辑空行）走 draft/add 建草稿；文本段写盘供人工逐段粘贴。
// 切分只认外层容器的直接子节点是否含 <img>，装饰贴图（svg）不算图片，自然落入首尾文本段。
import * as cheerio from "cheerio";
import { EMPTY_LINE_HTML } from "./theme.mjs";

// 微信 draft/add/update content 字段硬限制：少于 2 万字符（整个 HTML 字符串长度，含标签属性）。
export const API_CONTENT_LIMIT = 20000;

function isImageBlock($, node) {
  const $node = $(node);
  return $node.is("img") || $node.find("img").length > 0;
}

// 返回 { skeletonHtml, segments, imageCount, containerStyle }
// segments 长度 = imageCount + 1，第 i 段对应骨架中第 i 个空行（第 i 张图之前；末段在最后一张图之后）。
// 空段（两张图之间无文本）保留为空字符串，清单里标注跳过，保证段号与空行位置一一对应。
export function splitByImages(finalHtml) {
  const $ = cheerio.load(finalHtml, null, false);
  const $outer = $.root().children("section").first();
  if (!$outer.length) {
    // 没有外层容器（异常输入）：整篇作为一个文本段，骨架仅一个空行。
    return { skeletonHtml: `<section>${EMPTY_LINE_HTML}</section>`, segments: [finalHtml], imageCount: 0, containerStyle: "" };
  }
  const containerStyle = $outer.attr("style") || "";
  const children = $outer.children().toArray();

  const gaps = []; // 每个空行对应的文本 HTML（可能为空）
  const images = []; // 含图节点 HTML，按文档顺序
  let buf = [];
  for (const node of children) {
    if (isImageBlock($, node)) {
      gaps.push(buf.map((n) => $.html(n)).join("\n"));
      buf = [];
      images.push($.html(node));
    } else {
      buf.push(node);
    }
  }
  gaps.push(buf.map((n) => $.html(n)).join("\n"));

  // 骨架：空行 + 图1 + 空行 + 图2 + ... + 空行
  const parts = [EMPTY_LINE_HTML];
  for (const img of images) parts.push(img, EMPTY_LINE_HTML);
  const skeletonHtml = `<section style="${containerStyle}">\n${parts.join("\n")}\n</section>`;

  // 文本段包一层同款容器样式，便于单独打开浏览器渲染后复制（粘贴时样式与骨架一致）。
  const segments = gaps.map((g) => (g ? `<section style="${containerStyle}">\n${g}\n</section>` : ""));

  return { skeletonHtml, segments, imageCount: images.length, containerStyle };
}

// 把文本段包成可独立打开的 HTML 文档（人工在浏览器里全选复制用）。
export function segmentDocument(innerHtml, index) {
  const label = `段${String(index + 1).padStart(2, "0")}`;
  return `<!doctype html>
<html lang="zh-CN">
<head><meta charset="utf-8"><title>${label}</title></head>
<body style="margin:0; padding:24px; background:#ffffff;">
${innerHtml}
</body>
</html>
`;
}
