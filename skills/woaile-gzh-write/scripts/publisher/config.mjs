import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// 凭证文件只放用户级配置目录，不进 skill 目录（skill 是可分发资产，不携带凭证）。
// 真实环境变量永远优先于文件；Agent 不得读取或 echo 凭证文件内容。
const ENV_FILE = path.join(os.homedir(), ".config", "woaile-gzh-publisher", "env");

const CONFIG_GUIDE =
  "请在终端创建 ~/.config/woaile-gzh-publisher/env，写入两行：WOAILE_GZH_APPID=<appid> 和 WOAILE_GZH_SECRET=<secret>" +
  "（值取自 mp.weixin.qq.com → 设置与开发 → 开发接口管理 → 基本配置），并 chmod 600；配置后重跑 config check";

function loadEnvFile() {
  const pre = {
    appid: process.env.WOAILE_GZH_APPID,
    secret: process.env.WOAILE_GZH_SECRET,
  };
  try {
    if (fs.existsSync(ENV_FILE)) process.loadEnvFile(ENV_FILE);
  } catch {}
  if (pre.appid !== undefined) process.env.WOAILE_GZH_APPID = pre.appid;
  if (pre.secret !== undefined) process.env.WOAILE_GZH_SECRET = pre.secret;
}

export function loadConfig() {
  loadEnvFile();
  const appid = process.env.WOAILE_GZH_APPID;
  const secret = process.env.WOAILE_GZH_SECRET;
  if (!appid || !secret) {
    const missing = [!appid && "WOAILE_GZH_APPID", !secret && "WOAILE_GZH_SECRET"].filter(Boolean).join("、");
    throw new Error(`凭证缺失（${missing}）。${CONFIG_GUIDE}`);
  }
  return { appid, secret };
}

// token 缓存属于工具内部缓存，按工作流根目录约束指到系统临时区，
// 不写 ~/.cache，也不需要 HOME 覆盖。
const CACHE_DIR = path.join(os.tmpdir(), "woaile-gzh-publisher");
const CACHE_FILE = path.join(CACHE_DIR, "token.json");

export class TokenCache {
  constructor(appid) {
    this.appid = appid;
    fs.mkdirSync(CACHE_DIR, { recursive: true });
  }

  get() {
    try {
      const data = JSON.parse(fs.readFileSync(CACHE_FILE, "utf8"));
      if (data.appid !== this.appid) return null;
      if (Date.now() / 1000 >= (data.expires_at ?? 0)) return null;
      return data.access_token ?? null;
    } catch {
      return null;
    }
  }

  set(access_token, expires_in = 7200) {
    const data = {
      appid: this.appid,
      access_token,
      expires_at: Math.floor(Date.now() / 1000) + expires_in - 300,
    };
    fs.writeFileSync(CACHE_FILE, JSON.stringify(data, null, 2));
  }

  clear() {
    try {
      fs.unlinkSync(CACHE_FILE);
    } catch {}
  }
}