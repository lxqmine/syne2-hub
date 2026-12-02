// 雪球：必须带 xq_a_token，否则 quote 直接 400（不是 401）。
// 登录态用 .social/cookies.json 里 domain=.xueqiu.com 的 u + xq_a_token。
export async function prepare({ headers, session }) {
  headers.referer = 'https://xueqiu.com/';
  headers['user-agent'] = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36';
  headers.accept = 'application/json, text/plain, */*';
  if (session && typeof session.cookieHeader === 'function' && !headers.cookie) {
    const jar = session.cookieHeader('xueqiu', /xueqiu\.com/i);
    if (jar) headers.cookie = jar;
  }
  return { headers };
}
