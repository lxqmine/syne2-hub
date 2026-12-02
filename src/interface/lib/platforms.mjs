// 各平台的 adapter。契约（照 agent-specs/社媒观测_统一入口_v1.md 第十二节）：
//   meta = { name, auth, needs, actions }
//   hot(n) / search(q,n) / text(url) 统一返回 { platform, rank?, title, author, url, extra }
// 失败必须抛带层错误：auth: / sign: / api: / block:
import { readFileSync } from 'node:fs';
import { loadCookieHeader } from './browser.mjs';
// 遗留聚合层：平台细节在 clients/<平台>/src/，这里只做调用。
import { makeBili } from '../clients/bilibili/src/sign.mjs';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const fail = (layer, msg) => { throw new Error(`${layer}: ${msg}`); };

export function makePlatforms({ browser, cookieFile }) {
  const cookieFor = (domains) => loadCookieHeader(cookieFile, domains);

  const getJson = async (url, { referer, domains = [] } = {}) => {
    const ck = domains.length ? cookieFor(domains) : '';
    const r = await fetch(url, {
      headers: {
        'User-Agent': UA,
        ...(referer ? { Referer: referer } : {}),
        ...(ck ? { Cookie: ck } : {}),
      },
    });
    // 432 是微博/mweibo 系列的 anti-bot 拒绝码（实测无 Content-Type、Content-Length: 0）
    if (r.status === 401 || r.status === 403 || r.status === 412 || r.status === 432) fail('auth', `${url} → ${r.status}`);
    if (!r.ok) fail('api', `${url} → ${r.status}`);
    try { return await r.json(); } catch { fail('api', `${url} 返回的不是 JSON`); }
  };

  // B站走真接口（wbi 签名 + buvid），浏览器只作兜底
  const biliJar = () => {
    // 存档按平台名（bilibili）分组，不走域名过滤
    const jar = {};
    let all = {};
    try { all = JSON.parse(readFileSync(cookieFile, 'utf8')); } catch { all = {}; }
    const list = [
      ...(all.bilibili || []),
      ...Object.entries(all)
        .filter(([k]) => k.includes('bilibili'))
        .flatMap(([, v]) => v || []),
    ];
    for (const c of list) if (c.name) jar[c.name] = c.value;
    return jar;
  };
  const bili = () => makeBili({ cookies: biliJar() });

  const bilibili = {
    meta: {
      name: 'bilibili',
      auth: 'cookie',
      needs: ['SESSDATA(可选；字幕与部分搜索需要)'],
      actions: ['hot', 'search', 'text', 'ranking', 'view', 'subtitles', 'comments'],
    },
    async hot(n = 20) {
      const rows = await bili().hot(n);
      return rows.map((r) => ({ platform: 'bilibili', ...r }));
    },
    async ranking(n = 20, tid = 0) {
      const rows = await bili().ranking(n, tid);
      return rows.map((r) => ({ platform: 'bilibili', ...r }));
    },
    async search(q, n = 20, page = 1) {
      const rows = await bili().search(q, n, page);
      return rows.map((r) => ({ platform: 'bilibili', ...r }));
    },
    async view(bvid) {
      return { platform: 'bilibili', ...(await bili().view(bvid)) };
    },
    async subtitles(bvid, cid) {
      const v = cid ? null : await bili().view(bvid);
      const list = await bili().subtitles(bvid, cid || v.cid);
      return { platform: 'bilibili', bvid, cid: cid || v.cid, subtitles: list };
    },
    async comments(bvidOrAid, n = 20, sort = 2) {
      const aid = /^\d+$/.test(String(bvidOrAid))
        ? Number(bvidOrAid)
        : (await bili().view(bvidOrAid)).aid;
      const rows = await bili().comments(aid, n, sort);
      return { platform: 'bilibili', aid, comments: rows };
    },
    async text(url) {
      const m = String(url).match(/BV[0-9A-Za-z]{10}/);
      if (m) {
        const v = await bili().view(m[0]);
        return { platform: 'bilibili', title: v.title, author: v.owner || '', url, extra: { desc: v.desc || '', tname: v.tname, duration_s: v.duration_s } };
      }
      const r = await browser.run(url, () => ({
        title: document.title,
        desc: (document.querySelector('.desc-info-text, .video-desc')?.textContent || '').trim().slice(0, 2000),
      }), { waitMs: 9000 });
      return { platform: 'bilibili', title: r?.title || '', author: '', url, extra: { desc: r?.desc || '' } };
    },
  };

  // 微博 visitor 身份：genvisitor 签 tid → incarnate 换 SUB/SUBP。
  // 关键：SUB 只在 incarnate 的 JSON body 里，Set-Cookie 里没有（curl 会把它存成 #HttpOnly_ 行）。
  let weiboVisitorCache = { at: 0, cookie: '' };
  const stripCb = (s) => {
    const m = String(s).match(/^[^(]*\(([\s\S]*)\)\s*;?\s*$/);
    return m ? m[1] : String(s);
  };
  const weiboVisitor = async () => {
    if (weiboVisitorCache.cookie && Date.now() - weiboVisitorCache.at < 12 * 3600e3) return weiboVisitorCache.cookie;
    const fp = JSON.stringify({ os: '1', browser: 'Chrome131,0,0,0', fonts: 'undefined', screenInfo: '1920*1080*24', plugins: '' });
    const r1 = await fetch('https://passport.weibo.com/visitor/genvisitor', {
      method: 'POST',
      headers: {
        'User-Agent': UA,
        Referer: 'https://passport.weibo.com/visitor/visitor',
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: 'cb=gen_callback&fp=' + encodeURIComponent(fp),
    });
    const t1 = await r1.text();
    let j1 = null;
    try { j1 = JSON.parse(stripCb(t1)); } catch { fail('api', 'genvisitor 不可解析：' + t1.slice(0, 80)); }
    const tid = j1?.data?.tid;
    if (!tid) fail('api', 'genvisitor 没给 tid');
    const rand = Math.random().toString(36).slice(2);
    const url2 = 'https://passport.weibo.com/visitor/visitor?a=incarnate'
      + '&t=' + encodeURIComponent(tid) + '&w=2&c=095&gc=&cb=cross_domain&from=weibo&_rand=' + rand;
    const r2 = await fetch(url2, { headers: { 'User-Agent': UA, Referer: 'https://passport.weibo.com/visitor/visitor' } });
    const t2 = await r2.text();
    let j2 = null;
    try { j2 = JSON.parse(stripCb(t2)); } catch { fail('api', 'incarnate 不可解析'); }
    const sub = j2?.data?.sub;
    const subp = j2?.data?.subp;
    if (!sub) fail('api', 'incarnate 没给 sub');
    const cookie = 'SUB=' + sub + (subp ? '; SUBP=' + subp : '');
    weiboVisitorCache = { at: Date.now(), cookie };
    return cookie;
  };

  const weibo = {
    meta: { name: 'weibo', auth: 'none', needs: ['热榜零凭据；单条正文需 visitor SUB'], actions: ['hot', 'search', 'text'] },
    async hot(n = 20) {
      const j = await getJson('https://weibo.com/ajax/side/hotSearch', { referer: 'https://weibo.com/' });
      if (!j.ok) fail('api', 'weibo ok=false');
      return (j.data?.realtime || []).slice(0, n).map((it, i) => ({
        platform: 'weibo', rank: i + 1, title: it.word, author: '',
        url: 'https://s.weibo.com/weibo?q=' + encodeURIComponent(it.word),
        extra: { heat: it.num, label: it.label_name || '', category: it.category || '', note: it.note || '' },
      }));
    },
    async search(q, n = 20) {
      const url = `https://s.weibo.com/weibo?q=${encodeURIComponent(q)}&typeall=1&suball=1`;
      const rows = await browser.run(url, () => {
        const cards = Array.from(document.querySelectorAll('.card-wrap')).slice(0, 30);
        return cards.map((el) => {
          const t = el.querySelector('.txt');
          const who = el.querySelector('.name');
          const link = el.querySelector('a[href*="/status/"]');
          const act = el.querySelector('.card-act');
          return {
            title: (t?.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 200),
            author: (who?.textContent || '').trim().slice(0, 40),
            url: link?.href || '',
            stats: (act?.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 60),
          };
        }).filter((x) => x.title && x.title.length > 8);
      }, { waitMs: 9000, waitFor: '.card-wrap' });
      if (!rows?.length) fail('auth', 'weibo 搜索页没出结果（多半要登录 cookie）');
      return rows.slice(0, n).map((r, i) => ({ platform: 'weibo', rank: i + 1, title: r.title, author: r.author, url: r.url, extra: { stats: r.stats } }));
    },
    // 单条正文：visitor SUB 即可，零账号成本
    async item(mid) {
      const ck = await weiboVisitor();
      const url = 'https://weibo.com/ajax/statuses/show?id=' + encodeURIComponent(mid) + '&isGetLongText=true';
      const r = await fetch(url, { headers: { 'User-Agent': UA, Referer: 'https://weibo.com/', Cookie: ck } });
      if (r.status === 302 || r.status === 401 || r.status === 432) fail('auth', 'statuses/show → ' + r.status);
      if (!r.ok) fail('api', 'statuses/show → ' + r.status);
      const j = await r.json();
      const body = j.text_raw || j.text || '';
      if (!body) fail('api', 'statuses/show 回了空正文');
      return {
        platform: 'weibo',
        title: body.replace(/<[^>]+>/g, '').slice(0, 120),
        author: j.user?.screen_name || '',
        url: 'https://weibo.com/' + (j.user?.id || '') + '/' + mid,
        extra: { text: body, reposts: j.reposts_count, comments: j.comments_count, likes: j.attitudes_count },
      };
    },
    async text(url) {
      const m = String(url).match(/status\/([A-Za-z0-9]+)/);
      if (!m) fail('api', 'weibo text 需要 status/<mid> 形态的 URL');
      return weibo.item(m[1]);
    },
  };

  // 抖音热榜：GET、零签名、零 cookie（实测 200 / 51 条，连 ttwid 都不需要）。
  // 浏览器抓 /hot 拿到的是推荐流不是榜，所以直连接口优先。
  const DY_HOT = 'https://www.douyin.com/aweme/v1/web/hot/search/list/?device_platform=webapp&aid=6383'
    + '&channel=channel_pc_web&pc_client_type=1&version_code=170400&version_name=17.4.0'
    + '&cookie_enabled=true&screen_width=1920&screen_height=1080&browser_language=zh-CN'
    + '&browser_platform=Win32&browser_name=Chrome&browser_version=131.0.0.0&platform=PC';

  const douyin = {
    meta: { name: 'douyin', auth: 'none', needs: ['热榜零凭据；搜索/详情需 Argus 签名'], actions: ['hot', 'search'] },
    async hot(n = 20) {
      const j = await getJson(DY_HOT, { referer: 'https://www.douyin.com/' });
      const rows = (j?.data?.word_list || []).map((w, i) => ({
        platform: 'douyin',
        rank: i + 1,
        title: w.word || '',
        author: '',
        url: `https://www.douyin.com/search/${encodeURIComponent(w.word || '')}`,
        extra: { hot_value: w.hot_value, sentence_id: w.sentence_id, source: 'api' },
      })).filter((x) => x.title);
      if (!rows.length) fail('api', '抖音热榜端点回了 200 但没有 word_list');
      return rows.slice(0, n);
    },
    async search(q, n = 20) {
      const url = `https://www.douyin.com/search/${encodeURIComponent(q)}?type=video`;
      const rows = await browser.run(url, () => {
        if (/验证码|安全验证/.test(document.body.innerText.slice(0, 500))) return { blocked: true };
        const as = Array.from(document.querySelectorAll('a[href*="/video/"]')).slice(0, 40);
        return { blocked: false, list: as.map((a) => ({ title: (a.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 120), url: a.href })).filter((x) => x.title) };
      }, { waitMs: 10000 });
      if (rows?.blocked) fail('block', '抖音搜索被打到验证码中间页');
      if (!rows?.list?.length) fail('block', '抖音搜索没有结果节点');
      return rows.list.slice(0, n).map((r, i) => ({ platform: 'douyin', rank: i + 1, title: r.title, author: '', url: r.url, extra: {} }));
    },
  };

  const xiaohongshu = {
    meta: { name: 'xiaohongshu', auth: 'browser', needs: ['登录态（edge-profile）'], actions: ['hot', 'search'] },
    async hot() { fail('api', '小红书没有匿名热榜接口，用 search'); },
    async search(q, n = 20) {
      const url = `https://www.xiaohongshu.com/search_result?keyword=${encodeURIComponent(q)}&source=web_search_result_notes`;
      const rows = await browser.run(url, () => {
        if (/\/login/.test(location.pathname)) return { blocked: true };
        const secs = Array.from(document.querySelectorAll('section, .note-item')).slice(0, 40);
        return {
          blocked: false,
          list: secs.map((el) => {
            const a = el.querySelector('a[href*="/explore/"], a[href*="/discovery/item/"]');
            const t = el.querySelector('.title, span');
            const who = el.querySelector('.author, .name');
            const like = el.querySelector('.like-wrapper, .count');
            return {
              title: (t?.textContent || '').trim().slice(0, 120),
              author: (who?.textContent || '').trim().slice(0, 40),
              url: a?.href || '',
              like: (like?.textContent || '').trim().slice(0, 20),
            };
          }).filter((x) => x.title && x.url),
        };
      }, { waitMs: 10000, waitFor: 'section' });
      if (rows?.blocked) fail('auth', '小红书跳到登录页');
      if (!rows?.list?.length) fail('block', '小红书没有结果节点');
      return rows.list.slice(0, n).map((r, i) => ({ platform: 'xiaohongshu', rank: i + 1, title: r.title, author: r.author, url: r.url, extra: { like: r.like } }));
    },
  };

  const tencent = {
    meta: { name: 'tencent', auth: 'none', needs: [], actions: ['hot'] },
    async hot(n = 20) {
      const j = await getJson('https://pbaccess.video.qq.com/trpc.universal_backend_service.hot_word_info.HttpHotWordRecall/GetHotWords'
        + '?appID=3172&appKey=lGhFIPeD3HsO9xEp&platform=2&channelID=0&v=2992322', { referer: 'https://v.qq.com/' });
      const list = (j?.data?.hotWordList || []).slice(0, n);
      if (!list.length) fail('api', '腾讯 hotWordList 空');
      return list.map((it, i) => ({
        platform: 'tencent', rank: i + 1, title: it.searchWord, author: '',
        url: 'https://v.qq.com/x/search/?q=' + encodeURIComponent(it.searchWord),
        extra: { cid: it.itemParams?.cid || '', subtitle: it.subTitle || '' },
      }));
    },
    async search() { fail('api', '腾讯视频搜索未接（要签名头），先用热词'); },
  };

  // 爱奇艺榜单：com_rank_list 已实测通（anonymous + 任意 32 hex 的 qyid，公共 query 缺一即 422）
  const IQ_PUB = 'page_st=0&platform_id=12&api_v=13.3&psp_status=1&dev_os=pcw'
    + '&app_k=pcw_8e48946f144759d86a50075555fd5862&net_sts=1&req_from=h5'
    + '&secure_p=pcw&secure_v=1&dev_ua=pcw&layout_v=87.9999.1621339691'
    + '&card_v=3.0&app_v=12.6.0';

  const iqiyi = {
    meta: { name: 'iqiyi', auth: 'none', needs: ['榜单需任意 32 hex qyid'], actions: ['hot', 'ranking'] },
    async ranking(n = 20, categoryId = 1, tagId = 0) {
      const qyid = Array.from({ length: 32 }, () => '0123456789abcdef'[Math.floor(Math.random() * 16)]).join('');
      const url = 'https://cards.iqiyi.com/views_category/3.0/com_rank_list'
        + `?${IQ_PUB}&category_id=${categoryId}&tag_id=${tagId}&qyid=${qyid}`;
      const j = await getJson(url, { referer: 'https://www.iqiyi.com/' });
      const node = (j?.cardNodeList || []).find((c) => c?.data?.content);
      const rows = (node?.data?.content || []).map((c, i) => {
        const r = c.rank || {};
        return {
          platform: 'iqiyi', rank: i + 1, title: r.title || '', author: '',
          url: r.id ? `https://www.iqiyi.com/v_${r.id}.html` : 'https://www.iqiyi.com/',
          extra: { channel: r.channel_index || '', main_index: r.main_index || 0, desc: r.desc || '' },
        };
      }).filter((x) => x.title);
      if (!rows.length) fail('api', '爱奇艺榜单回 200 但没有 cardNodeList 内容');
      return rows.slice(0, n);
    },
    async hot(n = 20) {
      const j = await getJson('https://mesh.if.iqiyi.com/portal/lw/search/keywords/hotList'
        + '?device_id=00000000000000000000000000000000&v=17.113.27034&appMode=&src=', { referer: 'https://www.iqiyi.com/' });
      const list = (j?.suggest?.items || []).slice(0, n);
      if (!list.length) fail('api', '爱奇艺 suggest.items 空');
      return list.map((it, i) => ({
        platform: 'iqiyi', rank: i + 1, title: it.name, author: '',
        url: 'https://so.iqiyi.com/so/q_' + encodeURIComponent(it.name),
        extra: { qipuId: it.qipuId || 0, icon: it.iconN || '' },
      }));
    },
    async search() { fail('api', '爱奇艺搜索未接，先用热词'); },
  };

  const youtube = {
    meta: { name: 'youtube', auth: 'proxy', needs: ['代理'], actions: [] },
    async hot() { fail('block', '出口到 youtube 整段不通（含镜像），要代理'); },
    async search() { fail('block', '出口到 youtube 整段不通（含镜像），要代理'); },
  };

  const x = {
    meta: { name: 'x', auth: 'browser', needs: ['登录态', '代理'], actions: ['search'] },
    async search() { fail('block', 'x.com 出口不通，要在有代理的机器上跑'); },
  };

  const all = { bilibili, weibo, douyin, xiaohongshu, tencent, iqiyi, youtube, x };

  return {
    names: Object.keys(all),
    get: (platform) => all[platform] || fail('api', `没有平台 ${platform}`),
    subtitleText: async (url) => {
      const { makeBili } = await import('../clients/bilibili/src/sign.mjs');
      return makeBili().subtitleText(url);
    },
    meta: () => Object.entries(all).map(([k, v]) => ({ key: k, ...v.meta })),
    async hot(platform, n) {
      const p = all[platform] || fail('api', `没有平台 ${platform}`);
      if (!p.hot) fail('api', `${platform} 不支持 hot`);
      return p.hot(n);
    },
    async search(platform, q, n) {
      const p = all[platform] || fail('api', `没有平台 ${platform}`);
      if (!p.search) fail('api', `${platform} 不支持 search`);
      return p.search(q, n);
    },
    async text(platform, url) {
      const p = all[platform] || fail('api', `没有平台 ${platform}`);
      if (!p.text) fail('api', `${platform} 不支持 text`);
      return p.text(url);
    },
  };
}
