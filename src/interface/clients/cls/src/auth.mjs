// 财联社：所有 /v1/* 接口都要 sign，算法是 md5(sha1(按 key 字典序拼好的 query))。
// 每次请求重算（query 里有 last_time 之类的变量），不能预先算死。
import { createHash } from 'node:crypto';

const sha1 = (s) => createHash('sha1').update(s, 'utf8').digest('hex');
const md5 = (s) => createHash('md5').update(s, 'utf8').digest('hex');

export async function prepare({ params, headers, session }) {
  const p = { ...(params || {}) };
  const qs = Object.keys(p).sort().map((k) => `${k}=${p[k]}`).join('&');
  p.sign = md5(sha1(qs));
  headers.referer = 'https://www.cls.cn/';
  headers['user-agent'] = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36';
  headers.accept = 'application/json, text/plain, */*';
  if (session && typeof session.cookieHeader === 'function' && !headers.cookie) {
    const jar = session.cookieHeader('cls', /cls\.cn/i);
    if (jar) headers.cookie = jar;
  }
  return { params: p, headers };
}
