// B 站客户端：wbi 签名 + buvid + 常用接口（平台代码只放在 clients/<平台>/ 里）
// 参考：SocialSisterYi/bilibili-API-collect（wbi 签名、buvid3、视频/字幕/评论接口）
import { createHash } from 'node:crypto';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36 Edg/140.0.0.0';

// wbi 混淆表（64 项，固定）
const MIXIN_KEY_ENC_TAB = [
  46, 47, 18, 2, 53, 8, 23, 32, 15, 50, 10, 31, 58, 3, 45, 35, 27, 43, 5, 49,
  33, 9, 42, 19, 29, 28, 14, 39, 12, 38, 41, 13, 37, 48, 7, 16, 24, 55, 40,
  61, 26, 17, 0, 1, 60, 51, 30, 4, 22, 25, 54, 21, 56, 59, 6, 63, 57, 62, 11,
  36, 20, 34, 44, 52,
];

const md5 = (s) => createHash('md5').update(s).digest('hex');

function mixinKey(imgKey, subKey) {
  const raw = imgKey + subKey;
  return MIXIN_KEY_ENC_TAB.map((i) => raw[i]).join('').slice(0, 32);
}

// 只保留 !'()* 以外的字符，再去掉 !'()*（按 API 文档）
function encodeWbi(v) {
  return encodeURIComponent(String(v)).replace(/[!'()*]/g, '');
}

export function signWbi(params, imgKey, subKey, now = Date.now()) {
  const wts = Math.floor(now / 1000);
  const base = { ...params, wts };
  const query = Object.keys(base)
    .sort()
    .map((k) => `${encodeWbi(k)}=${encodeWbi(base[k])}`)
    .join('&');
  const w_rid = md5(query + mixinKey(imgKey, subKey));
  return `${query}&w_rid=${w_rid}`;
}

const cookieHeader = (cookies = {}) =>
  Object.entries(cookies)
    .filter(([, v]) => v != null && v !== '')
    .map(([k, v]) => `${k}=${v}`)
    .join('; ');

export function makeBili({ cookies = {}, fetchImpl = fetch } = {}) {
  let keys = null; // { imgKey, subKey }
  const jar = { ...cookies };

  async function raw(url, opts = {}) {
    const res = await fetchImpl(url, {
      headers: {
        'user-agent': UA,
        referer: 'https://www.bilibili.com/',
        origin: 'https://www.bilibili.com',
        accept: 'application/json, text/plain, */*',
        'accept-language': 'zh-CN,zh;q=0.9',
        cookie: cookieHeader(jar),
        ...(opts.headers || {}),
      },
      ...opts,
    });
    const text = await res.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {
      /* 非 JSON，保留原文 */
    }
    return { status: res.status, json, text, headers: res.headers };
  }

  async function keys_() {
    // wbi key 会轮换；缓存十分钟，过期就重取
    if (keys && Date.now() - keys.at < 10 * 60 * 1000) return keys;
    const { json } = await raw('https://api.bilibili.com/x/web-interface/nav');
    const img = json?.data?.wbi_img?.img_url || '';
    const sub = json?.data?.wbi_img?.sub_url || '';
    const base = (u) => u.slice(u.lastIndexOf('/') + 1, u.lastIndexOf('.'));
    keys = { imgKey: base(img), subKey: base(sub), at: Date.now() };
    return keys;
  }

  // 拿 buvid3/buvid4（匿名也能拿），之后所有请求带上
  async function ensureBuvid() {
    if (jar.buvid3) return jar;
    const { json } = await raw('https://api.bilibili.com/x/frontend/finger/spi');
    if (json?.data?.b_3) jar.buvid3 = json.data.b_3;
    if (json?.data?.b_4) jar.buvid4 = json.data.b_4;
    if (!jar.b_nut) jar.b_nut = String(Math.floor(Date.now() / 1000));
    return jar;
  }

  // 带 wbi 的 GET
  async function wbiGet(path, params = {}) {
    await ensureBuvid();
    const { imgKey, subKey } = await keys_();
    const query = signWbi({ ...params, ...(jar.buvid3 ? { buvid3: jar.buvid3 } : {}) }, imgKey, subKey);
    const { status, json } = await raw(`https://api.bilibili.com${path}?${query}`);
    return { status, json };
  }

  async function plainGet(path, params = {}) {
    await ensureBuvid();
    const query = new URLSearchParams(params).toString();
    const { status, json } = await raw(`https://api.bilibili.com${path}${query ? '?' + query : ''}`);
    return { status, json };
  }

  const fail = (layer, msg) => {
    const e = new Error(`${layer}: ${msg}`);
    e.layer = layer;
    throw e;
  };

  const check = (r, what) => {
    if (r.status === 412) fail('sign', `${what} 412（风控，wbi/buvid 不对）`);
    if (!r.json) fail('api', `${what} 返回非 JSON（HTTP ${r.status}）`);
    if (r.json.code !== 0 && r.json.code != null) fail('api', `${what} code=${r.json.code} ${r.json.message || ''}`);
    return r.json;
  };

  return {
    jar,
    keys: keys_,
    buvid: ensureBuvid,

    // 综合热门
    async hot(n = 20) {
      const j = check(await plainGet('/x/web-interface/popular', { ps: Math.min(n, 50), pn: 1 }), '热门');
      return (j.data?.list || []).map((v, i) => ({
        rank: i + 1,
        title: v.title,
        author: v.owner?.name,
        url: `https://www.bilibili.com/video/${v.bvid}`,
        extra: {
          bvid: v.bvid,
          aid: v.aid,
          duration_s: v.duration,
          view: v.stat?.view,
          like: v.stat?.like,
          danmaku: v.stat?.danmaku,
          reply: v.stat?.reply,
          tname: v.tname,
        },
      }));
    },

    // 排行榜（按分区）
    async ranking(n = 20, tid = 0) {
      const j = check(await plainGet('/x/web-interface/ranking/v2', { rid: tid, type: 'all' }), '排行榜');
      return (j.data?.list || []).slice(0, n).map((v, i) => ({
        rank: i + 1,
        title: v.title,
        author: v.owner?.name,
        url: `https://www.bilibili.com/video/${v.bvid}`,
        extra: { bvid: v.bvid, aid: v.aid, view: v.stat?.view, like: v.stat?.like, score: v.score, tname: v.tname },
      }));
    },

    // 搜索（wbi）
    async search(q, n = 20, page = 1) {
      const j = check(
        await wbiGet('/x/web-interface/wbi/search/type', { search_type: 'video', keyword: q, page, page_size: Math.min(n, 50) }),
        '搜索',
      );
      const list = j.data?.result || [];
      if (!list.length && j.data?.numResults === 0) return [];
      return list.map((v, i) => ({
        rank: i + 1,
        title: (v.title || '').replace(/<[^>]+>/g, ''),
        author: v.author,
        url: v.bvid ? `https://www.bilibili.com/video/${v.bvid}` : v.arcurl,
        extra: {
          bvid: v.bvid,
          aid: v.aid,
          play: v.play,
          like: v.like,
          danmaku: v.video_review,
          duration: v.duration,
          pubdate: v.pubdate,
          description: v.description,
        },
      }));
    },

    // 视频详情
    async view(bvid) {
      const j = check(await plainGet('/x/web-interface/view', { bvid }), '视频详情');
      const d = j.data || {};
      return {
        bvid: d.bvid,
        aid: d.aid,
        title: d.title,
        desc: d.desc,
        owner: d.owner?.name,
        tname: d.tname,
        duration_s: d.duration,
        pubdate: d.pubdate,
        stat: d.stat,
        cid: d.pages?.[0]?.cid,
        pages: (d.pages || []).map((p) => ({ cid: p.cid, page: p.page, part: p.part, duration: p.duration })),
      };
    },

    // 字幕列表（需要 cookie；返回 ai-zh / zh-CN 等）
    async subtitles(bvid, cid) {
      const j = check(await wbiGet('/x/player/wbi/v2', { bvid, cid }), '字幕列表');
      const subs = j.data?.subtitle?.subtitles || [];
      return subs.map((s) => ({
        lan: s.lan,
        lan_doc: s.lan_doc,
        ai: s.ai_type !== undefined && s.ai_type >= 0,
        url: s.subtitle_url?.startsWith('//') ? `https:${s.subtitle_url}` : s.subtitle_url,
      }));
    },

    // 拉一份字幕正文（JSON，body 数组）
    async subtitleText(url) {
      const { json, text } = await raw(url);
      if (!json) fail('api', `字幕正文不是 JSON：${text.slice(0, 80)}`);
      return (json.body || []).map((b) => b.content).join('\n');
    },

    // 评论区（老接口 /x/v2/reply，oid 用 aid；sort=2 按热度）
    async comments(aid, n = 20, sort = 2) {
      const j = check(
        await plainGet('/x/v2/reply', { oid: aid, type: 1, ps: Math.min(n, 49), pn: 1, sort }),
        '评论',
      );
      const replies = j.data?.replies || [];
      return replies.map((r) => ({
        user: r.member?.uname,
        like: r.like,
        ctime: r.ctime,
        text: r.content?.message,
        replies: r.rcount,
      }));
    },

    _raw: raw,
  };
}
