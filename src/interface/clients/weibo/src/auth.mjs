// 微博：热搜类只认 UA+Referer；单条正文要 visitor SUB（在 body 里）；发帖还要真登录 + XSRF。
export async function prepare({ id, params, headers, json, form, session }) {
  headers.referer = 'https://weibo.com/';
  const jar = session.cookieHeader('weibo', /weibo/i);
  if (jar) headers.cookie = jar;
  // 真登录的 SUB 优先。旧写法无条件拿 visitor 的 SUB 拼上去，等于把登录态**顶掉**——
  // 那四个端点一直是"看起来有 cookie、其实用的是游客身份"。
  const hasLogin = /(?:^|;\s*)SUB=[^;]+/.test(jar) && !/SUB=visitor/.test(jar);
  if (['item', 'mymblog', 'hottimeline', 'comment_list'].includes(id) && !hasLogin) {
    const v = await session.weiboVisitor();
    headers.cookie = [`SUB=${v.sub}`, v.subp ? `SUBP=${v.subp}` : '', jar].filter(Boolean).join('; ');
  }
  // mymblog 必须带自己的 uid；空值直接打是 400/403，先在会话里缓存一个
  if (id === 'mymblog' && !params.uid) {
    const uid = await session.weiboUid(headers);
    if (uid) params.uid = uid;
  }
  return { params, headers, json, form };
}
