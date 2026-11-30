// SVG 贴图素材库（只保留转换器与主题实际引用的贴图）

const STICKERS = {
  star: {
    svg: `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
            <path d="M12 2L14.09 8.26L21 9.27L16.5 14.14L17.82 21.02L12 17.77L6.18 21.02L7.5 14.14L3 9.27L9.91 8.26L12 2Z" fill="currentColor"/>
        </svg>`,
    default_color: "#FFD700",
  },
  heart: {
    svg: `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
            <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" fill="currentColor"/>
        </svg>`,
    default_color: "#FF6B6B",
  },
  sparkle: {
    svg: `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
            <path d="M12 2L13.5 9H12V2ZM12 22V15H13.5L12 22ZM2 12L9 13.5V12H2ZM22 12H15V13.5L22 12Z" fill="currentColor"/>
            <circle cx="12" cy="12" r="3" fill="currentColor"/>
        </svg>`,
    default_color: "#FFD93D",
  },
  flower: {
    svg: `<svg width="32" height="32" viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg">
            <circle cx="16" cy="16" r="4" fill="currentColor"/>
            <ellipse cx="16" cy="6" rx="4" ry="6" fill="currentColor" opacity="0.8"/>
            <ellipse cx="16" cy="26" rx="4" ry="6" fill="currentColor" opacity="0.8"/>
            <ellipse cx="6" cy="16" rx="6" ry="4" fill="currentColor" opacity="0.8"/>
            <ellipse cx="26" cy="16" rx="6" ry="4" fill="currentColor" opacity="0.8"/>
        </svg>`,
    default_color: "#FF9A9E",
  },
  leaf: {
    svg: `<svg width="28" height="28" viewBox="0 0 28 28" fill="none" xmlns="http://www.w3.org/2000/svg">
            <path d="M14 2C14 2 24 8 24 16C24 22 19 26 14 26C9 26 4 22 4 16C4 8 14 2 14 2Z" fill="currentColor"/>
            <path d="M14 26V10" stroke="white" stroke-width="2" stroke-linecap="round"/>
        </svg>`,
    default_color: "#7BC4A0",
  },
  arrow_right: {
    svg: `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
            <path d="M12 4L10.59 5.41L16.17 11H4V13H16.17L10.59 18.59L12 20L20 12L12 4Z" fill="currentColor"/>
        </svg>`,
    default_color: "#666666",
  },
  tag: {
    svg: `<svg width="28" height="28" viewBox="0 0 28 28" fill="none" xmlns="http://www.w3.org/2000/svg">
            <path d="M4 4L4 12L14 24L24 14L12 4H4Z" fill="currentColor"/>
            <circle cx="8" cy="8" r="2" fill="white"/>
        </svg>`,
    default_color: "#E8836B",
  },
  bookmark: {
    svg: `<svg width="24" height="28" viewBox="0 0 24 28" fill="none" xmlns="http://www.w3.org/2000/svg">
            <path d="M4 2H20V26L12 20L4 26V2Z" fill="currentColor"/>
        </svg>`,
    default_color: "#F0C96E",
  },
  flag: {
    svg: `<svg width="28" height="28" viewBox="0 0 28 28" fill="none" xmlns="http://www.w3.org/2000/svg">
            <path d="M6 4V24" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
            <path d="M6 6H22L18 12L22 18H6" fill="currentColor"/>
        </svg>`,
    default_color: "#7BC4A0",
  },
  crown: {
    svg: `<svg width="32" height="28" viewBox="0 0 32 28" fill="none" xmlns="http://www.w3.org/2000/svg">
            <path d="M4 20L8 8L16 16L24 8L28 20H4Z" fill="currentColor"/>
            <circle cx="8" cy="6" r="2" fill="currentColor"/>
            <circle cx="16" cy="6" r="2" fill="currentColor"/>
            <circle cx="24" cy="6" r="2" fill="currentColor"/>
            <rect x="4" y="20" width="24" height="4" fill="currentColor" opacity="0.6"/>
        </svg>`,
    default_color: "#FFD700",
  },
  lightning: {
    svg: `<svg width="24" height="32" viewBox="0 0 24 32" fill="none" xmlns="http://www.w3.org/2000/svg">
            <path d="M13 2L3 16H11L9 30L19 14H11L13 2Z" fill="currentColor"/>
        </svg>`,
    default_color: "#FFD93D",
  },
  gift: {
    svg: `<svg width="28" height="28" viewBox="0 0 28 28" fill="none" xmlns="http://www.w3.org/2000/svg">
            <rect x="4" y="10" width="20" height="14" fill="currentColor"/>
            <rect x="12" y="10" width="4" height="14" fill="white" opacity="0.3"/>
            <path d="M14 10C14 10 18 6 18 4C18 2 16 2 14 4C12 2 10 2 10 4C10 6 14 10 14 10Z" fill="currentColor" opacity="0.7"/>
        </svg>`,
    default_color: "#E74C3C",
  },
  music_note: {
    svg: `<svg width="28" height="32" viewBox="0 0 28 32" fill="none" xmlns="http://www.w3.org/2000/svg">
            <path d="M10 26C10 28.2091 8.20914 30 6 30C3.79086 30 2 28.2091 2 26C2 23.7909 3.79086 22 6 22C8.20914 22 10 23.7909 10 26Z" fill="currentColor"/>
            <path d="M26 22C26 24.2091 24.2091 26 22 26C19.7909 26 18 24.2091 18 22C18 19.7909 19.7909 18 22 18C24.2091 18 26 19.7909 26 22Z" fill="currentColor"/>
            <path d="M10 26V6L26 2V22" stroke="currentColor" stroke-width="3" fill="none"/>
        </svg>`,
    default_color: "#9B59B6",
  },
  ribbon: {
    svg: `<svg width="40" height="32" viewBox="0 0 40 32" fill="none" xmlns="http://www.w3.org/2000/svg">
            <path d="M20 4L24 12H16L20 4Z" fill="currentColor"/>
            <path d="M8 12L20 12L16 28L8 12Z" fill="currentColor" opacity="0.8"/>
            <path d="M32 12L20 12L24 28L32 12Z" fill="currentColor" opacity="0.8"/>
        </svg>`,
    default_color: "#E8836B",
  },
  diamond: {
    svg: `<svg width="28" height="28" viewBox="0 0 28 28" fill="none" xmlns="http://www.w3.org/2000/svg">
            <rect x="14" y="2" width="16" height="16" transform="rotate(45 14 14)" fill="currentColor"/>
        </svg>`,
    default_color: "#3498DB",
  },
  chat_bubble: {
    svg: `<svg width="24" height="24" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
            <path fill="currentColor" fill-rule="evenodd" clip-rule="evenodd" d="M3.463 15.642a.4.4 0 0 0-.039-.24a18 18 0 0 1-.642-1.561c-.18-.517-.38-1.2-.407-1.862c-.2-5.056 4.019-9.076 9.09-9.277s9.595 3.471 9.796 8.527s-4.019 9.076-9.09 9.277a10 10 0 0 1-2.854-.296l-2.769 1.138c-1.992.818-4.087-.925-3.645-3.033zm1.958.411a2.4 2.4 0 0 0-.181-1.49c-.39-.844-.838-1.95-.866-2.663c-.152-3.813 3.058-7.036 7.17-7.2c4.111-.163 7.567 2.796 7.718 6.609c.152 3.813-3.058 7.036-7.17 7.2a8 8 0 0 1-2.558-.313a.97.97 0 0 0-.643.027l-3.103 1.275a.683.683 0 0 1-.928-.772l.56-2.673Z"/>
        </svg>`,
    default_color: "#2d3773",
  },
};

