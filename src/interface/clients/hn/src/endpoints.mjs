// hn 的 endpoint 表。一行一条：改这一行就换了行为，不用碰引擎。
// 用 Algolia 的 HN 搜索接口（官方 firebase 接口一条 story 要单独取，20 条就是 20 次请求）。
//   search_by_date = 按时间倒序（就是 newest）
//   search         = 按热度（points）排序
export const base = 'https://hn.algolia.com';

export const endpoints = {
  newest: {
    method: 'GET', host: 'hn.algolia.com', path: '/api/v1/search_by_date',
    params: { tags: 'story', hitsPerPage: 20 }, maxChars: 80000, v: 1,
  },
  top: {
    method: 'GET', host: 'hn.algolia.com', path: '/api/v1/search',
    params: { tags: 'story', hitsPerPage: 20 }, maxChars: 80000, v: 1,
  },
  ask: {
    method: 'GET', host: 'hn.algolia.com', path: '/api/v1/search_by_date',
    params: { tags: 'ask_hn', hitsPerPage: 20 }, maxChars: 80000, v: 0,
  },
};
