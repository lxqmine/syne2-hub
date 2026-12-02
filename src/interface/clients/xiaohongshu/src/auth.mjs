// 小红书：匿名全死（302 /login），登录校验先于签名校验；有 cookie 还差 x-s/x-t 签名头。
export async function prepare({ id, params, headers, json, session, fail }) {
  headers.referer = 'https://www.xiaohongshu.com/';
  const jar = session.cookieHeader('xiaohongshu', /xiaohongshu|xhscdn/i);
  if (!jar) fail('auth', '小红书无 cookie：先 social_login xiaohongshu，再 social_cookies {save:true}');
  headers.cookie = jar;
  fail('sign', `xiaohongshu.${id} 需要 x-s / x-t 签名头，本机无算法；登录态下走浏览器层`);
}
