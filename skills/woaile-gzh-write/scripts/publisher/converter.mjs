import MarkdownIt from "markdown-it";
import markdownItAttrs from "markdown-it-attrs";
import juice from "juice";
import * as cheerio from "cheerio";
import { getTheme } from "./theme.mjs";
import { getStickerHtml, getSectionDivider } from "./stickers.mjs";

const STICKER_PATTERNS = {
  ":star:": "star",
  ":heart:": "heart",
  ":sparkle:": "sparkle",
  ":flower:": "flower",
  ":leaf:": "leaf",
  ":arrow:": "arrow_right",
  ":tag:": "tag",
  ":bookmark:": "bookmark",
  ":flag:": "flag",
  ":crown:": "crown",
  ":lightning:": "lightning",
  ":gift:": "gift",
  ":music:": "music_note",
  ":ribbon:": "ribbon",
  ":diamond:": "diamond",
  "::divider::": "__divider__",
};

// ---------- 内联样式工具 ----------

// 按 ';' 切分但忽略引号内的分隔符（主题字体栈含引号，如 "PingFang SC"）
function splitStyleSafe(styleStr) {
  const parts = [];
  let buf = "";
  let quote = null;
  for (const ch of styleStr) {
    if (quote) {
      buf += ch;
      if (ch === quote) quote = null;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
      buf += ch;
    } else if (ch === ";") {
      parts.push(buf);
      buf = "";
    } else {
      buf += ch;
    }
  }
  parts.push(buf);
  return parts;
}

function parseStyles(styleStr) {
  const styles = {};
  if (!styleStr) return styles;
  for (const part of splitStyleSafe(styleStr)) {
    const trimmed = part.trim();
    const idx = trimmed.indexOf(":");
    if (idx > 0) styles[trimmed.slice(0, idx).trim()] = trimmed.slice(idx + 1).trim();
  }
  return styles;
}

function styleString(styles) {
  return Object.entries(styles).map(([k, v]) => `${k}: ${v}`).join("; ");
}

function setCellStyle($cell, prop, value) {
  const styles = parseStyles($cell.attr("style") || "");
  styles[prop] = value;
  $cell.attr("style", styleString(styles));
}

