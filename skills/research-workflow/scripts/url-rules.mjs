/** 共享 URL 规则：普通搜索页与仓库元数据检索的边界。 */

export function hasSearchQuery(rawUrl) {
  try {
    const u = new URL(String(rawUrl).trim().replace(/^['"]|['"]$/g, ''));
    return /[?&](q|query|search|wd|word|keyword)=/i.test(u.search);
  } catch {
    return false;
  }
}

export function isRepositoryMetadataSearchUrl(rawUrl) {
  try {
    const cleaned = String(rawUrl).trim().replace(/^['"]|['"]$/g, '');
    const u = new URL(cleaned);
    if (!hasSearchQuery(cleaned)) return false;
    const host = u.hostname.toLowerCase();
    const repositoryHost = /(^|\.)github\.com$/i.test(host)
      || /(^|\.)gitlab\.com$/i.test(host)
      || /(^|\.)bitbucket\.org$/i.test(host);
    if (!repositoryHost) return false;

    const path = u.pathname;
    // GitHub 全局 /search 不是项目元数据；/search/issues|pulls 是 API 元数据检索。
    if (/^\/search(?:\/|$)/.test(path)) {
      return host === 'api.github.com' && /^\/search\/(?:issues|pulls)(?:\/|$)/.test(path);
    }
    return /\/(?:issues|pulls?|merge_requests|pullrequests)(?:\/|$)/i.test(path);
  } catch {
    return false;
  }
}

export function isRepositoryMetadataSearch(rawUrl, evidenceType) {
  return /^repository(?:_|$)/.test(String(evidenceType || ''))
    && isRepositoryMetadataSearchUrl(rawUrl);
}
