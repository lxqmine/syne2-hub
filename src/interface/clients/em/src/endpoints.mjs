// 东方财富：7x24 快讯。与 tools/news/em.mjs 同一个上游，这里只做最小一条，证明"加一家=一个目录"。
export const base = 'https://np-listapi.eastmoney.com';

export const endpoints = {
  fast_news: {
    method: 'GET',
    host: 'np-listapi.eastmoney.com',
    path: '/comm/web/getFastNewsList',
    params: { client: 'web', biz: 'web_724', fastColumn: 102, sortEnd: '', pageSize: 20, req_trace: 1 },
    okCodes: ['1'],
    maxChars: 20000,
    v: 1,
  },
};