function hexToRgba(hexColor, alpha) {
  let h = hexColor.replace(/^#/, "");
  if (h.length === 3) h = h.split("").map((c) => c + c).join("");
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function pxValue(value) {
  const match = (value || "").match(/^(\d+)px/);
  return match ? parseInt(match[1], 10) : null;
}

function increasePadding(padding, amount) {
  const match = padding.match(/^(\d+)(px|em|rem)/);
  if (match) return `${parseInt(match[1], 10) + amount}${match[2]}`;
  return padding;
}

function preserveIndentation(line) {
  const stripped = line.replace(/^ +/, "");
  const leadingCount = line.length - stripped.length;
  return "\u00a0".repeat(leadingCount) + stripped.replaceAll("\t", "\u00a0\u00a0\u00a0\u00a0");
}

function extractBaseStyles(containerStyleStr) {
  const BASE_PROPS = ["line-height", "color", "letter-spacing"];
  const styles = parseStyles(containerStyleStr);
  return Object.fromEntries(Object.entries(styles).filter(([k]) => BASE_PROPS.includes(k)));
}

function stripItemWhitespace($, $item) {
  const children = $item.contents().toArray();
  if (!children.length) return;
  const first = children[0];
  if (first.type === "text") first.data = first.data.replace(/^[ \n\t]+/, "");
  if (children.length > 1) {
    const last = children[children.length - 1];
    if (last.type === "text") {
      const stripped = last.data.replace(/[ \n\t]+$/, "");
      if (stripped) last.data = stripped;
      else $(last).remove();
    }
    const second = children[1];
    if (second && second.type === "text" && !second.data.trim()) {
      $(second).remove();
    }
  }
}

export class MarkdownConverter {
  constructor(themeName = "ai-bubble") {
    this.theme = getTheme(themeName);
    this.hasTables = false;
    this.hasCodeBlocks = false;
    this._primaryColor = this._extractPrimaryColor();
    this._secondaryColor = this._extractSecondaryColor();
  }

  _extractPrimaryColor() {
    for (const line of this.theme.css.split("\n")) {
      if (line.includes("color:") && line.includes(".article-content h")) {
        const match = line.match(/color:\s*(#[0-9a-fA-F]{3,8})/);
        if (match) return match[1];
      }
    }
    return "#333333";
  }

  _extractSecondaryColor() {
    const match = this.theme.css.match(/\.article-content\s+strong\s*\{[^}]*color:\s*(#[0-9a-fA-F]{3,8})/s);
    return match ? match[1] : this._primaryColor;
  }

  convert(article) {
    const md = new MarkdownIt({ html: true, breaks: true }).use(markdownItAttrs);
    const body = this._replaceStickers(article.body);
    const rawHtml = md.render(body);

    const $raw = cheerio.load(rawHtml, null, false);
    this._hoistListClasses($raw);
    this.hasTables = $raw("table").length > 0;
    this.hasCodeBlocks = $raw("pre").length > 0;

    const { innerHtml, containerStyleStr } = this._applyCss(`<div class="article-content">${$raw.html()}</div>`);
    const finalHtml = this.theme.wrapContent(innerHtml, containerStyleStr);
    // 转换器不做长度拦截：content 2 万字符分流在 prepare（main.mjs）按最终 HTML 长度决定。
    return { html: finalHtml, hasTables: this.hasTables, hasCodeBlocks: this.hasCodeBlocks };
  }

  _replaceStickers(body) {
    let result = body;
    for (const [pattern, stickerId] of Object.entries(STICKER_PATTERNS)) {
      if (stickerId === "__divider__") {
        result = result.split(pattern).join(getSectionDivider(this._secondaryColor));
      } else {
        result = result.split(pattern).join(getStickerHtml(stickerId, this._primaryColor, 18));
      }
    }
    return result;
  }

  // attr_list 把列表后的 {: .class} 挂到最后一个 li 上；只有一个 li 带类时移到列表本身
  _hoistListClasses($) {
    for (const listEl of $("ul, ol").toArray()) {
      const $list = $(listEl);
      const classified = $list.children("li").toArray().filter((li) => $(li).attr("class"));
      if (classified.length === 1) {
        const $li = $(classified[0]);
        const classes = ($li.attr("class") || "").split(/\s+/).filter(Boolean);
        const existing = ($list.attr("class") || "").split(/\s+/).filter(Boolean);
        $list.attr("class", [...existing, ...classes].join(" "));
        $li.removeAttr("class");
      }
    }
  }

  _applyCss(htmlWithClass) {
    const inlined = juice(htmlWithClass, {
      extraCss: this.theme.css,
      removeStyleTags: true,
      preserveImportant: true,
    });
    const $in = cheerio.load(inlined, null, false);
    let $div = $in("div.article-content").first();
    if (!$div.length) $div = $in("div").first();

    let containerStyleStr = $div.attr("style") || "";
    const inner = $div.html() ?? "";

    const $ = cheerio.load(inner, null, false);
    this._cleanupAttributes($);
    const baseStyles = extractBaseStyles(containerStyleStr);
    this._wechatSafeLists($, baseStyles);
    this._wechatSafeCodeBlocks($);
    this._wechatSafeTables($);
    this._injectH2Bubble($);

    if (!containerStyleStr) {
      containerStyleStr = styleString(this.theme.extractContainerStyles());
    }
    return { innerHtml: $.html(), containerStyleStr };
  }

  _cleanupAttributes($) {
    $("[id]").removeAttr("id");
    $("[class]").removeAttr("class");
  }

  // ---------- 列表 → section（微信编辑器会剥离 ul/ol/li 内联样式） ----------

  _wechatSafeLists($, baseStyles = {}) {
    const LIST_PROPS = ["list-style-type", "list-style-position", "list-style-image", "display"];
    const INHERITED_PROPS = ["font-size", "line-height", "font-family", "letter-spacing", "text-align"];
    for (;;) {
      const lists = $("ul, ol").toArray();
      if (!lists.length) break;
      let processedAny = false;
      for (const listEl of lists) {
        if ($(listEl).find("ul, ol").length === 0) {
          this._convertSingleList($, $(listEl), baseStyles, LIST_PROPS, INHERITED_PROPS);
          processedAny = true;
        }
      }
      if (!processedAny) {
        for (const listEl of $("ul, ol").toArray()) {
          this._convertSingleList($, $(listEl), baseStyles, LIST_PROPS, INHERITED_PROPS);
        }
        break;
      }
    }
  }

  _convertSingleList($, $list, baseStyles, LIST_PROPS, INHERITED_PROPS) {
    const isOrdered = $list[0].tagName === "ol";
    const $parent = $list.parent();
    const isNested = $parent.length > 0 && $parent[0].tagName === "li";
    const listStyles = parseStyles($list.attr("style") || "");

    const containerStyle = {};
    for (const [prop, val] of Object.entries(listStyles)) {
      if (!LIST_PROPS.includes(prop) && prop !== "padding-left" && prop !== "padding") containerStyle[prop] = val;
    }
    if (!Object.keys(containerStyle).some((k) => k.startsWith("margin"))) containerStyle.margin = "10px 0";
    const $container = $("<section>").attr("style", styleString(containerStyle));

    let paddingLeft = listStyles["padding-left"] || "25px";
    if (listStyles.padding) {
      const parts = listStyles.padding.split(/\s+/);
      if (parts.length === 4) paddingLeft = parts[3];
      else if (parts.length === 2) paddingLeft = parts[1];
    }
    if (isNested) paddingLeft = increasePadding(paddingLeft, 20);

    const inheritedFromList = {};
    for (const prop of INHERITED_PROPS) {
      if (listStyles[prop] && !(prop in containerStyle)) inheritedFromList[prop] = listStyles[prop];
    }

    let itemNum = parseInt($list.attr("start"), 10) || 1;
    for (const liEl of $list.children("li").toArray()) {
      const $li = $(liEl);
      const liStyles = parseStyles($li.attr("style") || "");

      const itemStyle = {};
      for (const [prop, val] of Object.entries(baseStyles)) {
        if (INHERITED_PROPS.includes(prop) && !(prop in liStyles)) itemStyle[prop] = val;
      }
      for (const [prop, val] of Object.entries(inheritedFromList)) {
        if (!(prop in liStyles)) itemStyle[prop] = val;
      }
      for (const [prop, val] of Object.entries(liStyles)) {
        if (!LIST_PROPS.includes(prop)) itemStyle[prop] = val;
      }
      if (!Object.keys(itemStyle).some((k) => k.startsWith("margin"))) itemStyle.margin = "5px 0";
      itemStyle["padding-left"] = paddingLeft;
      itemStyle["text-indent"] = `-${paddingLeft}`;
      // 微信编辑器对无显式对齐的块默认两端对齐，会撑开多行列表项词间距
      if (!itemStyle["text-align"]) itemStyle["text-align"] = "left";
      const $item = $("<section>").attr("style", styleString(itemStyle));

      $li.find("p").each((_, p) => {
        $(p).replaceWith($(p).contents());
      });

      $item.append(isOrdered ? `${itemNum}. ` : "• ");
      $item.append($li.contents());
      stripItemWhitespace($, $item);

      $container.append($item);
      if (isOrdered) itemNum++;
    }
    $list.replaceWith($container);
  }

  // ---------- 代码块 → 逐行 section（微信会剥离 white-space:pre-wrap） ----------

  _wechatSafeCodeBlocks($) {
    for (const preEl of $("pre").toArray()) {
      const $pre = $(preEl);
      const $code = $pre.find("code").first();
      const codeText = $code.length ? $code.text() : $pre.text();
      const codeStyles = $code.length ? parseStyles($code.attr("style") || "") : {};
      const preStyles = parseStyles($pre.attr("style") || "");

      const merged = { ...preStyles };
      for (const prop of ["background-color", "border-radius", "font-family", "font-size", "color"]) {
        if (codeStyles[prop] && !merged[prop]) merged[prop] = codeStyles[prop];
      }
      if (!merged.padding) merged.padding = "15px";
      const $container = $("<section>").attr("style", styleString(merged));

      const lineStyles = {};
      lineStyles["line-height"] = merged["line-height"] || "1.6";
      lineStyles["white-space"] = "nowrap";
      if (!lineStyles["text-align"]) lineStyles["text-align"] = "left";
      const lineStyleStr = styleString(lineStyles);

      const lines = codeText.split("\n");
      if (lines.length && lines[lines.length - 1] === "") lines.pop();
      for (const line of lines) {
        let safe = preserveIndentation(line);
        if (safe === "") safe = "\u00a0";
        $container.append($("<section>").attr("style", lineStyleStr).text(safe));
      }
      $pre.replaceWith($container);
    }
  }

  // ---------- 表格 → section 网格（微信编辑器会规范化外来 table） ----------

  _wechatSafeTables($) {
    for (const tableEl of $("table").toArray()) {
      const $table = $(tableEl);
      const tableStyles = parseStyles($table.attr("style") || "");
      const radius = tableStyles["border-radius"];

      const gridStyles = {
        display: "table",
        width: tableStyles.width || "100%",
        "border-collapse": "separate",
        "border-spacing": "0",
      };
      if (radius) gridStyles.margin = "0";
      else if (tableStyles.margin) gridStyles.margin = tableStyles.margin;
      const $grid = $("<section>").attr("style", styleString(gridStyles));

      const borderMatch = (tableStyles.border || "").match(/#[0-9a-fA-F]{3,8}/);
      const zebra = borderMatch ? hexToRgba(borderMatch[0], 0.06) : "rgba(0, 0, 0, 0.04)";
      const radiusPx = pxValue(tableStyles["border-radius"]);
      const borderWidth = pxValue(tableStyles.border) ?? 0;
      const innerRadius = radiusPx === null ? "0" : `${Math.max(0, radiusPx - borderWidth)}px`;

      let bodyRowNum = 0;
      let lastBodyCells = null;
      for (const trEl of $table.find("tr").toArray()) {
        const $tr = $(trEl);
        const cells = $tr.children("th, td").toArray();
        if (!cells.length) continue;
        const isHeader = $tr.find("th").length > 0;
        const $row = $("<section>").attr("style", "display: table-row");
        const newCells = [];
        for (const cellEl of cells) {
          const cellStyles = parseStyles($(cellEl).attr("style") || "");
          const $cellSec = $("<section>").attr("style", styleString({ display: "table-cell", ...cellStyles }));
          $cellSec.append($(cellEl).contents());
          $row.append($cellSec);
          newCells.push($cellSec);
        }
        $grid.append($row);

        if (!radius) continue;
        if (isHeader) {
          setCellStyle(newCells[0], "border-top-left-radius", innerRadius);
          setCellStyle(newCells[newCells.length - 1], "border-top-right-radius", innerRadius);
        } else {
          bodyRowNum++;
          if (bodyRowNum % 2 === 0) {
            for (const $cellSec of newCells) setCellStyle($cellSec, "background-color", zebra);
          }
          lastBodyCells = newCells;
        }
      }

      if (radius && lastBodyCells) {
        for (const $cellSec of lastBodyCells) {
          const styles = parseStyles($cellSec.attr("style") || "");
          delete styles["border-bottom"];
          $cellSec.attr("style", styleString(styles));
        }
        setCellStyle(lastBodyCells[0], "border-bottom-left-radius", innerRadius);
        setCellStyle(lastBodyCells[lastBodyCells.length - 1], "border-bottom-right-radius", innerRadius);
      }

      if (radius) {
        const wrapStyles = { margin: tableStyles.margin || "20px 0" };
        if (tableStyles.border) wrapStyles.border = tableStyles.border;
        wrapStyles["border-radius"] = radius;
        wrapStyles.overflow = "hidden";
        const $wrapper = $("<section>").attr("style", styleString(wrapStyles));
        $table.replaceWith($wrapper);
        $wrapper.append($grid);
      } else {
        $table.replaceWith($grid);
      }
    }
  }

  // ---------- h2 → 纯 CSS 对话气泡（微信剥离 position:*，不用 SVG 覆盖层） ----------

  _injectH2Bubble($) {
    const bubble = this.theme.h2Bubble;
    if (!bubble?.enabled) return;
    const border = bubble.border_color;
    const textColor = bubble.text_color;
    const tailPos = bubble.tail_position;

    const wrapStyle = "text-align: center; margin: 40px auto 30px;";
    const hookPath = "M30 1 C 28 11, 21 18, 11 19 C 5 20, 1.5 16.5, 4.5 11.5";
    const hookPathRight = "M4 1 C 6 11, 13 18, 23 19 C 29 20, 32.5 16.5, 29.5 11.5";
    const tailMargin = { left: "-4px auto 0 22px", center: "-4px auto 0", right: "-4px 22px 0 auto" }[tailPos] || "-4px auto 0";
    const tailPath = tailPos === "right" ? hookPathRight : hookPath;

    for (const h2El of $("h2").toArray()) {
      const $h2 = $(h2El);
      const h2Style =
        "display:inline-block; " +
        `color:${textColor}; ` +
        "padding:8px 20px 10px 16px; " +
        "text-align:center; margin:0; " +
        "box-sizing:border-box; vertical-align:top; " +
        `border:3px solid ${border}; border-radius:14px 20px 16px 22px;`;
      const existing = $h2.attr("style") || "";
      let cleaned = existing.replace(
        /(border[a-z\-]*:[^;]+;?|background[a-z\-]*:[^;]+;?|border-radius:[^;]+;?|display:[^;]+;?|text-align:[^;]+;?|color:[^;]+;?)/gi,
        "",
      );
      cleaned = cleaned.replace(/;;+/g, ";").replace(/^[;\s]+|[;\s]+$/g, "");
      $h2.attr("style", h2Style + (cleaned ? `; ${cleaned}` : ""));

      const $wrap = $("<section>").attr("style", wrapStyle);
      const $unit = $("<section>").attr("style", "display:inline-block; max-width:100%;");
      $h2.replaceWith($wrap);
      $unit.append($h2);

      const $tail = $("<span>").attr("style", `display:block; margin:${tailMargin}; width:34px; height:22px;`);
      $tail.append(
        `<svg width="34" height="22" viewBox="0 0 34 22" xmlns="http://www.w3.org/2000/svg"><path d="${tailPath}" fill="none" stroke="${border}" stroke-width="3" stroke-linecap="round"/></svg>`,
      );
      $unit.append($tail);
      $wrap.append($unit);
    }
  }
}

export function replaceImagePlaceholders(html, images) {
  let result = html;
  for (const img of images) {
    if (img.wechat_url) result = result.split(img.placeholder).join(img.wechat_url);
  }
  return result;
}

export function convertArticle(article, themeName = null) {
  const converter = new MarkdownConverter(themeName || article.metadata.theme);
  return converter.convert(article);
}