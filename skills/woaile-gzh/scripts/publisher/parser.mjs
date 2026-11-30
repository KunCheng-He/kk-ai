import fs from "node:fs";
import path from "node:path";
import { parse as parseYaml } from "yaml";

function escapeRegExp(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function parseFrontmatter(content) {
  const match = content.match(/^---\s*\n(.*?)\n---\s*\n/s);
  if (!match) return [{}, content];
  let frontmatter = {};
  try {
    frontmatter = parseYaml(match[1]) ?? {};
  } catch {
    frontmatter = {};
  }
  return [frontmatter, content.slice(match[0].length)];
}

export function extractTitle(body) {
  const match = body.match(/^#\s+(.+)$/m);
  return match ? match[1].trim() : "";
}

export function extractDigest(body, maxLen = 120) {
  let text = body
    .replace(/^#+\s+.+$/gm, "")
    .replace(/!\[.*?\]\(.*?\)/g, "")
    .replace(/\[.*?\]\(.*?\)/g, "")
    .trim();
  let firstPara = "";
  for (const line of text.split("\n")) {
    const trimmed = line.trim();
    if (trimmed && !trimmed.startsWith("#")) {
      firstPara = trimmed;
      break;
    }
  }
  if (firstPara.length > maxLen) firstPara = firstPara.slice(0, maxLen) + "...";
  return firstPara;
}

export function extractImages(body) {
  const images = [];
  const pattern = /!\[.*?\]\((.*?)\)/g;
  let match;
  let i = 0;
  while ((match = pattern.exec(body)) !== null) {
    const original = match[1];
    images.push({
      index: i,
      original,
      placeholder: `__WECHAT_IMG_PLACEHOLDER_${i}__`,
      wechat_url: "",
      is_local: !original.startsWith("http://") && !original.startsWith("https://"),
    });
    i++;
  }
  return images;
}

export function resolveImagePath(imagePath, sourceFile) {
  if (imagePath.startsWith("http://") || imagePath.startsWith("https://")) return imagePath;
  if (sourceFile) {
    const resolved = path.join(path.dirname(sourceFile), imagePath);
    if (fs.existsSync(resolved)) return resolved;
  }
  if (fs.existsSync(imagePath)) return imagePath;
  return imagePath;
}

export function parseMarkdown(filePath) {
  if (!fs.existsSync(filePath)) throw new Error(`文件不存在: ${filePath}`);
  const content = fs.readFileSync(filePath, "utf8");
  const [frontmatter, bodyRaw] = parseFrontmatter(content);

  const metadata = {
    title: frontmatter.title || extractTitle(bodyRaw),
    author: frontmatter.author ?? "",
    digest: frontmatter.digest || extractDigest(bodyRaw),
    cover: frontmatter.cover ?? "",
    theme: frontmatter.theme ?? "ai-bubble",
  };

  let body = bodyRaw;
  const images = extractImages(bodyRaw);
  for (const img of images) {
    if (img.is_local) {
      // 先把正文里的相对路径换成占位符，再解析真实路径
      body = body.replace(
        new RegExp(`!\\[([^\\]]*)\\]\\(${escapeRegExp(img.original)}\\)`, "g"),
        `![$1](${img.placeholder})`,
      );
      img.original = resolveImagePath(img.original, filePath);
    }
  }

  return { metadata, body, images, source_file: filePath };
}