export function getStickerHtml(stickerId, color = null, size = 24, position = "inline", margin = "0 4px") {
  const sticker = STICKERS[stickerId];
  if (!sticker) return "";
  const stickerColor = color || sticker.default_color || "#666666";

  let svg = sticker.svg
    .replaceAll('fill="currentColor"', `fill="${stickerColor}"`)
    .replaceAll('stroke="currentColor"', `stroke="${stickerColor}"`);
  for (const dim of [24, 28, 32, 40]) {
    svg = svg.replaceAll(`width="${dim}"`, `width="${size}"`).replaceAll(`height="${dim}"`, `height="${size}"`);
  }
  // 移除换行与多余空格，避免 Markdown 转换器插入 <br/>
  svg = svg.split(/\s+/).join(" ");

  if (position === "block") {
    // 用 <section> 而非 <div>：微信后台编辑器会剥离 div 的 text-align 等内联样式
    return `<section style="text-align: center; margin: ${margin};">${svg}</section>`;
  }
  if (position === "absolute") {
    return `<span style="position: absolute; display: inline-block; margin: ${margin};">${svg}</span>`;
  }
  return `<span style="display: inline-block; vertical-align: middle; margin: ${margin};">${svg}</span>`;
}

export function getSectionDivider(color = "#7BC4A0") {
  const leafLeft = getStickerHtml("leaf", color, 20);
  const leafRight = getStickerHtml("leaf", color, 20);
  return `<section style="text-align: center; margin: 20px 0; opacity: 0.6;">${leafLeft}<span style="margin: 0 10px; color: ${color}; font-size: 14px;">✦ ✦ ✦</span>${leafRight}</section>`;
}