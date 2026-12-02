// 小红书浏览器层：不自己实现 x-s/x-t，让页面在它自己的登录档案里发请求，我们只收响应。
// 走的是「前置关卡」窗口（tools/social/gate.mjs open xiaohongshu，默认 9241）。
//
// 为什么不做签名：x-s 把「路径 + 查询串 + 时间戳 + a1 设备串」一起搅，换一个词就变，
// 抄一份等于给自己埋一个迟早失效的坑；页面自己签，改了也不影响我们。
import { writeFileSync } from 'node:fs';

const DEFAULT_PORT = 9241;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function pages(port) {
  const r = await fetch(`http://127.0.0.1:${port}/json/list`, { signal: AbortSignal.timeout(2500) });
  if (!r.ok) return null;
  return r.json();
}

function collectNotes(hits) {
  const notes = new Map();
  const walk = (v) => {
    if (!v || typeof v !== 'object') return;
    if (Array.isArray(v)) {
      for (const x of v) walk(x);
      return;
    }
    const card = v.noteCard || v.note_card || v;
    const id = v.id || v.note_id || v.noteId || card?.noteId;
    const title = card?.displayTitle || card?.display_title || card?.title || v.display_title;
    if (id && title) {
      const user = card?.user || v.user || {};
      notes.set(String(id), {
        id: String(id),
        title: String(title).slice(0, 120),
        author: user.nickname || user.nickName || user.name || '',
        liked: card?.interactInfo?.likedCount || card?.interact_info?.liked_count || '',
        xsec: card?.xsecToken || v.xsecToken || '',
      });
    }
    for (const k of Object.keys(v)) walk(v[k]);
  };
  for (const h of hits) {
    if (!h.body) continue;
    try {
      walk(JSON.parse(h.body));
    } catch {
      /* 非 JSON：验证页或空体 */
    }
  }
  return [...notes.values()];
}

// 连窗口、开网络、导航、滚四屏、收 /api/sns/web/* 的响应体
async function browse({ port, url, want = 20, fail }) {
  const list = await pages(port).catch(() => null);
  if (!list) {
    fail('block', `关卡窗口没开（端口 ${port}）：先双击 tools\\social\\gate-xhs.cmd，或 node tools/social/gate.mjs open xiaohongshu --port ${port}`);
  }
  const page = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
  if (!page) fail('block', '窗口里没有可连的页面：可能还在加载，等两秒再试');

  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => {
    ws.addEventListener('open', res, { once: true });
    ws.addEventListener('error', () => rej(new Error('CDP 连不上')), { once: true });
  });

  let seq = 0;
  const waiters = new Map();
  const hits = [];
  const send = (method, params = {}) =>
    new Promise((res, rej) => {
      const i = ++seq;
      waiters.set(i, { res, rej });
      ws.send(JSON.stringify({ id: i, method, params }));
    });
  ws.onmessage = async (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && waiters.has(m.id)) {
      const w = waiters.get(m.id);
      waiters.delete(m.id);
      return m.error ? w.rej(new Error(m.error.message)) : w.res(m.result);
    }
    if (m.method === 'Network.responseReceived' && /\/api\/sns\/web\//.test(m.params.response.url)) {
      try {
        let body = null;
        for (let k = 0; k < 3; k += 1) {
          try { body = await send('Network.getResponseBody', { requestId: m.params.requestId }); break; } catch { await sleep(120); }
        }
        if (!body) throw new Error('no-body');
        hits.push({ url: m.params.response.url, status: m.params.response.status, body: body.body });
      } catch {
        hits.push({ url: m.params.response.url, status: m.params.response.status, body: '' });
      }
    }
  };

  try {
    await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true }).catch(() => {});
    await send('Page.enable');
    await send('Page.bringToFront').catch(() => {});

    const ck = await send('Network.getAllCookies');
    const xhs = (ck.cookies || []).filter((c) => /xiaohongshu/.test(c.domain));
    const loggedIn = xhs.some((c) => c.name === 'web_session' && c.value);

    hits.length = 0;
    const navAt = Date.now();
    const cur = await send('Runtime.evaluate', { expression: 'location.href', returnByValue: true }).then((r) => r.result?.value || '').catch(() => '');
    if (cur === url) {
      await send('Page.navigate', { url: 'about:blank' });
      await sleep(400);
    }
    await send('Page.navigate', { url });
    await sleep(6000);
    for (let i = 0; i < 4; i += 1) {
      await send('Runtime.evaluate', {
        expression: `(() => { const el = document.scrollingElement || document.querySelector('.feeds-container') || document.body; el.scrollTop = el.scrollTop + 1600; el.dispatchEvent(new Event('scroll',{bubbles:true})); return el.scrollTop; })()`,
        returnByValue: true,
      });
      await sleep(1500);
    }

    const title = await send('Runtime.evaluate', { expression: 'document.title', returnByValue: true })
      .then((r) => r.result?.value || '')
      .catch(() => '');
    const guard = await send('Runtime.evaluate', {
      expression: '(/安全验证|captcha|verify|登录/i.test(document.title + location.href)) ? "guard" : "ok"',
      returnByValue: true,
    }).then((r) => r.result?.value || '?').catch(() => '?');

    if (guard !== 'ok') fail('auth', `小红书拦了：页面标题「${title}」。去关卡窗口里过验证/登录，再重试`);
    if (!hits.length) fail('api', `页面没发出 /api/sns/web 请求（标题「${title}」）——多半是还没进搜索页`);

    const notes = collectNotes(hits).slice(0, want);
    if (!notes.length) fail('api', `抓到 ${hits.length} 个接口响应（有正文 ${hits.filter((h) => h.body).length} 个）但解析不出笔记：接口可能换名，看 .tmp/xhs-browse.json`);
    return { title, guard, loggedIn, cookies: xhs.length, notes, hits };
  } finally {
    try {
      ws.close();
    } catch {
      /* 关不掉也不算错 */
    }
  }
}

export async function via_browser({ id, spec, opts, config, root, fail }) {
  const port = config?.browser?.port || DEFAULT_PORT;
  const params = opts?.params || opts || {};
  const keyword = params.keyword || params.q || '';
  const want = Number(params.size || params.limit || 20);
  const t0 = Date.now();

  if (id === 'search_page' || id === 'feed') {
    if (id === 'search_page' && !keyword) fail('input', 'search_page 要给关键词：{ params: { keyword: "…" } }');
    const url =
      id === 'feed'
        ? 'https://www.xiaohongshu.com/explore'
        : `https://www.xiaohongshu.com/search_result?keyword=${encodeURIComponent(keyword)}&source=web_explore_feed`;
    const r = await browse({ port, url, want, fail });
    const body = { keyword: keyword || null, title: r.title, loggedIn: r.loggedIn, count: r.notes.length, notes: r.notes, where: '页面自签响应（via browser）' };
    try {
      writeFileSync(`${root}/.tmp/xhs-browse.json`, JSON.stringify({ url, ...body, hits: r.hits.map((h) => ({ url: h.url.slice(0, 120), status: h.status, len: h.body.length })) }, null, 2));
    } catch {
      /* 写不了诊断文件不影响结果 */
    }
    return {
      ok: true,
      appCode: 0,
      platform: 'xiaohongshu',
      endpoint: id,
      method: 'CDP',
      url,
      status: 200,
      bytes: JSON.stringify(body).length,
      headers: { via: 'browser' },
      body,
      ms: Date.now() - t0,
    };
  }

  fail('block', `xiaohongshu.${id} 不走浏览器层（只有 search_page / feed 走）：其余要么已经能用 HTML 直读，要么要 x-s 且页面里没有对应请求`);
}
