// 淘股吧：登录态用 jxx_id + tgbuser（.social/cookies.json，domain .tgb.cn）。
// 榜单接口本身不认人，但带上不影响；带 cookie 的请求要 referer，否则偶发 404 壳页。
export async function prepare({ headers, session }) {
  headers.referer = 'https://www.tgb.cn/';
  headers['user-agent'] = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36';
  headers['x-requested-with'] = 'XMLHttpRequest';
  headers.accept = 'application/json, text/plain, */*';
  if (session && typeof session.cookieHeader === 'function' && !headers.cookie) {
    const jar = session.cookieHeader('tgb', /tgb\.cn/i);
    if (jar) headers.cookie = jar;
  }
  return { headers };
}
