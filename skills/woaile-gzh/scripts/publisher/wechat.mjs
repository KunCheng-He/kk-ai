import fs from "node:fs";
import path from "node:path";
import { TokenCache } from "./config.mjs";

export class WechatAPIError extends Error {
  constructor(errcode, errmsg) {
    super(`[${errcode}] ${errmsg}`);
    this.errcode = errcode;
    this.errmsg = errmsg;
  }
}

// 40164 = 调用方公网 IP 不在白名单。家庭宽带 IP 经常变化，这是预期内的常见情况，
// 不是代码故障：把报错中的当前 IP 交给用户，请用户手动加白名单后重试。
function enrichErrmsg(errcode, errmsg) {
  if (errcode === 40164) {
    return `${errmsg}｜IP 白名单问题：请到公众号后台「设置与开发 → 开发接口管理 → 基本配置 → IP白名单」，把报错中的当前公网 IP 手动加入（家庭宽带 IP 不固定，此情况会反复出现）；完成后告知用户确认，再重做预检重发`;
  }
  return errmsg;
}

const BASE_URL = "https://api.weixin.qq.com/cgi-bin";

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const CRITICAL_CHUNKS = new Set(["IHDR", "PLTE", "IDAT", "IEND"]);
const MAX_CHUNK_SIZE = 50 * 1024 * 1024;

// 只保留 PNG 关键块，丢弃可能引起上传失败的辅助块
function cleanPng(data) {
  if (!data.subarray(0, 8).equals(PNG_SIGNATURE)) return data;
  const parts = [data.subarray(0, 8)];
  let pos = 8;
  while (pos + 12 <= data.length) {
    const length = data.readUInt32BE(pos);
    const chunkType = data.toString("ascii", pos + 4, pos + 8);
    if (length > MAX_CHUNK_SIZE) break;
    if (pos + 12 + length > data.length) break;
    if (CRITICAL_CHUNKS.has(chunkType)) parts.push(data.subarray(pos, pos + 12 + length));
    pos += 12 + length;
  }
  let cleaned = Buffer.concat(parts);
  const lastType = cleaned.length >= 12 ? cleaned.toString("ascii", cleaned.length - 8, cleaned.length - 4) : "";
  if (lastType !== "IEND") {
    cleaned = Buffer.concat([cleaned, Buffer.from([0, 0, 0, 0, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82])]);
  }
  return cleaned;
}

function readImage(filePath) {
  const data = fs.readFileSync(filePath);
  const ext = path.extname(filePath).toLowerCase();
  const filename = path.basename(filePath);
  if (ext === ".png") return [cleanPng(data), filename, "image/png"];
  if (ext === ".jpg" || ext === ".jpeg") return [data, filename, "image/jpeg"];
  return [data, filename, "application/octet-stream"];
}

export class WechatAPI {
  constructor(config) {
    this.config = config;
    this.tokenCache = new TokenCache(config.appid);
  }

  async _request(method, url, options = {}) {
    try {
      return await fetch(url, { method, ...options });
    } catch {
      throw new WechatAPIError(-1, "网络请求失败：无法连接微信 API（详情已脱敏，避免密钥泄漏）");
    }
  }

  async _json(resp) {
    try {
      return await resp.json();
    } catch {
      throw new WechatAPIError(-1, "微信 API 返回非 JSON 响应");
    }
  }

  async getAccessToken() {
    const cached = this.tokenCache.get();
    if (cached) return cached;
    const params = new URLSearchParams({
      grant_type: "client_credential",
      appid: this.config.appid,
      secret: this.config.secret,
    });
    const resp = await this._request("GET", `${BASE_URL}/token?${params}`);
    const data = await this._json(resp);
    if (data.errcode) throw new WechatAPIError(data.errcode, enrichErrmsg(data.errcode, data.errmsg || "获取 access_token 失败"));
    this.tokenCache.set(data.access_token, data.expires_in ?? 7200);
    return data.access_token;
  }

  // 正文图：media/uploadimg，返回可直接用于正文的 mmbiz URL，不占素材配额
  async uploadImage(filePath) {
    const token = await this.getAccessToken();
    const [data, filename, mime] = readImage(filePath);
    const form = new FormData();
    form.append("media", new Blob([data], { type: mime }), filename);
    const resp = await this._request("POST", `${BASE_URL}/media/uploadimg?access_token=${encodeURIComponent(token)}`, { body: form });
    const result = await this._json(resp);
    if (result.errcode) throw new WechatAPIError(result.errcode, enrichErrmsg(result.errcode, result.errmsg || "上传图片失败"));
    return { media_id: result.media_id ?? "", url: result.url };
  }

  // 永久素材：封面用，返回 thumb_media_id
  async uploadMaterial(filePath) {
    const token = await this.getAccessToken();
    const [data, filename, mime] = readImage(filePath);
    const form = new FormData();
    form.append("media", new Blob([data], { type: mime }), filename);
    const resp = await this._request(
      "POST",
      `${BASE_URL}/material/add_material?access_token=${encodeURIComponent(token)}&type=image`,
      { body: form },
    );
    const result = await this._json(resp);
    if (result.errcode) throw new WechatAPIError(result.errcode, enrichErrmsg(result.errcode, result.errmsg || "上传素材失败"));
    return { media_id: result.media_id, url: result.url ?? "" };
  }

  async createDraft({ title, content, thumb_media_id, author = "", digest = "", content_source_url = "" }) {
    const token = await this.getAccessToken();
    const article = { title, content, thumb_media_id };
    if (author) article.author = author;
    if (digest) article.digest = digest;
    if (content_source_url) article.content_source_url = content_source_url;
    const resp = await this._request("POST", `${BASE_URL}/draft/add?access_token=${encodeURIComponent(token)}`, {
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ articles: [article] }),
    });
    const result = await this._json(resp);
    if (result.errcode) throw new WechatAPIError(result.errcode, enrichErrmsg(result.errcode, result.errmsg || "创建草稿失败"));
    return { media_id: result.media_id };
  }

  clearTokenCache() {
    this.tokenCache.clear();
  }
}