// 雪球：行情与热门股。凭据是 .xueqiu.com 的 u + xq_a_token（cookie），v:1 = 实测 200（2026-11-30）。
// 注意：/statuses/hot/listV2.json 必过 WAF（返回 textarea 包 _waf_* 的挑战页），不要接。
export const base = 'https://stock.xueqiu.com';

export const endpoints = {
  hot: {
    method: 'GET',
    host: 'stock.xueqiu.com',
    path: '/v5/stock/hot_stock/list.json',
    params: { size: 20, _type: 10, type: 10 },
    maxChars: 20000,
    v: 1,
  },
  quote: {
    method: 'GET',
    host: 'stock.xueqiu.com',
    path: '/v5/stock/quote.json',
    params: { symbol: 'SH000300', extend: 'detail' },
    single: true,
    maxChars: 20000,
    v: 1,
  },
};
