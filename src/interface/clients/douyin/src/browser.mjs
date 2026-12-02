// 抖音：需要签名的动作（详情/评论/搜索）交给"页面自签"通道。
//
// 原理：a_bogus 是抖音页面自己的 JS 算的，我们不逆它——开真浏览器（带登录档案）打开对应页面，
// 让页面自己发那条带签名的 XHR，我们在 CDP 的 Network.responseReceived 上收响应体。
// 代价：一次 9–12 秒（等首屏）；换来的是一条签名都不用手写。
// 只读：不点赞、不评论、不发帖。
import { makeDy } from '../../../lib/dy.mjs';

export async function via_browser({ id, opts, config, root, fail }) {
  const dy = makeDy({
    root,
    port: config?.browser?.port || 9227,
    profileDir: config?.browser?.profileDir || '.tmp/edge-profile',
  });
  const p = { ...(opts?.params || {}) };
  const t0 = Date.now();
  const pack = (endpoint, url, body) => ({
    ok: true, appCode: 0, platform: 'douyin', endpoint, method: 'CDP',
    url, status: 200, bytes: JSON.stringify(body).length, headers: { via: 'browser' }, body, ms: Date.now() - t0,
  });

  if (id === 'detail' || id === 'iteminfo') {
    const awemeId = p.aweme_id || opts?.aweme_id;
    if (!awemeId) fail('input', `douyin.${id} 需要 aweme_id`);
    const d = await dy.detail(String(awemeId)).catch((e) => fail('block', String(e.message || e)));
    return pack(id, `https://www.douyin.com/video/${awemeId}`, d);
  }

  if (id === 'comments') {
    const awemeId = p.aweme_id || opts?.aweme_id;
    if (!awemeId) fail('input', 'douyin.comments 需要 aweme_id');
    const list = await dy.comments(String(awemeId), Number(p.rounds || 3)).catch((e) => fail('block', String(e.message || e)));
    return pack(id, `https://www.douyin.com/video/${awemeId}`, { comments: list, count: list.length });
  }

  if (id === 'search_item' || id === 'search_general') {
    const kw = p.keyword || opts?.keyword;
    if (!kw) fail('input', `douyin.${id} 需要 keyword`);
    const list = await dy.search(String(kw)).catch((e) => fail('block', String(e.message || e)));
    return pack(id, `https://www.douyin.com/search/${encodeURIComponent(kw)}`, { items: list, count: list.length });
  }

  // 热榜那些不需要签名，别让调用方以为浏览器能包一切
  fail('block', `douyin.${id} 不需要浏览器层；只有 detail/comments/search_item/search_general 走这里`);
}
