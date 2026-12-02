// 会话层：cookie 罐、B站 wbi 键、微博 visitor SUB。都是"取一次、缓一会儿"的东西。
// 平台自己的鉴权逻辑不写在这里——那在 clients/<平台>/src/auth.mjs。

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';

export const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36 Edg/141.0.0.0';

export function makeSession({ dir, fetchImpl = fetch }) {
  const cookieFile = join(dir, 'cookies.json');
  const visitorFile = join(dir, 'weibo-visitor.json');
  const wbiFile = join(dir, 'bili-wbi.json');

  // 读不到/坏掉一律当"没有"，由平台 auth 自己抛 auth:/sign:
  // devgate:ignore-next-line E01
  const readJson = (f) => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return null; } };
  const writeJson = (f, o) => {
    try { mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, JSON.stringify(o, null, 2), 'utf8'); }
    catch { /* 写不上就不写，缓存不是必需 */ }
  };

  function cookieHeader(platform, domains) {
    const all = readJson(cookieFile) || {};
    const groups = [all[platform]];
    for (const [k, v] of Object.entries(all)) if (domains.test(k)) groups.push(v);
    const seen = new Set();
    const out = [];
    for (const g of groups) {
      if (!Array.isArray(g)) continue;
      for (const c of g) if (c && c.name && !seen.has(c.name)) { seen.add(c.name); out.push(`${c.name}=${c.value}`); }
    }
    return out.join('; ');
  }

  async function biliKeys(force = false) {
    const c = readJson(wbiFile);
    if (!force && c && Date.now() - c.at < 3600e3 && c.img && c.sub) return c;
    const r = await fetchImpl('https://api.bilibili.com/x/web-interface/nav', {
      headers: { 'user-agent': UA, referer: 'https://www.bilibili.com/' },
    });
    const j = await r.json();
    const pick = (u) => (u || '').split('/').pop().split('.')[0];
    const k = { img: pick(j?.data?.wbi_img?.img_url), sub: pick(j?.data?.wbi_img?.sub_url), at: Date.now() };
    if (k.img && k.sub) writeJson(wbiFile, k);
    return k;
  }

  // 微博的 visitor SUB 只在 incarnate 的 JSON body 里，不在 Set-Cookie（见 平台参考/weibo.md L2）
  async function weiboVisitor() {
    const c = readJson(visitorFile);
    if (c && Date.now() - c.at < 12 * 3600e3 && c.sub) return c;
    const fp = { os: '1', browser: 'Chrome141,0,0,0', fonts: 'undefined', screenInfo: '1920*1080*24', plugins: '' };
    const gen = await fetchImpl('https://passport.weibo.com/visitor/genvisitor', {
      method: 'POST',
      headers: { 'user-agent': UA, referer: 'https://passport.weibo.com/visitor/visitor', 'content-type': 'application/x-www-form-urlencoded' },
      body: `cb=gen_callback&fp=${encodeURIComponent(JSON.stringify(fp))}`,
    });
    const tid = /"tid":"([^"]+)"/.exec(await gen.text())?.[1];
    if (!tid) { const e = new Error('auth: visitor genvisitor 没拿到 tid'); e.layer = 'auth'; throw e; }
    const inc = await fetchImpl(`https://passport.weibo.com/visitor/visitor?a=incarnate&t=${encodeURIComponent(tid)}&w=2&c=095&gc=&cb=cross_domain&from=weibo&_rand=0.1`, {
      headers: { 'user-agent': UA, referer: 'https://passport.weibo.com/visitor/visitor' },
    });
    const body = await inc.text();
    const sub = /"sub":"([^"]+)"/.exec(body)?.[1];
    if (!sub) { const e = new Error('auth: visitor incarnate 没拿到 sub（微博改了协议）'); e.layer = 'auth'; throw e; }
    const out = { sub, subp: /"subp":"([^"]+)"/.exec(body)?.[1] || '', at: Date.now() };
    writeJson(visitorFile, out);
    return out;
  }

  // 自己的 uid：首页 HTML 里带 `"uid":"<数字>"`，缓存一天。
  // 空 uid 打 mymblog 是 400/403，所以这一步不是优化，是能不能调通的前提。
  async function weiboUid(headers) {
    const f = join(dir, 'weibo-uid.json');
    const c = readJson(f);
    if (c && Date.now() - c.at < 24 * 3600e3 && c.uid) return c.uid;
    const r = await fetchImpl('https://weibo.com/', {
      headers: { 'user-agent': UA, accept: 'text/html', ...(headers?.cookie ? { cookie: headers.cookie } : {}) },
    });
    const html = await r.text();
    const uid = /"uid"\s*:\s*"?(\d{6,13})"?/.exec(html)?.[1];
    if (!uid) return '';
    writeJson(f, { uid, at: Date.now() });
    return uid;
  }

  return { dir, cookieFile, readJson, writeJson, cookieHeader, biliKeys, weiboVisitor, weiboUid };
}
