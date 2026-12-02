// B站字幕：一条链把"充电稿/普通稿"的字幕取成纯文本。
// 为什么要这条链：`view` 返回的 subtitle.list 里 subtitle_url 是空串（充电稿尤其是），
// 真地址只在 player/wbi/v2 里给；而 player/wbi/v2 又要 aid + cid 两个参数。
// 所以这里一次做完三步：view → player/wbi/v2 → aisubtitle json，返回合并后的文本。
import { signWbi } from './sign.mjs';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36';

export async function via_subtitle({ opts, spec, config, fail, session }) {
  const params = (opts && opts.params) || {};
  const bvid = params.bvid || '';
  const aidIn = params.aid || '';
  const page = Number(params.page || 1);
  const lang = params.lan || '';

  if (!bvid && !aidIn) fail('input', 'bilibili.subtitle 需要 bvid（或 aid）：{ params: { bvid: "BV..." } }');

  const jar = session.cookieHeader('bilibili', /bilibili/i);
  const headers = {
    'user-agent': UA,
    referer: 'https://www.bilibili.com/',
    accept: 'application/json, text/plain, */*',
  };
  if (jar) headers.cookie = jar;

  const t0 = Date.now();
  const getJson = async (url) => {
    const res = await fetch(url, { headers });
    const text = await res.text();
    if (res.status === 412) fail('block', 'bilibili 412 风控（补 cookie 或隔一会儿再试）');
    try { return JSON.parse(text); } catch { fail('api', `不是 JSON（${res.status}，${text.length}B）`); }
  };

  // 第一步：拿 aid 与 cid（有 pages 时按 page 取第几 P）
  const viewUrl = bvid
    ? `https://api.bilibili.com/x/web-interface/view?bvid=${encodeURIComponent(bvid)}`
    : `https://api.bilibili.com/x/web-interface/view?aid=${encodeURIComponent(aidIn)}`;
  const view = await getJson(viewUrl);
  if (view.code !== 0 || !view.data) fail('api', `view 失败 code=${view.code} ${view.message || ''}`);
  const d = view.data;
  const pageObj = (d.pages || []).find((p) => p.page === page) || (d.pages || [])[0] || {};
  const aid = d.aid;
  const cid = pageObj.cid || d.cid;
  if (!aid || !cid) fail('api', 'view 里没有 aid/cid');

  // 第二步：player/wbi/v2 拿字幕地址（带 wbi 签名更稳，取不到就用裸的）
  let player = null;
  try {
    const keys = await session.biliKeys();
    const query = signWbi({ aid: String(aid), cid: String(cid) }, keys.img, keys.sub);
    player = await getJson(`https://api.bilibili.com/x/player/wbi/v2?${query}`);
  } catch {
    player = null;
  }
  if (!player || player.code !== 0) {
    player = await getJson(`https://api.bilibili.com/x/player/wbi/v2?aid=${aid}&cid=${cid}`);
  }
  const sub = (player.data && player.data.subtitle) || {};
  const list = (sub.subtitles || []).filter((x) => x && x.subtitle_url);
  const seen = new Set(list.map((x) => x.subtitle_url));
  // view 里那份（有时与 player 的重复，去重并保留）
  for (const x of (d.subtitle && d.subtitle.list) || []) {
    if (x && x.subtitle_url && !seen.has(x.subtitle_url)) { list.push(x); seen.add(x.subtitle_url); }
  }

  if (!list.length) {
    // 不返回空：把"为什么没有"讲清楚，调用方才知道下一步
    const why = sub.allow_submit === false ? '（allow_submit=false，通常是充电或未开放字幕投稿）' : '';
    fail('api', `这一条没有可用字幕${why}：aid=${aid} cid=${cid}，标题「${d.title}」`);
  }

  const pick = (lang && list.find((x) => x.lan === lang)) || list.find((x) => /^ai-zh/.test(x.lan)) || list[0];
  const url = pick.subtitle_url.startsWith('//') ? `https:${pick.subtitle_url}` : pick.subtitle_url;
  const body = await getJson(url);
  const lines = (body.body || []).map((l) => ({
    from: l.from, to: l.to, text: String(l.content || '').replace(/\s+/g, ' ').trim(),
  })).filter((l) => l.text);

  const text = lines.map((l) => l.text).join('');
  const bullets = lines.map((l) => {
    const s = Math.floor(l.from);
    const hh = String(Math.floor(s / 3600)).padStart(2, '0');
    const mm = String(Math.floor((s % 3600) / 60)).padStart(2, '0');
    const ss = String(s % 60).padStart(2, '0');
    return `${hh}:${mm}:${ss} ${l.text}`;
  });

  return {
    ok: true,
    appCode: 0,
    platform: 'bilibili',
    endpoint: 'subtitle',
    method: 'GET',
    url,
    status: 200,
    bytes: JSON.stringify(body).length,
    headers: { via: 'subtitle', lan: pick.lan, lan_doc: pick.lan_doc || '' },
    body: {
      bvid: d.bvid,
      aid,
      cid,
      title: d.title,
      up: d.owner && d.owner.name,
      duration: d.duration,
      is_upower_exclusive: d.is_upower_exclusive,
      is_upower_play: d.is_upower_play,
      lan: pick.lan,
      line_count: lines.length,
      chars: text.length,
      text,
      bullets,
    },
    ms: Date.now() - t0,
  };
}
