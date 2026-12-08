import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parse as parseYaml } from "yaml";
import { getStickerHtml, getSectionDivider } from "./stickers.mjs";

const THEMES_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "themes", "css");

// 公众号网页编辑器中的可编辑空行，用于在装饰贴图前后留出光标可定位的位置
export const EMPTY_LINE_HTML = "<section><br/></section>";

function loadThemeMeta(themeName) {
  const yamlPath = path.join(THEMES_DIR, `${themeName}.yaml`);
  if (!fs.existsSync(yamlPath)) return {};
  return parseYaml(fs.readFileSync(yamlPath, "utf8")) ?? {};
}

export function listThemes() {
  const themes = {};
  const files = fs.readdirSync(THEMES_DIR).filter((f) => f.endsWith(".css")).sort();
  for (const file of files) {
    const name = file.replace(/\.css$/, "");
    const meta = loadThemeMeta(name);
    themes[name] = meta.description ?? name;
  }
  return themes;
}

function parseDecls(block) {
  const styles = {};
  for (const prop of block.split(";")) {
    const trimmed = prop.trim();
    const idx = trimmed.indexOf(":");
    if (idx > 0) styles[trimmed.slice(0, idx).trim()] = trimmed.slice(idx + 1).trim();
  }
  return styles;
}

export function getTheme(themeName) {
  const available = listThemes();
  if (!(themeName in available)) {
    throw new Error(`未知主题: ${themeName}，可用主题: ${Object.keys(available).join(", ")}`);
  }
  const meta = loadThemeMeta(themeName);
  const cssPath = path.join(THEMES_DIR, `${themeName}.css`);
  if (!fs.existsSync(cssPath)) throw new Error(`主题 CSS 文件不存在: ${cssPath}`);
  const css = fs.readFileSync(cssPath, "utf8");

  const card = { enabled: false, styles: {} };
  if (meta.card?.enabled) {
    card.enabled = true;
    for (const key of ["max-width", "margin", "padding", "background-color", "border-radius", "border", "box-shadow"]) {
      if (key in meta.card) card.styles[key] = meta.card[key];
    }
  }

  const sticker = {
    top_decoration: meta.sticker?.top_decoration ?? null,
    top_decoration_color: meta.sticker?.top_decoration_color ?? null,
    top_decoration_size: meta.sticker?.top_decoration_size ?? 32,
    bottom_divider: meta.sticker?.bottom_divider ?? false,
    bottom_divider_color: meta.sticker?.bottom_divider_color ?? null,
  };

  const h2Bubble = { enabled: false, border_color: "#2d3773", text_color: "#2d3773", tail_position: "left" };
  if (meta.h2_bubble?.enabled) {
    h2Bubble.enabled = true;
    h2Bubble.border_color = meta.h2_bubble.border_color ?? "#2d3773";
    h2Bubble.text_color = meta.h2_bubble.text_color ?? "#2d3773";
    h2Bubble.tail_position = meta.h2_bubble.tail_position ?? "left";
  }

  function extractContainerStyles() {
    const match = css.match(/\.article-content\s*\{([^}]+)\}/s);
    return match ? parseDecls(match[1]) : {};
  }

  function wrapContent(innerHtml, containerStyleStr = "") {
    const parts = [];
    if (sticker.top_decoration) {
      const color = sticker.top_decoration_color || "#999";
      parts.push(EMPTY_LINE_HTML);
      parts.push(getStickerHtml(sticker.top_decoration, color, sticker.top_decoration_size, "block", "10px auto"));
    }
    if (card.enabled) {
      const cardStyleStr = Object.entries(card.styles).map(([k, v]) => `${k}: ${v}`).join("; ");
      parts.push(`<section style="${cardStyleStr}">`, innerHtml, "</section>");
    } else {
      parts.push(innerHtml);
    }
    if (sticker.bottom_divider) {
      const color = sticker.bottom_divider_color || "#999";
      parts.push(EMPTY_LINE_HTML, getSectionDivider(color), EMPTY_LINE_HTML);
    }
    return `<section style="${containerStyleStr}">\n${parts.join("\n")}\n</section>`;
  }

  return {
    name: meta.name ?? themeName,
    description: meta.description ?? themeName,
    css,
    card,
    sticker,
    h2Bubble,
    extractContainerStyles,
    wrapContent,
  };
}