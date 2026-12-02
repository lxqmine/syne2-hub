// 抖音"页面自签"通道：a_bogus 由抖音页面自己的 JS 算，本机不逆它。
// 做法＝开真浏览器（带登录档案）→ 让页面发那条带签名的 XHR → 我们在 CDP 上收响应体。
//
// 2026-12-01 加一条自愈：档案会被打脏（页面落到"验证码中间页"）。
// 判据是标题里出现「验证码」且这次一条响应都没收到 —— 那不是网络问题，是这个档案被标记了。
// 这时换一个全新档案重来一次（只重试一次，新档案留着下次继续用）。
import { spawn } from 'node:child_process';
import { mkdirSync, readdirSync } from 'node:fs';

const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function makeDy({ root, port = 9227, profileDir = '.tmp/edge-profile', autoFresh = true } = {}) {
  let PROFILE = `${root}/${profileDir}`;
  let PORT = port;
  // 探测浏览器是否已经起来：连不上就是没起来，这个错误没有别的含义，可以不处理
  const alive = async () => { try { return (await fetch(`http://127.0.0.1:${PORT}/json/version`)).ok; } catch { /* 端口没开＝浏览器没起 */ return false; } };

  async function ensure() {
    if (await alive()) return;
    mkdirSync(PROFILE, { recursive: true });
    spawn(EDGE, [`--remote-debugging-port=${PORT}`, `--user-data-dir=${PROFILE}`, '--headless=new', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage'], { detached: true, stdio: 'ignore' }).unref();
    for (let i = 0; i < 60; i += 1) { if (await alive()) return; await sleep(500); }
    throw new Error('block: 浏览器没起来');
  }

  async function collect(url, { match, waitMs = 10000, actions = [] }) {
    await ensure();
    const tab = await (await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`, { method: 'PUT' })).json();
    const ws = new WebSocket(tab.webSocketDebuggerUrl);
    let seq = 0; const waiters = new Map(); const got = [];
    const send = (method, params = {}) => new Promise((res, rej) => {
      const i = ++seq; waiters.set(i, { res, rej }); ws.send(JSON.stringify({ id: i, method, params }));
    });
    ws.onmessage = async (ev) => {
      const m = JSON.parse(ev.data);
      if (m.id && waiters.has(m.id)) { const w = waiters.get(m.id); waiters.delete(m.id); return m.error ? w.rej(new Error(m.error.message)) : w.res(m.result); }
      if (m.method === 'Network.responseReceived' && match.test(m.params.response.url)) {
        try { const b = await send('Network.getResponseBody', { requestId: m.params.requestId }); got.push(b.body); } catch { /* 体已回收：页面跳走后 CDP 拿不到 body，跳过这条响应即可 */ }
      }
    };
    await new Promise((r) => (ws.onopen = r));
    await send('Network.enable'); await send('Page.enable');
    await send('Page.navigate', { url });
    await sleep(waitMs);
    for (const a of actions) {
      if (a.scroll) await send('Runtime.evaluate', { expression: `window.scrollBy(0, ${a.scroll})` });
      if (a.wait) await sleep(a.wait);
    }
    const title = await send('Runtime.evaluate', { expression: 'document.title', returnByValue: true }).then((r) => r.result?.value).catch(() => '');
    try { await fetch(`http://127.0.0.1:${PORT}/json/close/${tab.id}`); } catch { /* ignore */ }
    ws.close();
    return { got, title };
  }

  // 换一个没用过的档案：不删旧的（旧档案里可能有登录态，留着给人手动看看）
  function nextFreshProfile() {
    const base = `${root}/.tmp`;
    let n = 1;
    for (;;) {
      const name = `.tmp/dy-auto-${n}`;
      const abs = `${root}/${name}`;
      try { readdirSync(abs); n += 1; } catch { PROFILE = abs; PORT = port + n; return name; }
    }
  }

  // 外层：一次调用；落到验证码页且零响应就换档案重试一次
  async function run(url, opts) {
    const first = await collect(url, opts);
    const zero = first.got.length === 0;
    const captcha = /验证码/.test(first.title || '');
    if (!autoFresh || !zero) return { ...first, profile: PROFILE, retried: false };
    if (!captcha) return { ...first, profile: PROFILE, retried: false };
    const switched = nextFreshProfile();
    await ensure();
    const second = await collect(url, opts);
    return { ...second, profile: PROFILE, retried: true, firstTitle: first.title, switchedTo: switched };
  }

  // 解析 SSE/非 JSON 响应会失败，这里失败就是'这条不是 JSON'，交给调用方跳过
  const parse = (s) => { try { return JSON.parse(s); } catch { /* 非 JSON 响应体，按没有数据处理 */ return null; } };

  return {
    async detail(awemeId) {
      const { got, title, retried, switchedTo } = await run(`https://www.douyin.com/video/${awemeId}`, { match: /aweme\/v1\/web\/aweme\/detail\//, waitMs: 11000 });
      let d = null;
      for (const b of got) { const j = parse(b); if (j?.aweme_detail) { d = j.aweme_detail; break; } }
      if (!d) throw new Error(`block: 没收到 aweme/detail（命中 ${got.length}，标题「${title}」${retried ? `，已换档案 ${switchedTo} 重试` : ''}）`);
      return {
        aweme_id: d.aweme_id, desc: d.desc, author: d.author?.nickname, create_time: d.create_time,
        duration_s: Math.round((d.video?.duration || 0) / 1000),
        digg: d.statistics?.digg_count, comment: d.statistics?.comment_count, share: d.statistics?.share_count, collect: d.statistics?.collect_count,
        music: d.music?.title, hashtags: (d.text_extra || []).map((t) => t.hashtag_name).filter(Boolean),
        retried, profile: PROFILE,
      };
    },
    async comments(awemeId, rounds = 3) {
      const { got } = await run(`https://www.douyin.com/video/${awemeId}`, {
        match: /aweme\/v1\/web\/comment\/list\//, waitMs: 9000,
        actions: Array.from({ length: rounds }, () => ({ scroll: 900, wait: 2500 })),
      });
      const all = [];
      for (const b of got) { const j = parse(b); for (const c of j?.comments || []) all.push({ user: c.user?.nickname, text: c.text, digg: c.digg_count, ip: c.ip_label }); }
      return all;
    },
    // 搜索页会掉进验证码中间页，这里只负责如实报出来
    async search(keyword) {
      const { got, title, retried, switchedTo } = await run(`https://www.douyin.com/search/${encodeURIComponent(keyword)}`, { match: /aweme\/v1\/web\/(general\/search\/single|search\/item)\//, waitMs: 11000 });
      if (/验证码/.test(title || '')) throw new Error(`block: 搜索页掉进验证码中间页${retried ? `（已换档案 ${switchedTo} 重试仍未过）` : ''}`);
      const out = [];
      for (const b of got) { const j = parse(b); for (const it of j?.data || []) { const a = it.aweme_info || it; if (a?.aweme_id) out.push({ id: a.aweme_id, desc: String(a.desc || '').slice(0, 50), digg: a.statistics?.digg_count }); } }
      return out;
    },
    // 给运维用的：当前档案与端口
    where() { return { profile: PROFILE, port: PORT }; },
  };
}
