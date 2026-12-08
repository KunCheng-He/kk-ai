// 长文手动分段：按图片位置把正文 HTML 切成「含图骨架」+「文本段」。
// 骨架（图片就位 + 可编辑空行）走 draft/add 建草稿；文本段交给人工粘贴。
// 切分只认外层容器的直接子节点是否含 <img>，装饰贴图（svg）不算图片，自然落入首尾文本段。
import * as cheerio from "cheerio";
import { EMPTY_LINE_HTML } from "./theme.mjs";

// 微信 draft/add/update content 字段硬限制：少于 2 万字符（整个 HTML 字符串长度，含标签属性）。
export const API_CONTENT_LIMIT = 20000;

function isImageBlock($, node) {
  const $node = $(node);
  return $node.is("img") || $node.find("img").length > 0;
}

// 只装装饰、没有正文的块（主题的顶部贴纸、底部「✦ ✦ ✦」分隔线）：
// 它们是主题 chrome，不是正文。留在文本段里会让人多贴一次，还可能被忘掉。
// 判据：去标签后的可见文字 ≤6 字，且含 svg。
function isDecorationOnly(html) {
  if (!html) return false;
  const text = html.replace(/<[^>]+>/g, "").replace(/[\s\u00a0]/g, "");
  return text.length <= 6 && /<svg/i.test(html);
}

function isBlankBlock(html) {
  return /^<section><br\s*\/?><\/section>$/.test(html.trim());
}

