// Hacker News：Algolia 的 HN 搜索接口完全免鉴权，没有 cookie、没有 key、没有签名。
// 这里只补一个 UA —— 默认 UA 也能过，但带上更稳，且方便日后看日志区分来源。
export async function prepare({ params, headers }) {
  headers['user-agent'] = 'syne2-social/1.0 (+https://github.com/lxqmine/syne2-diary)';
  headers.accept = 'application/json';
  return { params, headers };
}
