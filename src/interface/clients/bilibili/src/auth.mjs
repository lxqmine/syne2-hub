// B站：cookie（可选）+ wbi 签名（部分 endpoint）。签名算法在同目录 sign.mjs，一处实现。
//
// 注意：wbi 的 w_rid 是对"排好序、按 b站规则编码"的整条 query 算的，
// 所以这里不能把签名结果塞回 params 让引擎重拼（重拼会换顺序、换编码，签名立刻失效），
// 而是直接把整条 query 接到 path 上，params 交空。
import { signWbi } from './sign.mjs';

export async function prepare({ spec, params, headers, json, session }) {
  const jar = session.cookieHeader('bilibili', /bilibili/i);
  if (jar) headers.cookie = jar;
  headers.referer = 'https://www.bilibili.com/';
  headers.origin = 'https://www.bilibili.com';
  headers.accept = 'application/json, text/plain, */*';

  if (spec.sign) {
    const k = await session.biliKeys();
    const query = signWbi(params, k.img, k.sub);
    if (json) json.csrf = (headers.cookie || '').match(/bili_jct=([^;]+)/)?.[1] || '';
    return { params: {}, path: `${spec.path}?${query}`, json, headers };
  }

  if (json) json.csrf = (headers.cookie || '').match(/bili_jct=([^;]+)/)?.[1] || '';
  return { params, json, headers };
}