function escapeHtml(text) {
  return String(text)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export function textLength(html) {
  return html.replace(/<[^>]+>/g, "").replace(/\s+/g, "").length;
}

export function segmentPosition(index, imageCount) {
  if (imageCount === 0) return "全文（无正文图）";
  if (index === 0) return "第 1 张图之前";
  if (index < imageCount) return `第 ${index} 张图与第 ${index + 1} 张图之间`;
  return `第 ${imageCount} 张图之后`;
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

  const gaps = []; // 每个空行对应的节点（文本段，可能为空）
  const images = []; // 含图节点 HTML，按文档顺序
  let buf = [];
  for (const node of children) {
    if (isImageBlock($, node)) {
      gaps.push(buf);
      buf = [];
      images.push($.html(node));
    } else {
      buf.push(node);
    }
  }
  gaps.push(buf);

  // 首尾装饰（顶部气泡贴纸、底部分隔线）并进骨架，不进文本段。
  // 原因：微信会在粘贴时丢掉片段开头、第一个文本节点之前的非文本块，
  // 贴纸和它前面的空行会一起消失。走骨架（draft/add 存储）就不经过粘贴。
  const leadingDeco = [];
  while (gaps[0].length) {
    const html = $.html(gaps[0][0]);
    if (isBlankBlock(html)) {
      gaps[0].shift();
    } else if (isDecorationOnly(html)) {
      leadingDeco.push(html);
      gaps[0].shift();
    } else {
      break;
    }
  }
  const trailingDeco = [];
  const last = gaps.length - 1;
  while (gaps[last].length) {
    const html = $.html(gaps[last][gaps[last].length - 1]);
    if (isBlankBlock(html)) {
      gaps[last].pop();
    } else if (isDecorationOnly(html)) {
      trailingDeco.unshift(html);
      gaps[last].pop();
    } else {
      break;
    }
  }

  // 其余位置的装饰块（夹在图文之间）保持原位，只把该段标成空段
  const gapHtml = gaps.map((nodes) => nodes.map((n) => $.html(n)).join("\n"));
  const decorations = gapHtml.map((g) => (isDecorationOnly(g) ? g : ""));
  const movedDecorations = decorations.filter(Boolean).length + leadingDeco.length + trailingDeco.length;

  // 骨架：装饰 + 空行 + 图1 + 空行 + 图2 + ... + 空行 + 装饰
  const parts = [];
  if (leadingDeco.length) parts.push(leadingDeco.join("\n"));
  parts.push(EMPTY_LINE_HTML);
  images.forEach((img, idx) => {
    const deco = decorations[idx + 1];
    parts.push(img, `${EMPTY_LINE_HTML}${deco ? `\n${deco}` : ""}`);
  });
  if (trailingDeco.length) parts.push(trailingDeco.join("\n"));
  const skeletonHtml = `<section style="${containerStyle}">\n${parts.join("\n")}\n</section>`;

  // 文本段包一层同款容器样式，便于单独粘贴时样式与骨架一致；装饰段留空占位
  const segments = gapHtml.map((g, i) => (g && !decorations[i] ? `<section style="${containerStyle}">\n${g}\n</section>` : ""));

  return { skeletonHtml, segments, imageCount: images.length, containerStyle, movedDecorations };
}

// 单页粘贴台：所有文本段按顺序渲染在一页里，每段一个「复制本段」按钮。
// 存在的理由：分段产物曾是裸 .html 文件，用户双击后由系统默认程序打开，
// 关联到代码编辑器时看到的是 HTML 源码。单页 + 按钮把「在浏览器打开、一键复制富文本」固定下来。
export function segmentIndexDocument({ segments, imageCount, title, mediaId }) {
  const blocks = [];
  segments.forEach((seg, i) => {
    if (!seg) return;
    const label = `段${String(i + 1).padStart(2, "0")}`;
    blocks.push(`<section class="seg" id="seg-${i + 1}">
  <div class="seg-head"><span>${label} · ${segmentPosition(i, imageCount)} · 正文 ${textLength(seg)} 字</span><button type="button" onclick="copySeg('seg-${i + 1}', this)">复制本段</button></div>
  <div class="seg-body">${seg}</div>
</section>`);
  });

  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<title>分段粘贴台 · ${escapeHtml(title)}</title>
<style>
  :root { color-scheme: light; }
  body { margin: 0; padding: 28px 20px 60px; background: #f5f6f8; color: #222;
         font: 14px/1.7 -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif; }
  .wrap { max-width: 760px; margin: 0 auto; }
  .tip { background: #fff7e6; border: 1px solid #f0d9a8; border-radius: 10px; padding: 14px 18px; margin-bottom: 22px; }
  .tip h1 { font-size: 17px; margin: 0 0 8px; }
  .tip ol { margin: 8px 0 0; padding-left: 20px; }
  .tip li { margin: 2px 0; }
  .meta { color: #666; font-size: 12px; margin-top: 10px; }
  .seg { background: #fff; border: 1px solid #dfe2e8; border-radius: 10px; margin: 18px 0; overflow: hidden; }
  .seg-head { display: flex; align-items: center; justify-content: space-between; gap: 12px;
              background: #eef1f6; border-bottom: 1px solid #dfe2e8; padding: 8px 14px; }
  .seg-head span { color: #4a5568; font-size: 12px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
  .seg-head button { border: 1px solid #2a6ff0; background: #2a6ff0; color: #fff; border-radius: 6px;
                     padding: 4px 12px; font-size: 12px; cursor: pointer; }
  .seg-head button.ok { background: #1fc8c8; border-color: #1fc8c8; }
  .seg-body { padding: 16px 18px; }
  .seg-body > section { margin: 0; }
  .empty { color: #999; font-size: 12px; }
</style>
</head>
<body>
<div class="wrap">
  <div class="tip">
    <h1>这是富文本粘贴台，必须用浏览器打开</h1>
    <p>如果你看到的是 HTML 标签代码，说明这个文件被代码编辑器/文本编辑器打开了：请在浏览器里打开本页（或把文件拖进浏览器窗口）再操作。</p>
    <ol>
      <li>回到公众号后台该草稿，把光标点到对应的空行。</li>
      <li>在本页点该段右上角的「复制本段」。</li>
      <li>回到草稿粘贴。按顺序逐段做完。</li>
    </ol>
    <p class="empty">空段不在这里显示（两张图之间没有正文），无需粘贴。</p>
    <div class="meta">标题：${escapeHtml(title)}　图片：${imageCount} 张　非空文本段：${blocks.length} 段${
      segments.length > blocks.length ? `（另有 ${segments.length - blocks.length} 个空段跳过）` : ""
    }　草稿：${mediaId ? `media_id ${escapeHtml(mediaId)}` : "预检预览，未建草稿"}</div>
  </div>
${blocks.join("\n")}
</div>
<script>
async function copySeg(id, btn) {
  const body = document.querySelector('#' + id + ' .seg-body');
  if (!body) return;
  const html = body.innerHTML;
  const text = body.innerText;
  const done = () => {
    btn.textContent = '已复制';
    btn.classList.add('ok');
    setTimeout(() => { btn.textContent = '复制本段'; btn.classList.remove('ok'); }, 1600);
  };
  // 兜底：无法写剪贴板时，选中该段正文，让用户按 ⌘C
  const fallback = () => {
    try {
      const range = document.createRange();
      range.selectNodeContents(body);
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
      document.execCommand('copy');
      done();
    } catch (e) {
      btn.textContent = '请手动选中本段复制';
    }
  };
  try {
    if (navigator.clipboard && window.ClipboardItem) {
      await navigator.clipboard.write([new ClipboardItem({
        'text/html': new Blob([html], { type: 'text/html' }),
        'text/plain': new Blob([text], { type: 'text/plain' })
      })]);
      done();
    } else {
      fallback();
    }
  } catch (e) {
    fallback();
  }
}
</script>
</body>
</html>
`;
}

// 纯文本兜底：把文本段转成「块与块之间空一行」的纯文本。
// 会丢粗体、斜体金句、段落间距和装饰贴图，只保证文字；仅在浏览器富文本复制不可用时使用。
export function segmentText(innerHtml) {
  const $ = cheerio.load(innerHtml, null, false);
  const blocks = [];
  $("p, h1, h2, h3, h4, h5, h6, li, blockquote, pre").each((_, el) => {
    const text = $(el).text().replace(/[ \t]+/g, " ").trim();
    if (text) blocks.push(text);
  });
  if (!blocks.length) {
    const text = $.root().text().replace(/[ \t]+/g, " ").trim();
    if (text) blocks.push(text);
  }
  return `${blocks.join("\n\n")}\n`;
}