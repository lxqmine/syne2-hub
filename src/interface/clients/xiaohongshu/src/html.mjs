// 小红书：HTML 里就带着数据（服务端渲染的 __INITIAL_STATE__），不用签名、不用浏览器。
//
// 为什么这条路成立：/api/sns/web/* 要 x-s/x-t（页面 JS 算），但 /explore 这个 HTML 页面
// 本身是服务端渲染的，首页推荐流直接在 window.__INITIAL_STATE__.feed.feeds 里。
// 带上 web_session 拿页面 → 从 JSON 里取 → 一条签名都不用算。
// 代价：拿到的是首屏那批（33 条左右），翻页要 cursor 走 API，那还是要签名。
//
// __INITIAL_STATE__ 不是严格 JSON：里面有 new Map([...])、以及裸 undefined。
// 所以先按括号配平把 new Map(...) 换成 null，再把 undefined 换 null，然后才 JSON.parse。
function stripNewMap(src) {
  let out = '';
  let i = 0;
  while (i < src.length) {
    const at = src.indexOf('new Map(', i);
    if (at < 0) { out += src.slice(i); break; }
    out += src.slice(i, at) + 'null';
    let depth = 0;
    let j = at + 'new Map'.length;
    for (; j < src.length; j += 1) {
      if (src[j] === '(') depth += 1;
      else if (src[j] === ')') { depth -= 1; if (depth === 0) { j += 1; break; } }
    }
    i = j;
  }
  return out;
}

export function initialState(html) {
  const raw = html.match(/window\.__INITIAL_STATE__\s*=\s*(\{[\s\S]*?\})<\/script>/)?.[1];
  if (!raw) return null;
  try {
    return JSON.parse(stripNewMap(raw).replace(/\bundefined\b/g, 'null'));
  } catch {
    return null; // 结构变了就返回 null，调用方按"没取到"报，不猜
  }
}

// 一条笔记 → 统一形状。字段名在不同页里不一样，都试一遍，取不到就空着。
// 注意：笔记 id 在**外层**（feed 条目本身），不在 noteCard 里；xsecToken 也在外层，拼详情链接要用。
function noteOf(o) {
  const n = o.noteCard || o.note || o;
  const user = n.user || n.author || {};
  const id = o.id || n.noteId || n.id || n.note_id || '';
  const token = o.xsecToken || '';
  return {
    id,
    title: n.displayTitle || n.title || '',
    author: user.nickname || user.nickName || user.nick_name || '',
    likes: n.interactInfo?.likedCount ?? n.liked_count ?? null,
    type: n.type || n.noteType || '',
    url: id ? `https://www.xiaohongshu.com/explore/${id}?xsec_token=${encodeURIComponent(token)}&xsec_source=pc_feed` : '',
  };
}

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36';

export async function via_html({ id, opts, session, fail }) {
  const t0 = Date.now();
  const jar = session.cookieHeader('xiaohongshu', /xiaohongshu|xhscdn/i);
  if (!jar) fail('auth', '小红书无 cookie：node tools/social/login.mjs xiaohongshu 240');

  let url;
  if (id === 'feed') url = 'https://www.xiaohongshu.com/explore';
  else if (id === 'search_page') {
    const kw = opts.params?.keyword || opts.keyword;
    if (!kw) fail('input', 'xiaohongshu.search_page 需要 keyword');
    url = `https://www.xiaohongshu.com/search_result?keyword=${encodeURIComponent(kw)}&source=web_search_result_notes`;
  } else fail('api', `xiaohongshu.${id} 没有免签名通道；只有 feed / search_page 走 HTML（其余要 x-s）`);

  const res = await fetch(url, {
    headers: { cookie: jar, 'user-agent': UA, accept: 'text/html,application/xhtml+xml', 'accept-language': 'zh-CN,zh;q=0.9', referer: 'https://www.xiaohongshu.com/' },
  }).catch((e) => fail('block', `请求没到（${e.name}：${e.message}）`));
  const html = await res.text();

  if (/\/login\?redirectPath/.test(res.url) || /website-login|安全验证/.test(html.slice(0, 4000))) {
    fail('auth', `被判未登录或被风控（跳到 ${res.url}）；重登：node tools/social/login.mjs xiaohongshu 240`);
  }

  const st = initialState(html);
  if (!st) fail('api', `HTML 里没有 __INITIAL_STATE__（${html.length} 字节）——页面结构变了，改 clients/xiaohongshu/src/html.mjs`);

  const raw = st.feed?.feeds || st.search?.feeds || [];
  const items = raw.map(noteOf).filter((x) => x.id || x.title);

  return {
    ok: true, appCode: 0, platform: 'xiaohongshu', endpoint: id, method: 'GET+SSR',
    url, status: res.status, bytes: html.length, headers: { via: 'html' },
    body: { items, count: items.length, loggedIn: !!st.user?.userPageData || !!st.user?.loggedIn },
    ms: Date.now() - t0,
  };
}
